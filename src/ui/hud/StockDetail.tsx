// 종목 상세: 시세 머리, 차트, 기업 정보, 관련 기사(기사 댓글 포함), NUX Space 토론
import { useEffect, useMemo, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { articleComments } from '../../engine/articleComments';
import type { NewsItem, Post } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { ChartPanel } from '../components/ChartPanel';
import { ago, countdown, pct, pp, price, signed, tone } from '../format';
import { Nav } from './Nav';
import { PostCard } from './PostCard';
import { StockInfo } from './StockInfo';
import { useOpenNews } from './NewsDetail';

const CAT: Record<NewsItem['category'], string> = { company: '기업', sector: '업종', commodity: '원자재', macro: '연합', arc: '판도라', market: '시황', system: '알림' };

type Tab = 'news' | 'nux';

export function StockDetail({ eng, ticker, back, open }: { eng: EngineView; ticker: string; back: () => void; open: (t: string) => void }) {
  const snap = eng.snap!;
  const i = TICKER_INDEX[ticker];
  const c = COMPANIES[i];
  const q = snap.quotes[i];
  const [tab, setTab] = useState<Tab>('news');
  const [archive, setArchive] = useState<{ news: NewsItem[]; posts: Post[] }>({ news: [], posts: [] });

  useEffect(() => {
    window.scrollTo(0, 0);
    let alive = true;
    eng.request({ kind: 'feed', ticker, limit: 300 }).then((r) => {
      if (alive && r.kind === 'feed') setArchive({ news: r.news, posts: r.posts });
    });
    return () => {
      alive = false;
    };
  }, [ticker, eng.request]);

  // 실시간으로 들어온 것 + 보관함
  const news = useMemo(() => {
    const live = eng.news.filter((n) => n.tickers.includes(ticker) || ticker in n.impact);
    const seen = new Set(live.map((n) => n.id));
    return [...live, ...archive.news.filter((n) => !seen.has(n.id))].sort((a, b) => b.time - a.time);
  }, [eng.news, archive.news, ticker]);
  const posts = useMemo(() => {
    const live = eng.posts.filter((p) => p.ticker === ticker);
    const seen = new Set(live.map((p) => p.id));
    return [...live, ...archive.posts.filter((p) => !seen.has(p.id))].sort((a, b) => b.time - a.time);
  }, [eng.posts, archive.posts, ticker]);

  const left = snap.sessionEnd - snap.now;

  return (
    <div className="detail">
      <div className="hud-bg" aria-hidden />
      <div className="detail-nav">
        <Nav page="stock" />
      </div>
      <header className="detail-top">
        <button className="back" onClick={back}>
          ← 뒤로
        </button>
        <div className="detail-title">
          <div>
            <span className="tk-big">{c.ticker}</span>
            <b>{c.name}</b>
            <span className="tag">{SECTORS[c.sector]}</span>
            {c.sector2 && <span className="tag">{SECTORS[c.sector2]}</span>}
            {q.halted && <span className="tag warn">거래 정지 · {q.haltReason}</span>}
          </div>
          <div className="dim small">
            {snap.sessionLabel}
            {left > 0 && snap.session !== 'closed' && ` · ${countdown(left)} 남음`} · 지수 {price(snap.index.level)} <span className={tone(snap.index.chg)}>{pp(snap.index.chgPct)}</span>
          </div>
        </div>
        <div className={`detail-price mono ${tone(q.chg)}`}>
          {price(q.price)}
          <small>
            {signed(q.chg)} ({pp(q.chgPct)})
          </small>
        </div>
      </header>

      <div className="detail-grid">
        <div className="detail-main">
          <ChartPanel target={{ key: q.ticker, label: `${q.ticker} ${c.name}`, live: q.price }} request={eng.request} now={snap.now} />

          <StockInfo eng={eng} q={q} news={news} open={open} />
        </div>

        <aside className="detail-side hud-panel">
          <div className="tabs">
            <button className={tab === 'news' ? 'on' : ''} onClick={() => setTab('news')}>
              관련 기사 {news.length}
            </button>
            <button className={tab === 'nux' ? 'on' : ''} onClick={() => setTab('nux')}>
              NUX Space 토론 {posts.length}
            </button>
          </div>
          <div className="side-scroll">
            {tab === 'news' && news.slice(0, 150).map((n) => <Article key={n.id} n={n} seed={eng.seed ?? 0} now={snap.now} open={open} self={ticker} />)}
            {tab === 'news' && !news.length && <div className="empty">아직 이 종목 기사가 없어요.</div>}
            {tab === 'nux' && posts.slice(0, 150).map((p) => <PostCard key={p.id} p={p} now={snap.now} compact />)}
            {tab === 'nux' && !posts.length && <div className="empty">아직 이 종목 글이 없어요.</div>}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Article({ n, seed, now, open, self }: { n: NewsItem; seed: number; now: number; open: (t: string) => void; self: string }) {
  const openNews = useOpenNews();
  const [expanded, setExpanded] = useState(false);
  // 1분 단위로만 다시 계산 (댓글은 분 단위로 붙는다)
  const minute = Math.floor(now / 60_000);
  const comments = useMemo(() => articleComments(seed, n, minute * 60_000 + 59_999), [seed, n, minute]);
  const imp = Object.entries(n.impact)
    .sort((a, b) => (b[0] === self ? 1 : 0) - (a[0] === self ? 1 : 0) || Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 5);
  return (
    <article className={`news imp-${n.importance}`}>
      <div className="news-meta small" onClick={() => setExpanded(!expanded)}>
        <span className={`cat c-${n.category}`}>{CAT[n.category]}</span>
        <span className="dim">{n.source}</span>
        {n.certainty !== '공식' && <span className={`cert ${n.certainty === '루머' ? 'rumor' : ''}`}>{n.certainty}</span>}
        <span className="dim right">{ago(n.time, now)}</span>
      </div>
      <h4 className="link" onClick={() => openNews(n)}>
        {n.headline}
      </h4>
      {expanded && <p className="body">{n.body}</p>}
      {imp.length > 0 && (
        <div className="impacts">
          {imp.map(([t, v]) => (
            <button key={t} className={`chip ${tone(v)} ${t === self ? 'self' : ''}`} onClick={() => t in TICKER_INDEX && t !== self && open(t)}>
              {t} {pct(v / 100, 1)}
            </button>
          ))}
        </div>
      )}
      <button className="cmt-toggle small" onClick={() => setExpanded(!expanded)}>
        💬 댓글 {comments.length} {expanded ? '접기' : '보기'}
      </button>
      {expanded && (
        <ul className="art-comments">
          {comments.map((cm) => (
            <li key={cm.id} className={cm.replyTo !== undefined ? 'reply' : ''}>
              <div className="small">
                <b className={cm.fixed ? 'author fixed' : 'author'}>{cm.author}</b>
                <span className="dim"> · {ago(cm.time, now)}</span>
                <span className="dim right">♥ {cm.likes}</span>
              </div>
              <p>
                {cm.replyTo !== undefined && <span className="dim">ㄴ </span>}
                {cm.text}
              </p>
            </li>
          ))}
          {!comments.length && <li className="dim small">{now - n.time < 3600_000 ? '아직 댓글이 없어요. 곧 달릴 거예요.' : '댓글이 없어요.'}</li>}
        </ul>
      )}
    </article>
  );
}
