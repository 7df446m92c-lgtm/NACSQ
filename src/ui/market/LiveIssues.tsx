// 시장 탭의 실시간 이슈: 뉴스 순위가 한 줄씩 돌아가며 나오고, 누르면 10위까지 펼쳐진다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import { rankIssues } from '../../engine/issues';
import type { NewsItem } from '../../engine/types';
import { pp, tone } from '../format';
import { useOpenNews } from '../hud/NewsDetail';
import type { EngineView } from '../useEngine';
import './issues.css';

/* ── 실시간 이슈: 순위는 engine/issues.ts. 커뮤니티 글감도 같은 순위에서 나온다 ── */
interface Issue {
  n: NewsItem;
  move: 'new' | 'up' | 'down' | 'same';
}

function useIssues(news: NewsItem[], now: number): Issue[] {
  const bucket = Math.floor(now / 60_000);
  const prev = useRef<Record<string, number>>({});
  return useMemo(() => {
    const first = Object.keys(prev.current).length === 0;
    const top = rankIssues(news, now, 10);
    const out: Issue[] = top.map((n, i) => {
      const p = prev.current[n.id];
      return { n, move: first ? 'same' : p === undefined ? 'new' : p > i ? 'up' : p < i ? 'down' : 'same' };
    });
    prev.current = Object.fromEntries(top.map((n, i) => [n.id, i]));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [news, bucket]);
}

function Move({ m }: { m: Issue['move'] }) {
  if (m === 'same') return <i className="is-move same">-</i>;
  if (m === 'down') return <i className="is-move down" aria-label="순위 내려감" />;
  return <i className={`is-move up ${m === 'new' ? 'new' : ''}`} aria-label={m === 'new' ? '새 이슈' : '순위 오름'} />;
}

export function LiveIssues({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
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
