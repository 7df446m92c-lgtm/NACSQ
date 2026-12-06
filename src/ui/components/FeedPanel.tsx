import { useMemo, useState } from 'react';
import type { NewsItem, Post } from '../../engine/types';
import { ago, pct, tone } from '../format';

type Tab = 'news' | 'nux';
const CAT: Record<NewsItem['category'], string> = {
  company: '기업',
  sector: '업종',
  commodity: '원자재',
  macro: '연합',
  arc: '판도라',
  market: '시황',
  system: '알림',
};

export function FeedPanel({ news, posts, now, selected, onSelect }: { news: NewsItem[]; posts: Post[]; now: number; selected: string; onSelect: (t: string) => void }) {
  const [tab, setTab] = useState<Tab>('news');
  const [onlySel, setOnlySel] = useState(false);
  const [hideMarket, setHideMarket] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const shownNews = useMemo(
    () => news.filter((n) => (!onlySel || n.tickers.includes(selected) || selected in n.impact) && (!hideMarket || n.category !== 'market')).slice(0, 120),
    [news, onlySel, hideMarket, selected],
  );
  const shownPosts = useMemo(() => posts.filter((p) => !onlySel || p.ticker === selected).slice(0, 120), [posts, onlySel, selected]);

  return (
    <section className="panel feed-panel">
      <div className="panel-head">
        <div className="tabs">
          <button className={tab === 'news' ? 'on' : ''} onClick={() => setTab('news')}>
            뉴스
          </button>
          <button className={tab === 'nux' ? 'on' : ''} onClick={() => setTab('nux')}>
            NUX Space
          </button>
        </div>
        <div className="feed-filters small">
          <label>
            <input type="checkbox" checked={onlySel} onChange={(e) => setOnlySel(e.target.checked)} /> {selected}만
          </label>
          {tab === 'news' && (
            <label>
              <input type="checkbox" checked={hideMarket} onChange={(e) => setHideMarket(e.target.checked)} /> 시황 숨김
            </label>
          )}
        </div>
      </div>
      <div className="feed-scroll">
        {tab === 'news' &&
          shownNews.map((n) => {
            const imp = Object.entries(n.impact).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 4);
            const isOpen = open === n.id;
            return (
              <article key={n.id} className={`news imp-${n.importance} cat-${n.category}`} onClick={() => setOpen(isOpen ? null : n.id)}>
                <div className="news-meta small">
                  <span className={`cat c-${n.category}`}>{CAT[n.category]}</span>
                  <span className="muted">{n.source}</span>
                  {n.certainty !== '공식' && <span className={`cert ${n.certainty === '루머' ? 'rumor' : ''}`}>{n.certainty}</span>}
                  <span className="muted right">{ago(n.time, now)}</span>
                </div>
                <h4>{n.headline}</h4>
                {isOpen && <p>{n.body}</p>}
                {imp.length > 0 && (
                  <div className="impacts">
                    {imp.map(([t, v]) => (
                      <button
                        key={t}
                        className={`chip ${tone(v)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(t);
                        }}
                      >
                        {t} {pct(v / 100, 1)}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        {tab === 'nux' &&
          shownPosts.map((p) => (
            <article key={p.id} className="post">
              <div className="news-meta small">
                <span className={`ptag t-${p.tag}`}>{p.tag}</span>
                <span className={p.fixed ? 'author fixed' : 'author'}>{p.author}</span>
                <span className="muted right">{ago(p.time, now)}</span>
              </div>
              <p>
                {p.ticker && (
                  <button className="chip" onClick={() => onSelect(p.ticker!)}>
                    ${p.ticker}
                  </button>
                )}{' '}
                {p.text}
              </p>
              <div className="post-foot small muted">
                <span>추천 {p.up}</span>
                <span>비추 {p.down}</span>
                <span>댓글 {p.comments.length}</span>
              </div>
              {p.comments.length > 0 && (
                <ul className="comments small">
                  {p.comments.slice(0, 3).map((c, i) => (
                    <li key={i}>
                      <b>{c.author}</b> {c.text}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        {tab === 'news' && !shownNews.length && <div className="empty">아직 기사가 없어요.</div>}
        {tab === 'nux' && !shownPosts.length && <div className="empty">아직 글이 없어요.</div>}
      </div>
    </section>
  );
}
