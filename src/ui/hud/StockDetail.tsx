// 종목 상세: 시세 머리, 차트, 기업 정보, 관련 기사(기사 댓글 포함), NUX Space 토론
import { useEffect, useMemo, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { RELATIONS, type RelType } from '../../engine/data/world';
import { articleComments } from '../../engine/articleComments';
import type { NewsItem, Post } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { ChartPanel } from '../components/ChartPanel';
import { ago, big, countdown, hm, int, pct, pp, price, signed, tone } from '../format';
import { PLACES } from './geo';
import { Nav } from './Nav';
import { upcomingFor } from '../../engine/events';
import { KIND_LABEL } from './NuxCalendar';

const EXPO: Record<string, string> = { 생산: '생산', 높음: '많이 씀', 중간: '조금 씀', 낮음: '거의 안 씀' };
const REL: Record<RelType, string> = {
  competition: '경쟁',
  supplier: '공급',
  logistics: '물류',
  credit: '금융',
  substitution: '대체',
  customer: '고객',
  risk_demand: '위기 수요',
};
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

  const rels = RELATIONS.filter((r) => r.from === ticker || r.to === ticker).map((r) => ({ other: r.from === ticker ? r.to : r.from, type: r.type, w: r.w }));
  const shares = (c.capT * 1e12) / c.price;
  const place = PLACES[i];
  const left = snap.sessionEnd - snap.now;
  const upcoming = useMemo(() => upcomingFor(ticker, snap.now).slice(0, 4), [ticker, Math.floor(snap.now / 60_000)]);
  const pastEarn = news.filter((n) => n.eventPhase === 'result' && n.eventId?.startsWith(`earn-${ticker}-`)).slice(0, 4);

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
          <div className="stat-strip mono small">
            <S k="시가" v={price(q.open)} />
            <S k="고가" v={price(q.high)} />
            <S k="저가" v={price(q.low)} />
            <S k="전일" v={price(q.prev)} />
            <S k="매수호가" v={price(q.bid)} />
            <S k="매도호가" v={price(q.ask)} />
            <S k="거래량" v={int(q.volume)} />
            <S k="거래대금" v={big(q.value)} />
            <S k="시가총액" v={big(q.cap)} />
          </div>
          <ChartPanel target={{ key: q.ticker, label: `${q.ticker} ${c.name}`, live: q.price }} request={eng.request} now={snap.now} />

          <section className="hud-panel company">
            <h3>
              <b>//</b> 기업 정보
            </h3>
            <p className="role">{c.role}</p>
            <dl className="facts">
              <F k="본거지" v={c.home} />
              <F k="홀로그램 위치" v={place.kind === 'orbit' ? `${place.city} 궤도` : place.city} />
              <F k="상장" v={`RE${Number(c.listed.slice(0, 4)) - 2000} (${c.listed})`} />
              <F k="발행주식" v={`${big(shares)}주`} />
              <F k="지수 비중(기준)" v={`${c.weight}%`} />
              <F k="베타" v={c.beta.toFixed(2)} />
              <F k="연 변동성" v={pct(c.idio, 0)} />
              <F k="기대 성장률" v={pct(c.growth, 0)} />
              <F k="비브라늄" v={EXPO[c.vib]} />
              <F k="언옵테늄" v={EXPO[c.uno]} />
            </dl>
            <div className="co-events">
              <span className="dim small">다가오는 일정</span>
              <ul className="upcoming">
                {upcoming.map((e) => (
                  <li key={e.id}>
                    <span className="mono dim">
                      {new Date(e.time + 9 * 3600_000).getUTCMonth() + 1}/{new Date(e.time + 9 * 3600_000).getUTCDate()} {hm(e.time)}
                    </span>
                    <span className={`ev-kind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
                    <span className="hl">
                      {e.title}
                      {e.timing && <em className="dim"> · {e.timing === 'BMO' ? '장 전' : '장 후'}</em>}
                    </span>
                  </li>
                ))}
                {!upcoming.length && <li className="dim">4개월 안에 잡힌 일정이 없어요</li>}
              </ul>
              {pastEarn.length > 0 && (
                <>
                  <span className="dim small">지난 실적</span>
                  <ul className="upcoming">
                    {pastEarn.map((n) => (
                      <li key={n.id}>
                        <span className={`mono ${tone(n.impact[ticker] ?? 0)}`}>{pp(n.impact[ticker] ?? 0, 1)}</span>
                        <span className="hl">{n.headline}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            {rels.length > 0 && (
              <div className="rels">
                <span className="dim small">연결된 기업</span>
                {rels.map((r) => {
                  const oq = snap.quotes[TICKER_INDEX[r.other]];
                  return (
                    <button key={r.other + r.type} className="chip" onClick={() => open(r.other)}>
                      {REL[r.type]} · {r.other} <i className={tone(oq?.chgPct ?? 0)}>{pp(oq?.chgPct ?? 0)}</i>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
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
            {tab === 'nux' && posts.slice(0, 150).map((p) => <PostView key={p.id} p={p} now={snap.now} />)}
            {tab === 'nux' && !posts.length && <div className="empty">아직 이 종목 글이 없어요.</div>}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Article({ n, seed, now, open, self }: { n: NewsItem; seed: number; now: number; open: (t: string) => void; self: string }) {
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
      <h4 onClick={() => setExpanded(!expanded)}>{n.headline}</h4>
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

function PostView({ p, now }: { p: Post; now: number }) {
  return (
    <article className="post">
      <div className="news-meta small">
        <span className={`ptag t-${p.tag}`}>{p.tag}</span>
        <span className={p.fixed ? 'author fixed' : 'author'}>{p.author}</span>
        <span className="dim right">{ago(p.time, now)}</span>
      </div>
      <p>{p.text}</p>
      <div className="post-foot small dim">
        <span>추천 {p.up}</span>
        <span>비추 {p.down}</span>
        <span>댓글 {p.comments.length}</span>
      </div>
      {p.comments.length > 0 && (
        <ul className="comments small">
          {p.comments.map((cm, k) => (
            <li key={k}>
              <b>{cm.author}</b> {cm.text}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function S({ k, v }: { k: string; v: string }) {
  return (
    <span className="stat">
      <i>{k}</i> {v}
    </span>
  );
}

function F({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}
