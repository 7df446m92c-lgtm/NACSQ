// 커뮤니티 글 카드 (토스증권 커뮤니티처럼: 닉네임 + 배지, 보유 수익률, 본문, 좋아요·댓글)
import { useState } from 'react';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import type { Post } from '../../engine/types';
import { ago, pp, price, tone } from '../format';
import { Avatar } from './Avatar';

export function PostCard({ p, now, open, filter, compact }: { p: Post; now: number; open?: (t: string) => void; filter?: (t: string) => void; compact?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const long = p.text.length > 120;
  const text = long && !expanded ? p.text.slice(0, 120) + '…' : p.text;
  const name = p.ticker ? COMPANIES[TICKER_INDEX[p.ticker]]?.name : undefined;
  return (
    <article className={`pc ${compact ? 'compact' : ''}`}>
      <header className="pc-head">
        <Avatar name={p.author} />
        <div className="pc-who">
          <div>
            <b className={p.fixed ? 'author fixed' : 'author'}>{p.author}</b>
            {p.badge && <span className="pc-badge">{p.badge}</span>}
          </div>
          <div className="dim small">
            {ago(p.time, now)}
            {p.tag === '질문' && <span className="pc-q"> · 질문</span>}
            {p.tag === '토론' && <span className="pc-q pc-debate"> · 토론</span>}
          </div>
        </div>
        {p.hold !== undefined && p.ticker && !p.proof && (
          <span className={`pc-hold mono ${tone(p.hold)}`} title="이 종목 보유 수익률">
            보유 {pp(p.hold)}
          </span>
        )}
      </header>
      <p className="pc-text" onClick={() => long && setExpanded(!expanded)}>
        {text}
      </p>
      {p.proof && <Proof p={p} name={name ?? p.ticker ?? ''} />}
      {p.ticker && !compact && !p.proof && (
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
              <Avatar name={c.author} size={18} /> <b className="author">{c.author}</b> {c.text}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

const nud = (v: number) => `${v >= 0 ? '+' : '-'}${Math.round(Math.abs(v)).toLocaleString('en-US')}`;

/** 토스식 거래 인증 카드 */
function Proof({ p, name }: { p: Post; name: string }) {
  const f = p.proof!;
  const label = f.kind === 'buy' ? '구매 인증' : f.kind === 'sell' ? '판매 인증' : '보유 인증';
  const r = f.price / f.avg - 1;
  return (
    <div className={`proof k-${f.kind}`}>
      <div className="proof-head">
        <span className="proof-kind">✓ {label}</span>
        <b>{name}</b> <span className="mono dim">{p.ticker}</span>
      </div>
      {f.kind === 'buy' ? (
        <div className="proof-body mono">
          <span>
            <i>수량</i>
            {f.shares.toLocaleString('en-US')}주
          </span>
          <span>
            <i>1주 가격</i>
            {price(f.price)}
          </span>
          <span>
            <i>총 금액</i>
            {Math.round(f.shares * f.price).toLocaleString('en-US')} NUD
          </span>
        </div>
      ) : (
        <div className="proof-body mono">
          <span>
            <i>{f.kind === 'sell' ? '판매 수량' : '보유 수량'}</i>
            {f.shares.toLocaleString('en-US')}주
          </span>
          <span>
            <i>평균 구매가</i>
            {price(f.avg)}
          </span>
          <span>
            <i>{f.kind === 'sell' ? '판매가' : '현재가'}</i>
            {price(f.price)}
          </span>
          <span className={tone(f.pnl ?? 0)}>
            <i>{f.kind === 'sell' ? '실현 손익' : '평가 손익'}</i>
            {nud(f.pnl ?? 0)} NUD ({pp(r * 100)})
          </span>
        </div>
      )}
    </div>
  );
}
