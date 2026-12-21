// 메인 화면 위쪽 (토스증권 "발견" 화면 구성):
// 제목 + 대표 지수 → 바로가기 타일 → 흐르는 지표 띠(선물·국채·원자재) → 실시간 이슈(뉴스 순위가 돌아가며 나옴, 펼치면 10위까지) → 실시간 차트.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { NewsItem } from '../../engine/types';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import type { EngineView } from '../useEngine';
import { big, pp, price, tone } from '../format';
import { useOpenNews } from '../hud/NewsDetail';
import { RankList, RankTabs, RANK_TABS, type RankKey } from '../hud/Ranking';
import type { FutKey } from '../../engine/futures';

/** 선물 칸을 골라 보여 준다 (메인 화면 선물 칸이 듣는다) */
export function pickFutures(key: FutKey) {
  window.dispatchEvent(new CustomEvent('nacsq:fut', { detail: key }));
  document.getElementById('fut')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ── 바로가기 타일 아이콘: 토스 아이콘처럼 둥글고 꽉 찬 색 도형 ── */
const ICONS: Record<string, ReactNode> = {
  fut: (
    <svg viewBox="0 0 40 40">
      <rect x="4" y="6" width="32" height="28" rx="7" fill="#3182f6" />
      <path d="M12 26v-9M20 29V12M28 24v-7" stroke="#cfe2ff" strokeWidth="2" strokeLinecap="round" />
      <rect x="10" y="17" width="4" height="7" rx="1" fill="#fff" />
      <rect x="18" y="14" width="4" height="11" rx="1" fill="#fff" />
      <rect x="26" y="18" width="4" height="5" rx="1" fill="#fff" />
    </svg>
  ),
  bond: (
    <svg viewBox="0 0 40 40">
      <rect x="3" y="8" width="34" height="24" rx="5" fill="#ffc342" />
      <rect x="6" y="11" width="28" height="18" rx="3" fill="#ffd979" />
      <circle cx="20" cy="18" r="5" fill="#f0941e" />
      <path d="M16.5 22l-1.5 6 5-2.5 5 2.5-1.5-6" fill="#f0941e" />
      <circle cx="20" cy="18" r="2.5" fill="#ffd979" />
    </svg>
  ),
  vib: (
    <svg viewBox="0 0 40 40">
      <path d="M20 4 33 13 29 33H11L7 13Z" fill="#8b5cf6" />
      <path d="M20 4 26 15 20 33 14 15Z" fill="#b69cff" />
      <path d="M7 13h26L26 15H14Z" fill="#d6c8ff" />
    </svg>
  ),
  oil: (
    <svg viewBox="0 0 40 40">
      <path d="M20 4C14 13 9 19 9 25a11 11 0 0 0 22 0c0-6-5-12-11-21Z" fill="#333d4b" />
      <path d="M15 25a5 5 0 0 0 5 5" stroke="#8b95a1" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </svg>
  ),
  map: (
    <svg viewBox="0 0 40 40">
      <rect x="4" y="5" width="18" height="17" rx="4" fill="#f04452" />
      <rect x="24" y="5" width="12" height="10" rx="3" fill="#ff8c96" />
      <rect x="24" y="17" width="12" height="18" rx="3" fill="#3182f6" />
      <rect x="4" y="24" width="18" height="11" rx="3" fill="#90c2ff" />
    </svg>
  ),
  chiral: (
    <svg viewBox="0 0 40 40">
      <path d="M10 12 20 20 30 10M20 20 12 30M20 20l10 9" stroke="#2fb67c" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="20" cy="20" r="6" fill="#1fa463" />
      <circle cx="10" cy="12" r="4" fill="#5fd39b" />
      <circle cx="30" cy="10" r="4" fill="#5fd39b" />
      <circle cx="12" cy="30" r="4" fill="#5fd39b" />
      <circle cx="30" cy="29" r="4" fill="#5fd39b" />
    </svg>
  ),
  cal: (
    <svg viewBox="0 0 40 40">
      <rect x="5" y="7" width="30" height="28" rx="6" fill="#e5e8eb" />
      <path d="M5 13a6 6 0 0 1 6-6h18a6 6 0 0 1 6 6v3H5Z" fill="#f04452" />
      <path d="M13 4v6M27 4v6" stroke="#6b7684" strokeWidth="2.6" strokeLinecap="round" />
      <text x="20" y="30" textAnchor="middle" fontSize="12" fontWeight="800" fill="#333d4b" fontFamily="Pretendard, system-ui">21</text>
    </svg>
  ),
  macro: (
    <svg viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="15" fill="#21b8d6" />
      <path d="M11 13c4 1 5 4 8 4s2 4 5 5 1 6-2 7M27 9c-1 3 1 5 4 5" stroke="#bff2fb" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </svg>
  ),
  brief: (
    <svg viewBox="0 0 40 40">
      <rect x="8" y="4" width="24" height="32" rx="5" fill="#ff8a3d" />
      <rect x="12" y="10" width="16" height="3" rx="1.5" fill="#fff" />
      <rect x="12" y="16" width="12" height="3" rx="1.5" fill="#ffd2b0" />
      <path d="M12 30l5-5 4 3 7-7" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  ),
};

const TILES: { icon: keyof typeof ICONS; label: string; go: () => void }[] = [
  { icon: 'fut', label: '선물', go: () => pickFutures('NQ') },
  { icon: 'bond', label: '국채', go: () => pickFutures('US10Y') },
  { icon: 'vib', label: '원자재', go: () => pickFutures('VB') },
  { icon: 'oil', label: '원유', go: () => pickFutures('CL') },
  { icon: 'map', label: '히트맵', go: () => (location.hash = '#/map') },
  { icon: 'chiral', label: '공급망', go: () => (location.hash = '#/chiral') },
  { icon: 'cal', label: '캘린더', go: () => (location.hash = '#/cal') },
  { icon: 'macro', label: '매크로', go: () => (location.hash = '#/macro') },
  { icon: 'brief', label: '리포트', go: () => (location.hash = '#/brief') },
];

/* ── 실시간 이슈: 최근 뉴스를 중요도·관련 종목·충격·새로움으로 점수 매겨 10위까지 ── */
interface Issue {
  n: NewsItem;
  move: 'new' | 'up' | 'down' | 'same';
}

function issueScore(n: NewsItem, now: number): number {
  const age = Math.max(0, now - n.time) / 3600_000;
  const impact = Math.max(0, ...Object.values(n.impact).map((v) => Math.abs(v)));
  const w = n.importance === 3 ? 6 : n.importance === 2 ? 2.5 : 1;
  const cert = n.certainty === '공식' ? 1.1 : n.certainty === '루머' ? 0.8 : 1;
  return w * cert * (1 + Math.min(4, n.tickers.length) * 0.25 + Math.min(6, impact) * 0.35) * Math.exp(-age / 3);
}

function useIssues(news: NewsItem[], now: number): Issue[] {
  const bucket = Math.floor(now / 60_000);
  const prev = useRef<Record<string, number>>({});
  return useMemo(() => {
    // 알림과 장 시작·마감 같은 일상 시황은 빼고
    const pool = news.filter((n) => n.category !== 'system' && !(n.category === 'market' && n.importance < 3) && now - n.time < 24 * 3600_000);
    const first = Object.keys(prev.current).length === 0;
    const seen = new Set<string>();
    const top = pool
      .map((n) => ({ n, s: issueScore(n, now) }))
      .sort((a, b) => b.s - a.s)
      .filter(({ n }) => {
        // 같은 줄거리·같은 제목은 한 번만
        const k = n.arc ?? n.eventId ?? n.headline;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 10);
    const out: Issue[] = top.map(({ n }, i) => {
      const p = prev.current[n.id];
      return { n, move: first ? 'same' : p === undefined ? 'new' : p > i ? 'up' : p < i ? 'down' : 'same' };
    });
    prev.current = Object.fromEntries(top.map(({ n }, i) => [n.id, i]));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [news, bucket]);
}

function Move({ m }: { m: Issue['move'] }) {
  if (m === 'same') return <i className="is-move same">-</i>;
  if (m === 'down') return <i className="is-move down" aria-label="순위 내려감" />;
  return <i className={`is-move up ${m === 'new' ? 'new' : ''}`} aria-label={m === 'new' ? '새 이슈' : '순위 오름'} />;
}

function LiveIssues({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const issues = useIssues(eng.news, snap.now);
  const openNews = useOpenNews();
  const [i, setI] = useState(0);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (wide || issues.length < 2) return;
    const id = setInterval(() => setI((v) => v + 1), 3500);
    return () => clearInterval(id);
  }, [wide, issues.length]);
  if (!issues.length) return null;
  const k = i % issues.length;
  const cur = issues[k];
  return (
    <section className={`is ${wide ? 'wide' : ''}`}>
      <button className="is-bar" onClick={() => setWide(!wide)} aria-expanded={wide}>
        <span className="is-label">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <defs>
              <linearGradient id="isg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#7c6cff" />
                <stop offset="1" stopColor="#3ba7ff" />
              </linearGradient>
            </defs>
            <path d="M12 1.5c.6 4.8 2.7 7.4 9.5 10.5-6.8 3.1-8.9 5.7-9.5 10.5-.6-4.8-2.7-7.4-9.5-10.5C9.3 8.9 11.4 6.3 12 1.5Z" fill="url(#isg)" />
          </svg>
          실시간 이슈
        </span>
        {wide ? (
          <span className="is-cur is-all-title">지금 시장에서 많이 다뤄지는 이슈 {issues.length}개</span>
        ) : (
          <span className="is-cur" key={cur.n.id + k}>
            <b className="tnum">{k + 1}</b>
            <span className="is-head">{cur.n.headline}</span>
            <Move m={cur.move} />
          </span>
        )}
        <svg className="is-chev" width="18" height="18" viewBox="0 0 24 24" aria-hidden>
          <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {wide && (
        <ol className="is-list">
          {issues.map((x, j) => (
            <li key={x.n.id}>
              <button className="is-item" onClick={() => openNews(x.n)}>
                <b className="tnum">{j + 1}</b>
                <span className="is-head">{x.n.headline}</span>
                <Move m={x.move} />
              </button>
              {x.n.tickers.length > 0 && (
                <span className="is-chips">
                  {x.n.tickers.slice(0, 3).map((t) => {
                    const q = snap.quotes[TICKER_INDEX[t]];
                    if (!q) return null;
                    return (
                      <button key={t} className="is-chip" onClick={() => open(t)}>
                        {COMPANIES[TICKER_INDEX[t]].name} <em className={tone(q.chgPct)}>{pp(q.chgPct, 1)}</em>
                      </button>
                    );
                  })}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/* ── 흐르는 지표 띠 ── */
function Ticker({ eng }: { eng: EngineView }) {
  const snap = eng.snap!;
  const items: { k: string; v: string; c: string; cls: string }[] = [];
  for (const f of snap.fut?.list ?? []) {
    const y = f.bp !== undefined;
    items.push({
      k: f.name,
      v: y ? `${f.price.toFixed(3)}%` : f.price.toLocaleString('en-US', { minimumFractionDigits: f.digits, maximumFractionDigits: f.digits }),
      c: y ? `${f.bp! > 0 ? '+' : ''}${f.bp!.toFixed(1)}bp` : pp(f.chgPct, 1),
      cls: tone(y ? f.bp! : f.chgPct),
    });
  }
  items.push({ k: '비브라늄 VIB', v: price(snap.vib.price), c: pp(snap.vib.chgPct, 1), cls: tone(snap.vib.chgPct) });
  items.push({ k: '언옵테늄 UNO', v: price(snap.uno.price), c: pp(snap.uno.chgPct, 1), cls: tone(snap.uno.chgPct) });
  const adv = snap.quotes.filter((q) => q.chgPct > 0).length;
  const dec = snap.quotes.filter((q) => q.chgPct < 0).length;
  items.push({ k: '상승 · 하락', v: `${adv} · ${dec}`, c: '', cls: '' });
  items.push({ k: '거래대금', v: big(snap.quotes.reduce((s, q) => s + q.value, 0)), c: '', cls: '' });
  const row = (dup: boolean) =>
    items.map((x) => (
      <span className="tk-item" key={(dup ? 'b' : 'a') + x.k} aria-hidden={dup || undefined}>
        <span className="tk-k">{x.k}</span>
        <span className="tk-v tnum">
          {x.v} {x.c && <em className={x.cls}>{x.c}</em>}
        </span>
      </span>
    ));
  return (
    <div className="tk" role="marquee" aria-label="주요 지표">
      <div className="tk-track">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

export function Discover({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const ix = snap.index;
  const [key, setKey] = useState<RankKey>('value');
  const tabs = RANK_TABS.filter((t) => t.k === 'value' || t.k === 'volume' || t.k === 'gain' || t.k === 'loss');
  return (
    <div className="dv">
      <div className="dv-head">
        <h1>홈</h1>
        <span className="dv-ix">
          <span className="dv-ix-name">{ix.name}</span>
          <b className={`tnum ${tone(ix.chg)}`}>{price(ix.level)}</b>
          <em className={`tnum ${tone(ix.chg)}`}>{pp(ix.chgPct, 1)}</em>
        </span>
      </div>
      <div className="dv-tiles" role="list">
        {TILES.map((t) => (
          <button key={t.label} className="dv-tile" role="listitem" onClick={t.go}>
            <span className="dv-ico" aria-hidden>
              {ICONS[t.icon]}
            </span>
            {t.label}
          </button>
        ))}
      </div>
      <Ticker eng={eng} />
      <LiveIssues eng={eng} open={open} />
      <section className="dv-chart">
        <div className="dv-chart-head">
          <h2>실시간 차트</h2>
          <a href="#/rank">더 보기</a>
        </div>
        <RankTabs value={key} set={setKey} tabs={tabs} />
        <RankList quotes={snap.quotes} rankKey={key} open={open} limit={10} logo={44} />
      </section>
    </div>
  );
}
