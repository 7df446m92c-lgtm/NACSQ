// 엔진 워커와 이어 주는 훅
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AwaySummary, Snapshot } from '../engine/engine';
import { setListedCount } from '../engine/data/companies';
import type { NewsItem, Post } from '../engine/types';
import type { Fill } from '../engine/account';
import type { FromWorker, InitOptions, Request, Response, Stored } from '../worker/protocol';
import { desktop, loadDesktopSave } from './desktop';

const MAX_NEWS = 500;
const MAX_POSTS = 500;

export interface EngineView {
  status: 'loading' | 'ready' | 'error';
  progress: { stage: string; p: number };
  error: string | null;
  snap: Snapshot | null;
  news: NewsItem[];
  posts: Post[];
  fills: Fill[];
  away: AwaySummary | null;
  seed: number | null;
  /** 시계 보정이 걸려 있으면 그 값 (ms) */
  offset: number;
  memory: boolean;
  /** 마지막 저장 시각 */
  savedAt: number | null;
  stored: Stored | null;
  /** 브라우저가 저장소를 지우지 않도록 '영구 저장'을 허락했는지 */
  persisted: boolean | null;
  /** PC 프로그램: 마지막으로 PC 저장 파일에 쓴 시각 */
  pcSavedAt: number | null;
  /** PC 프로그램: 지금 PC 저장 파일에 쓴다 */
  saveToPc: () => Promise<string | null>;
  dismissAway: () => void;
  request: <K extends Request['kind']>(body: Extract<Request, { kind: K }>) => Promise<Extract<Response, { kind: K | 'ok' }>>;
}

export function readInitOptions(): InitOptions {
  const q = new URLSearchParams(location.search);
  const t = q.get('t');
  let offset = 0;
  if (t) {
    // ?t=2026-12-07T23:40 (한국 시각)
    const target = Date.parse(t.length <= 16 ? `${t}:00+09:00` : t.includes('+') || t.endsWith('Z') ? t : `${t}+09:00`);
    if (Number.isFinite(target)) offset = target - Date.now();
  }
  const seed = q.get('seed');
  return {
    offset,
    seed: seed ? Number(seed) : undefined,
    reset: q.get('reset') === '1',
    memory: !!t || q.get('mem') === '1',
  };
}

export function useEngine(): EngineView {
  const [status, setStatus] = useState<EngineView['status']>('loading');
  const [progress, setProgress] = useState({ stage: '엔진을 켜는 중', p: 0 });
  const [error, setError] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [fills, setFills] = useState<Fill[]>([]);
  const [away, setAway] = useState<AwaySummary | null>(null);
  const [seed, setSeed] = useState<number | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [stored, setStored] = useState<Stored | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const opts = useRef(readInitOptions());
  const worker = useRef<Worker | null>(null);
  const waiting = useRef(new Map<number, (r: Response) => void>());
  const nextId = useRef(1);

  useEffect(() => {
    const w = new Worker(new URL('../worker/engine.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    const absorb = (s: Snapshot) => {
      // 새로 상장한 종목이 있으면 종목 목록부터 맞춘다
      setListedCount(s.quotes.length);
      setSnap(s);
      if (s.news.length) setNews((prev) => [...[...s.news].reverse(), ...prev].slice(0, MAX_NEWS));
      if (s.posts.length) setPosts((prev) => [...[...s.posts].reverse(), ...prev].slice(0, MAX_POSTS));
      if (s.fills.length) setFills((prev) => [...[...s.fills].reverse(), ...prev].slice(0, 100));
    };
    w.onmessage = (ev: MessageEvent<FromWorker>) => {
      const m = ev.data;
      if (m.type === 'progress') setProgress({ stage: m.stage, p: m.p });
      else if (m.type === 'ready') {
        setSeed(m.seed);
        setNews(m.news);
        setPosts(m.posts);
        setAway(m.away);
        absorb({ ...m.snap, news: [], posts: [] });
        setStatus('ready');
      } else if (m.type === 'tick') absorb(m.snap);
      else if (m.type === 'saved') {
        setSavedAt(m.savedAt);
        setStored(m.stored);
      } else if (m.type === 'res') {
        const f = waiting.current.get(m.id);
        waiting.current.delete(m.id);
        f?.(m.body);
      } else if (m.type === 'error') {
        console.error(m.message);
        setError(m.message);
        setStatus((s) => (s === 'loading' ? 'error' : s));
      }
    };
    // PC 프로그램이면 PC 저장 파일을 먼저 읽어 둔다 (앱 저장소가 비었을 때 이어서 시작)
    void (desktop && !opts.current.memory ? loadDesktopSave() : Promise.resolve(undefined)).then((restore) => w.postMessage({ type: 'init', opts: { ...opts.current, restore } }));
    // 화면을 숨기거나 닫을 때 바로 저장 (모바일은 탭 전환이 곧 종료일 수 있다)
    let reqId = -1;
    const flush = () => {
      if (document.visibilityState === 'hidden' || !document.hasFocus()) w.postMessage({ type: 'req', id: reqId--, body: { kind: 'save' } });
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    // 브라우저가 공간이 모자랄 때 이 사이트 저장소를 지우지 않도록 요청
    if (!opts.current.memory && navigator.storage?.persist) {
      navigator.storage
        .persisted()
        .then((p) => (p ? true : navigator.storage.persist()))
        .then(setPersisted)
        .catch(() => setPersisted(false));
    }
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
      w.terminate();
    };
  }, []);

  const [pcSavedAt, setPcSavedAt] = useState<number | null>(null);
  const saveToPc = useCallback(async (): Promise<string | null> => {
    if (!desktop || opts.current.memory) return null;
    const r = await new Promise<Response>((resolve) => {
      const id = nextId.current++;
      waiting.current.set(id, resolve);
      worker.current?.postMessage({ type: 'req', id, body: { kind: 'export' } });
    });
    if (r.kind !== 'export') return null;
    const path = await desktop.saveFile(JSON.stringify(r.data));
    setPcSavedAt(Date.now());
    return path;
  }, []);
  // PC 프로그램: 5분마다, 그리고 창을 닫거나 숨길 때 PC 저장 파일에 쓴다
  useEffect(() => {
    if (!desktop || status !== 'ready') return;
    const t = setInterval(() => void saveToPc(), 5 * 60_000);
    const onHide = () => document.visibilityState === 'hidden' && void saveToPc();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onHide);
    void saveToPc();
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onHide);
    };
  }, [status, saveToPc]);

  const request = useCallback(<K extends Request['kind']>(body: Extract<Request, { kind: K }>) => {
    return new Promise<Extract<Response, { kind: K | 'ok' }>>((resolve) => {
      const id = nextId.current++;
      waiting.current.set(id, resolve as (r: Response) => void);
      worker.current?.postMessage({ type: 'req', id, body });
    });
  }, []);

  return {
    status,
    progress,
    error,
    snap,
    news,
    posts,
    fills,
    away,
    seed,
    offset: opts.current.offset,
    memory: opts.current.memory,
    savedAt,
    stored,
    persisted,
    pcSavedAt,
    saveToPc,
    dismissAway: () => setAway(null),
    request,
  };
}
