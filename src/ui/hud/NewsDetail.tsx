// 뉴스 상세: 원문, 한눈에 보기, 영향 받는 종목(바로 가기), 관련 일정·기사, 댓글
import { createContext, useContext, useEffect, useMemo } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { articleComments } from '../../engine/articleComments';
import { newsArticle } from '../../engine/newsArticle';
import { eventsBetween } from '../../engine/events';
import type { NewsItem } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { ago, hm, pct, pp, price, tone } from '../format';
import { Avatar } from './Avatar';

export const NewsOpen = createContext<(n: NewsItem) => void>(() => {});
export const useOpenNews = () => useContext(NewsOpen);

export const CAT: Record<NewsItem['category'], string> = { company: '기업', sector: '업종', commodity: '원자재', macro: '경제', arc: '판도라', market: '시황', system: '알림' };

const DAY = 86400_000;

function fullTime(t: number): string {
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()} ${hm(t)}`;
}

export function NewsDetail({ n, eng, open, close }: { n: NewsItem; eng: EngineView; open: (t: string) => void; close: (then?: () => void) => void }) {
  const snap = eng.snap!;
  const openNews = useOpenNews();
  const seed = eng.seed ?? 0;
  const art = useMemo(() => newsArticle(seed, n), [seed, n]);
  const minute = Math.floor(snap.now / 60_000);
  const comments = useMemo(() => articleComments(seed, n, minute * 60_000 + 59_999), [seed, n, minute]);
  const imp = Object.entries(n.impact)
    .filter(([t]) => t in TICKER_INDEX)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 8);
  const ev = useMemo(() => (n.eventId ? eventsBetween(n.time - 3 * DAY, n.time + 3 * DAY).find((e) => e.id === n.eventId) : undefined), [n]);
  const related = useMemo(() => {
    // 같은 종목이 주인공인 기사, 경제 기사면 다른 경제 기사
    const main = n.tickers.find((t) => t in TICKER_INDEX) ?? imp[0]?.[0];
    return eng.news
      .filter((x) => x.id !== n.id && x.category !== 'market' && (n.category === 'macro' ? x.category === 'macro' : !!main && x.category !== 'macro' && x.tickers[0] === main))
      .slice(0, 5);
  }, [eng.news, n]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [close]);

  const go = (t: string) => close(() => open(t));

  return (
    <div className="nd-back" onClick={() => close()}>
      <article className="nd hud-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="뉴스 상세">
        <button className="nd-close" onClick={() => close()} aria-label="닫기">
          ✕
        </button>
        <div className="nd-meta small">
          <span className={`cat c-${n.category}`}>{CAT[n.category]}</span>
          <span>{n.source}</span>
          {n.certainty !== '공식' && <span className={`cert ${n.certainty === '루머' ? 'rumor' : ''}`}>{n.certainty}</span>}
          <span className="dim">
            {fullTime(n.time)} · {ago(n.time, snap.now)}
          </span>
        </div>
        <h2 className="nd-title">{n.headline}</h2>
        <div className="dim small">
          {art.byline} · {art.readMin}분 읽기
        </div>

        <section className="nd-points">
          <h4>한눈에 보기</h4>
          <ul>
            {art.points.map((p, k) => (
              <li key={k}>{p}</li>
            ))}
          </ul>
        </section>

        {imp.length > 0 && (
          <section className="nd-stocks">
            <h4>이 뉴스와 관련된 종목</h4>
            {imp.map(([t, v]) => {
              const q = snap.quotes[TICKER_INDEX[t]];
              const c = COMPANIES[TICKER_INDEX[t]];
              return (
                <button key={t} className="nd-stock" onClick={() => go(t)}>
                  <span className="nd-sn">
                    <b>{c.name}</b>
                    <i className="mono dim">
                      {t} · {SECTORS[c.sector]}
                    </i>
                  </span>
                  <span className="nd-exp small">
                    <i className="dim">예상 영향</i> <em className={`mono ${tone(v)}`}>{pct(v / 100, 1)}</em>
                  </span>
                  <span className="mono r">
                    {price(q.price)} <em className={tone(q.chgPct)}>{pp(q.chgPct)}</em>
                  </span>
                  <span className="nd-go">›</span>
                </button>
              );
            })}
          </section>
        )}

        <section className="nd-body">
          <h4>기사 원문</h4>
          {art.paragraphs.map((p, k) => (
            <p key={k}>{p}</p>
          ))}
          {art.quote && (
            <blockquote>
              “{art.quote.text}”<cite> {art.quote.who}</cite>
            </blockquote>
          )}
        </section>

        {ev && (
          <section className="nd-event small">
            <h4>연결된 일정</h4>
            <div>
              <b>{ev.title}</b> <span className="dim">· {fullTime(ev.time)}</span>
              <div className="dim">{ev.detail}</div>
            </div>
          </section>
        )}

        {related.length > 0 && (
          <section className="nd-related">
            <h4>관련 뉴스</h4>
            {related.map((x) => (
              <button key={x.id} onClick={() => openNews(x)}>
                <span>{x.headline}</span>
                <i className="dim small">{ago(x.time, snap.now)}</i>
              </button>
            ))}
          </section>
        )}

        <section className="nd-comments">
          <h4>댓글 {comments.length}</h4>
          <ul className="art-comments">
            {comments.map((cm) => (
              <li key={cm.id} className={cm.replyTo !== undefined ? 'reply' : ''}>
                <div className="small nd-cm-head">
                  <Avatar name={cm.author} size={20} />
                  <b className={cm.fixed ? 'author fixed' : 'author'}>{cm.author}</b>
                  <span className="dim"> · {ago(cm.time, snap.now)}</span>
                  <span className="dim right">♡ {cm.likes}</span>
                </div>
                <p>
                  {cm.replyTo !== undefined && <span className="dim">ㄴ </span>}
                  {cm.text}
                </p>
              </li>
            ))}
            {!comments.length && <li className="dim small">{snap.now - n.time < 3600_000 ? '아직 댓글이 없어요. 곧 달릴 거예요.' : '댓글이 없어요.'}</li>}
          </ul>
        </section>
      </article>
    </div>
  );
}
