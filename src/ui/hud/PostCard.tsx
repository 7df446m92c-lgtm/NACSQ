// 커뮤니티 글 카드 (토스증권 커뮤니티처럼: 닉네임 + 배지, 보유 수익률, 본문, 좋아요·댓글)
import { useState } from 'react';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import type { Post } from '../../engine/types';
import { ago, pp, tone } from '../format';

export function PostCard({ p, now, open, filter, compact }: { p: Post; now: number; open?: (t: string) => void; filter?: (t: string) => void; compact?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const long = p.text.length > 120;
  const text = long && !expanded ? p.text.slice(0, 120) + '…' : p.text;
  const name = p.ticker ? COMPANIES[TICKER_INDEX[p.ticker]]?.name : undefined;
  const initial = p.author.replace(/[^가-힣A-Za-z]/g, '').slice(0, 1) || '?';
  const hue = [...p.author].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
  return (
    <article className={`pc ${compact ? 'compact' : ''}`}>
      <header className="pc-head">
        <span className="pc-ava" style={{ background: `hsl(${hue} 45% 32%)` }} aria-hidden>
          {initial}
        </span>
        <div className="pc-who">
          <div>
            <b className={p.fixed ? 'author fixed' : 'author'}>{p.author}</b>
            {p.badge && <span className="pc-badge">{p.badge}</span>}
          </div>
          <div className="dim small">
            {ago(p.time, now)}
            {p.tag === '질문' && <span className="pc-q"> · 질문</span>}
          </div>
        </div>
        {p.hold !== undefined && p.ticker && (
          <span className={`pc-hold mono ${tone(p.hold)}`} title="이 종목 보유 수익률">
            보유 {pp(p.hold)}
          </span>
        )}
      </header>
      <p className="pc-text" onClick={() => long && setExpanded(!expanded)}>
        {text}
      </p>
      {p.ticker && !compact && (
        <button className="pc-stock" onClick={() => (filter ? filter(p.ticker!) : open?.(p.ticker!))}>
          <b>{name}</b> <span className="mono dim">{p.ticker}</span>
        </button>
      )}
      <footer className="pc-foot small">
        <span>♡ {p.up}</span>
        <button onClick={() => setExpanded(!expanded)}>💬 {p.comments.length}</button>
        {p.ticker && open && !compact && (
          <button className="right" onClick={() => open(p.ticker!)}>
            종목 보기 →
          </button>
        )}
      </footer>
      {expanded && p.comments.length > 0 && (
        <ul className="pc-comments small">
          {p.comments.map((c, k) => (
            <li key={k}>
              <b className="author">{c.author}</b> {c.text}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
