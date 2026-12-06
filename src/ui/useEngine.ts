// 엔진 워커와 이어 주는 훅
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AwaySummary, Snapshot } from '../engine/engine';
import type { NewsItem, Post } from '../engine/types';
import type { Fill } from '../engine/account';
import type { FromWorker, InitOptions, Request, Response } from '../worker/protocol';

const MAX_NEWS = 300;
const MAX_POSTS = 300;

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
  const opts = useRef(readInitOptions());
  const worker = useRef<Worker | null>(null);
  const waiting = useRef(new Map<number, (r: Response) => void>());
  const nextId = useRef(1);

  useEffect(() => {
    const w = new Worker(new URL('../worker/engine.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    const absorb = (s: Snapshot) => {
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
      else if (m.type === 'res') {
        const f = waiting.current.get(m.id);
        waiting.current.delete(m.id);
        f?.(m.body);
      } else if (m.type === 'error') {
        console.error(m.message);
        setError(m.message);
        setStatus((s) => (s === 'loading' ? 'error' : s));
      }
    };
    w.postMessage({ type: 'init', opts: opts.current });
    return () => w.terminate();
  }, []);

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
    dismissAway: () => setAway(null),
    request,
  };
}
