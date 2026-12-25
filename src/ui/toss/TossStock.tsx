// 개별 종목 화면 (토스증권 종목 상세를 거의 그대로): 머리(이름·티커·가격·등락) → 탭(차트·옵션·종목정보·뉴스·커뮤니티).
// 차트 탭: 프리마켓/정규장 분리 차트, 기간 탭, 캔들/선, 전일 종가 점선, 시세 범위, 실시간·일별 시세.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import type { ChartBar, TossRange } from '../../engine/engine';
import type { Book } from '../../engine/book';
import type { NewsItem, Post } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { ago, big, countdown, int, pp, price, signed, tone } from '../format';
import { PostCard } from '../hud/PostCard';
import { StockInfo } from '../hud/StockInfo';
import { CAT, useOpenNews } from '../hud/NewsDetail';
import { TossChart, VS_LABEL, type ChartBase } from './TossChart';
import { TossOptions } from './TossOptions';
import { useAlerts, useBreakingOn, useChartKind, usePriceAlertOn, useTheme, useWatchlist } from './prefs';
import './toss.css';

// 호가 탭은 매매 기능을 붙일 때 다시 연다 (OrderBook은 남겨 둠)
type Tab = 'chart' | 'option' | 'info' | 'news' | 'community';
const TABS: { k: Tab; label: string }[] = [
  { k: 'chart', label: '차트' },
  { k: 'option', label: '옵션' },
  { k: 'info', label: '종목정보' },
  { k: 'news', label: '뉴스' },
  { k: 'community', label: '커뮤니티' },
];

export function TossStock({ eng, ticker, back, open }: { eng: EngineView; ticker: string; back: () => void; open: (t: string) => void }) {
  const snap = eng.snap!;
  const i = TICKER_INDEX[ticker];
  const c = COMPANIES[i];
  const q = snap.quotes[i];
  const [theme] = useTheme();
  const [tab, setTab] = useState<Tab>('chart');
  const [range, setRange] = useState<TossRange>('1d');
  const [ref, setRef] = useState<ChartBase | null>(null);
  const [kind, setKind] = useChartKind();
  const [hover, setHover] = useState<{ bar: ChartBar; base: number | null; label: string } | null>(null);
  const [watch, setWatch] = useWatchlist();
  const [menu, setMenu] = useState<'alert' | 'more' | 'search' | null>(null);
  const [archive, setArchive] = useState<{ news: NewsItem[]; posts: Post[] }>({ news: [], posts: [] });
  const [compact, setCompact] = useState(false);
  const headRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    setTab('chart');
    setMenu(null);
    let alive = true;
    eng.request({ kind: 'feed', ticker, limit: 300 }).then((r) => {
      if (alive && r.kind === 'feed') setArchive({ news: r.news, posts: r.posts });
    });
    return () => {
      alive = false;
    };
  }, [ticker, eng.request]);

  // 스크롤하면 위쪽 바에 이름·가격을 작게 (토스처럼)
  useEffect(() => {
    const on = () => {
      const r = headRef.current?.getBoundingClientRect();
      setCompact(!!r && r.bottom < 56);
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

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

  const liked = watch.includes(ticker);
  const toggleLike = () => setWatch(liked ? watch.filter((t) => t !== ticker) : [ticker, ...watch]);

  // 머리 가격: 차트를 누르고 있으면 그 시점 값
  // 가격은 정규장 기준: 정규장 중에는 지금 가격, 그 밖에는 지난 정규장 종가. 데이·프리마켓 시세는 해 모양 탭에서만 보인다
  // 데이·프리마켓 중에만 q.prev가 지난 정규장 종가다. 장이 닫혀 있으면 q.price가 마지막 종가다
  const extended = snap.session === 'day' || snap.session === 'pre';
  const now = extended && !(tab === 'chart' && range === 'pre') ? q.prev : q.price;
  const shown = hover ? hover.bar.close : now;
  // 등락은 고른 기간 시작 전 거래일의 정규장 종가와 비교한다. 기간을 바꿔 새 기준가를 받기 전에는 비워 둔다
  const base = hover ? hover.base : ref?.ticker === ticker && ref.range === range ? ref.base : null;
  const diff = base != null ? shown - base : NaN;
  const diffPct = base ? (diff / base) * 100 : NaN;
  // 상장 첫날은 견줄 정규장이 없어 공모가가 기준이다
  const firstDay = range === '1d' && snap.ipos.some((v) => v.ticker === ticker && v.offer === q.prev);
  const vsLabel = hover ? hover.label : firstDay ? '공모가보다' : VS_LABEL[range];
  const left = snap.sessionEnd - snap.now;

  return (
    <div className={`toss ${theme}`}>
      <div className={`ts-bar ${compact ? 'compact' : ''}`}>
        <button className="ts-icon" onClick={back} aria-label="뒤로">
          <svg width="24" height="24" viewBox="0 0 24 24">
            <path d="M15 4 7 12l8 8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="ts-bar-mid">
          {compact && (
            <>
              <b>{c.name}</b>
              <span className="ts-num">{price(shown)}</span>
              <span className={`ts-num ${tone(diff)}`}>{pp(diffPct, 1)}</span>
            </>
          )}
        </div>
        <button className={`ts-icon heart ${liked ? 'on' : ''}`} onClick={toggleLike} aria-label={liked ? '관심 종목에서 빼기' : '관심 종목에 담기'} aria-pressed={liked}>
          <svg width="26" height="26" viewBox="0 0 24 24">
            <path d="M12 21s-7.5-4.6-9.4-9.3C1.2 8.2 3.4 4.5 7 4.5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.6 0 5.8 3.7 4.4 7.2C19.5 16.4 12 21 12 21z" />
          </svg>
        </button>
        <button className="ts-icon bell" onClick={() => setMenu(menu === 'alert' ? null : 'alert')} aria-label="가격 알림">
          <svg width="26" height="26" viewBox="0 0 24 24">
            <path d="M12 3a6 6 0 0 0-6 6v4.2L4.3 16.5c-.4.7.1 1.5.9 1.5h13.6c.8 0 1.3-.8.9-1.5L18 13.2V9a6 6 0 0 0-6-6z" />
            <circle cx="12" cy="20.2" r="2" />
          </svg>
        </button>
        <button className="ts-icon" onClick={() => setMenu(menu === 'more' ? null : 'more')} aria-label="더 보기">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="19" cy="12" r="2" />
          </svg>
        </button>
        {menu === 'alert' && <AlertMenu ticker={ticker} now={q.price} close={() => setMenu(null)} />}
        {menu === 'more' && (
          <div className="ts-pop more">
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(location.href);
                setMenu(null);
              }}
            >
              링크 복사
            </button>
          </div>
        )}
      </div>

      <div className="ts-page">
        <main className="ts-main">
          <header className="ts-head" ref={headRef}>
            <div className="ts-name">
              <h1>{c.name}</h1>
              <button className="ts-chip" onClick={() => setMenu(menu === 'search' ? null : 'search')} aria-label="다른 종목 찾기">
                {c.ticker}
                <svg width="14" height="14" viewBox="0 0 24 24">
                  <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
                  <path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                </svg>
              </button>
              {menu === 'search' && <SearchPop eng={eng} open={(t) => (setMenu(null), open(t))} close={() => setMenu(null)} />}
            </div>
            <div className="ts-price-row">
              <div className="ts-price ts-num">
                {price(shown)}
                <small>NUD</small>
              </div>
              <div className="ts-session">
                <span className={`ts-sess s-${snap.session}`}>{snap.sessionLabel}</span>
                {left > 0 && snap.session !== 'closed' && <span className="ts-sub">{countdown(left)} 남음</span>}
              </div>
            </div>
            <div className="ts-change">
              <span className="ts-sub">{vsLabel}</span>{' '}
              <span className={`ts-num ${tone(diff)}`}>
                {signed(diff)} ({Number.isFinite(diffPct) ? Math.abs(diffPct).toFixed(1) : '—'}%)
              </span>
              {q.halted && <span className="ts-halt">거래 정지 · {q.haltReason}</span>}
            </div>
            <div className="ts-tags">
              <span>{SECTORS[c.sector]}</span>
              {c.sector2 && <span>{SECTORS[c.sector2]}</span>}
              <span>시총 {big(q.cap)}</span>
            </div>
          </header>

          <nav className="ts-tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>
                {t.label}
                {t.k === 'news' && news.length > 0 && <em>{news.length > 99 ? '99+' : news.length}</em>}
              </button>
            ))}
          </nav>

          {tab === 'chart' && (
            <section className="ts-sec chart">
              <TossChart ticker={ticker} request={eng.request} live={q.price} now={snap.now} session={snap.session} range={range} setRange={setRange} kind={kind} setKind={setKind} onBase={setRef} onHover={setHover} />
              <Quotes eng={eng} ticker={ticker} />
              <PreviewNews news={news} now={snap.now} more={() => setTab('news')} self={ticker} />
              <section className="ts-card">
                <h3 className="ts-h3">
                  커뮤니티 <button onClick={() => setTab('community')}>더 보기</button>
                </h3>
                {posts.slice(0, 3).map((p) => (
                  <PostCard key={p.id} p={p} now={snap.now} compact news={p.news && news.find((n) => n.id === p.news!.id)} />
                ))}
                {!posts.length && <div className="ts-empty">아직 이 종목 글이 없어요.</div>}
              </section>
            </section>
          )}

          {tab === 'option' && (
            <section className="ts-sec options">
              <TossOptions ticker={ticker} request={eng.request} />
            </section>
          )}

          {tab === 'info' && (
            <section className="ts-sec info">
              <StockInfo eng={eng} q={q} news={news} open={open} />
            </section>
          )}

          {tab === 'news' && (
            <section className="ts-sec">
              <NewsList news={news.slice(0, 150)} now={snap.now} self={ticker} />
              {!news.length && <div className="ts-empty">아직 이 종목 기사가 없어요.</div>}
            </section>
          )}

          {tab === 'community' && (
            <section className="ts-sec community">
              {posts.slice(0, 150).map((p) => (
                <PostCard key={p.id} p={p} now={snap.now} compact news={p.news && news.find((n) => n.id === p.news!.id)} />
              ))}
              {!posts.length && <div className="ts-empty">아직 이 종목 글이 없어요.</div>}
            </section>
          )}
        </main>

        <aside className="ts-side">
          <SideList eng={eng} ticker={ticker} open={open} />
        </aside>
      </div>
    </div>
  );
}

/* ── 시세: 1일·52주 범위, 주요 값, 일별 시세 ── */
function Quotes({ eng, ticker }: { eng: EngineView; ticker: string }) {
  const snap = eng.snap!;
  const q = snap.quotes[TICKER_INDEX[ticker]];
  const offer = snap.ipos.find((v) => v.ticker === ticker)?.offer;
  const [daily, setDaily] = useState<ChartBar[]>([]);
  const [w52, setW52] = useState<{ hi: number; lo: number } | null>(null);

  useEffect(() => {
    let alive = true;
    eng.request({ kind: 'tchart', target: ticker, range: '1y' }).then((r) => {
      if (!alive || r.kind !== 'tchart') return;
      const b = r.chart.bars;
      setDaily(b.slice(-11));
      if (b.length) setW52({ hi: Math.max(...b.map((x) => x.high)), lo: Math.min(...b.map((x) => x.low)) });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticker, eng.request]);


  const hi = w52 ? Math.max(w52.hi, q.high) : q.high;
  const lo = w52 ? Math.min(w52.lo, q.low) : q.low;
  const pos = (v: number, a: number, b: number) => `${b > a ? Math.min(100, Math.max(0, ((v - a) / (b - a)) * 100)) : 50}%`;

  return (
    <>
      <section className="ts-card">
        <h3 className="ts-h3">시세</h3>
        <div className="ts-range">
          <span className="ts-sub">1일 범위</span>
          <div className="ts-rbar">
            <i style={{ left: pos(q.price, q.low, q.high) }} />
          </div>
          <div className="ts-rnum ts-num">
            <span>{price(q.low)}</span>
            <span>{price(q.high)}</span>
          </div>
        </div>
        <div className="ts-range">
          <span className="ts-sub">52주 범위</span>
          <div className="ts-rbar">
            <i style={{ left: pos(q.price, lo, hi) }} />
          </div>
          <div className="ts-rnum ts-num">
            <span>{price(lo)}</span>
            <span>{price(hi)}</span>
          </div>
        </div>
        <dl className="ts-kv">
          <dt>시작가</dt>
          <dd className="ts-num">{price(q.open)}</dd>
          <dt>전일 종가</dt>
          <dd className="ts-num">{price(q.prev)}</dd>
          <dt>거래량</dt>
          <dd className="ts-num">{int(q.volume)}주</dd>
          <dt>거래대금</dt>
          <dd className="ts-num">{big(q.value)}</dd>
        </dl>
      </section>

      <section className="ts-card">
        <h3 className="ts-h3">일별 시세</h3>
        <table className="ts-table">
          <thead>
              <tr>
                <th>일자</th>
                <th>종가</th>
                <th>등락률</th>
                <th>거래량(주)</th>
              </tr>
          </thead>
          <tbody>
            {[...daily]
                  .map((b, k, arr) => ({ b, prev: arr[k - 1]?.close }))
                  // 상장한 지 얼마 안 된 종목은 첫날도 보여 주고 공모가와 견준다
                  .map((r, k, arr) => (k === 0 && offer && arr.length < 11 ? { ...r, prev: offer } : r))
                  .slice(offer && daily.length < 11 ? 0 : 1)
                  .reverse()
                  .map(({ b, prev }) => {
                    const ch = prev ? (b.close / prev - 1) * 100 : 0;
                    const d = new Date(b.time * 1000);
                    return (
                      <tr key={b.time}>
                        <td className="ts-num ts-sub">
                          {d.getUTCMonth() + 1}.{String(d.getUTCDate()).padStart(2, '0')}
                        </td>
                        <td className="ts-num">{price(b.close)}</td>
                        <td className={`ts-num ${tone(ch)}`}>{pp(ch)}</td>
                        <td className="ts-num">{int(b.volume)}</td>
                      </tr>
                    );
                  })}
          </tbody>
        </table>
      </section>
    </>
  );
}

/* ── 호가 ── */
export function OrderBook({ eng, ticker }: { eng: EngineView; ticker: string }) {
  const snap = eng.snap!;
  const q = snap.quotes[TICKER_INDEX[ticker]];
  const [book, setBook] = useState<Book | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      eng.request({ kind: 'book', ticker }).then((r) => {
        if (alive && r.kind === 'book') setBook(r.book);
      });
    void load();
    const id = setInterval(load, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [ticker, eng.request]);
  if (!book) return <section className="ts-sec ts-empty">호가를 불러오는 중…</section>;
  const asks = book.asks.slice(0, 10);
  const bids = book.bids.slice(0, 10);
  const max = Math.max(1, ...asks.map((a) => a[1]), ...bids.map((b) => b[1]));
  const sumA = asks.reduce((s, a) => s + a[1], 0);
  const sumB = bids.reduce((s, b) => s + b[1], 0);
  const chg = (p: number) => (q.prev ? (p / q.prev - 1) * 100 : 0);
  return (
    <section className="ts-sec book">
      {snap.session === 'closed' && <div className="ts-note">장이 닫혀 있어요. 마지막 호가를 보여 드려요.</div>}
      <div className="ob">
        {[...asks].reverse().map(([p, v]) => (
          <div key={`a${p}`} className="ob-row ask">
            <span className="ob-q">
              <i style={{ width: `${(v / max) * 100}%` }} />
              <b className="ts-num">{int(v)}</b>
            </span>
            <span className={`ob-p ts-num ${tone(chg(p))} ${Math.abs(p - q.price) < 1e-9 ? 'cur' : ''}`}>
              {price(p)}
              <small>{pp(chg(p))}</small>
            </span>
            <span />
          </div>
        ))}
        {bids.map(([p, v]) => (
          <div key={`b${p}`} className="ob-row bid">
            <span />
            <span className={`ob-p ts-num ${tone(chg(p))}`}>
              {price(p)}
              <small>{pp(chg(p))}</small>
            </span>
            <span className="ob-q">
              <i style={{ width: `${(v / max) * 100}%` }} />
              <b className="ts-num">{int(v)}</b>
            </span>
          </div>
        ))}
        <div className="ob-sum ts-num">
          <span className="down">판매 대기 {int(sumA)}</span>
          <span className="ts-sub">잔량 합계</span>
          <span className="up">구매 대기 {int(sumB)}</span>
        </div>
      </div>
    </section>
  );
}

/* ── 뉴스 ── */
function NewsList({ news, now, self }: { news: NewsItem[]; now: number; self: string }) {
  const openNews = useOpenNews();
  return (
    <ul className="ts-news">
      {news.map((n) => {
        const v = n.impact[self];
        return (
          <li key={n.id} onClick={() => openNews(n)}>
            <div className="tn-body">
              <b>
                {!!n.story?.n && <em className="nw-next">후속</em>}
                {n.headline}
              </b>
              <span className="ts-sub">
                {n.source} · {ago(n.time, now)} · {CAT[n.category]}
                {n.certainty !== '공식' && <em className="tn-cert"> · {n.certainty}</em>}
              </span>
            </div>
            {v !== undefined && (
              <span className={`tn-imp ts-num ${tone(v)}`} title="기사가 이 종목에 준 영향">
                {pp(v, 1)}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function PreviewNews({ news, now, more, self }: { news: NewsItem[]; now: number; more: () => void; self: string }) {
  return (
    <section className="ts-card">
      <h3 className="ts-h3">
        관련 뉴스 <button onClick={more}>더 보기</button>
      </h3>
      <NewsList news={news.slice(0, 4)} now={now} self={self} />
      {!news.length && <div className="ts-empty">아직 이 종목 기사가 없어요.</div>}
    </section>
  );
}

/* ── 오른쪽: 관심 종목 · 같은 업종 · 거래대금 순위 (토스 PC 사이드창처럼) ── */
function SideList({ eng, ticker, open }: { eng: EngineView; ticker: string; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [watch] = useWatchlist();
  const [tab, setTab] = useState<'watch' | 'value'>(watch.length ? 'watch' : 'value');
  const c = COMPANIES[TICKER_INDEX[ticker]];
  const list =
    tab === 'watch'
      ? watch.filter((t) => t in TICKER_INDEX).map((t) => snap.quotes[TICKER_INDEX[t]])
      : [...snap.quotes].sort((a, b) => b.value - a.value).slice(0, 12);
  const peers = snap.quotes.filter((o) => o.ticker !== ticker && COMPANIES[TICKER_INDEX[o.ticker]].sector === c.sector).slice(0, 6);
  const Row = ({ t, rank }: { t: string; rank?: number }) => {
    const o = snap.quotes[TICKER_INDEX[t]];
    return (
      <button className={`sl-row ${t === ticker ? 'on' : ''}`} onClick={() => open(t)}>
        {rank != null && <span className="sl-rank ts-num">{rank}</span>}
        <span className="sl-name">
          <b>{COMPANIES[TICKER_INDEX[t]].name}</b>
          <span className="ts-sub">{t}</span>
        </span>
        <span className="sl-px ts-num">
          {price(o.price)}
          <em className={tone(o.chgPct)}>{pp(o.chgPct)}</em>
        </span>
      </button>
    );
  };
  return (
    <>
      <section className="ts-card side">
        <div className="ts-seg">
          <button className={tab === 'watch' ? 'on' : ''} onClick={() => setTab('watch')}>
            관심 종목
          </button>
          <button className={tab === 'value' ? 'on' : ''} onClick={() => setTab('value')}>
            거래대금 순위
          </button>
        </div>
        {list.map((o, k) => (
          <Row key={o.ticker} t={o.ticker} rank={tab === 'value' ? k + 1 : undefined} />
        ))}
        {tab === 'watch' && !list.length && <div className="ts-empty">하트를 누르면 여기 모여요.</div>}
      </section>
      {peers.length > 0 && (
        <section className="ts-card side">
          <h3 className="ts-h3">같은 업종 · {SECTORS[c.sector]}</h3>
          {peers.map((o) => (
            <Row key={o.ticker} t={o.ticker} />
          ))}
        </section>
      )}
    </>
  );
}

/* ── 가격 알림 ── */
function AlertMenu({ ticker, now, close }: { ticker: string; now: number; close: () => void }) {
  const [alerts, setAlerts] = useAlerts();
  const mine = alerts.filter((a) => a.ticker === ticker);
  const [v, setV] = useState(() => (Math.round(now * 1.05 * 100) / 100).toFixed(2));
  const add = () => {
    const p = Number(v.replace(/,/g, ''));
    if (!Number.isFinite(p) || p <= 0) return;
    setAlerts([...alerts, { ticker, price: p, dir: p >= now ? 'up' : 'down', created: Date.now() }]);
  };
  return (
    <div className="ts-pop alert">
      <b>가격 알림</b>
      <p className="ts-sub">이 가격에 닿으면 화면에 알려 드려요. (앱이 켜져 있을 때)</p>
      <div className="al-in">
        <input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} aria-label="알림 가격" />
        <button onClick={add}>추가</button>
      </div>
      <div className="al-quick">
        {[-10, -5, 5, 10].map((d) => (
          <button key={d} onClick={() => setV((now * (1 + d / 100)).toFixed(2))}>
            {d > 0 ? '+' : ''}
            {d}%
          </button>
        ))}
      </div>
      {mine.map((a) => (
        <div key={a.created} className="al-row">
          <span className="ts-num">
            {price(a.price)} {a.dir === 'up' ? '이상' : '이하'}
          </span>
          <button onClick={() => setAlerts(alerts.filter((x) => x !== a))}>삭제</button>
        </div>
      ))}
      <button className="al-close" onClick={close}>
        닫기
      </button>
    </div>
  );
}

/* ── 종목 찾기 ── */
function SearchPop({ eng, open, close }: { eng: EngineView; open: (t: string) => void; close: () => void }) {
  const [s, setS] = useState('');
  const snap = eng.snap!;
  const k = s.trim().toLowerCase();
  const list = COMPANIES.map((c, i) => ({ c, q: snap.quotes[i] })).filter(({ c }) => !k || c.ticker.toLowerCase().includes(k) || c.name.toLowerCase().includes(k));
  return (
    <div className="ts-pop search">
      <input autoFocus placeholder="종목 이름이나 티커" value={s} onChange={(e) => setS(e.target.value)} onKeyDown={(e) => (e.key === 'Escape' ? close() : e.key === 'Enter' && list[0] && open(list[0].c.ticker))} />
      <div className="sp-list">
        {list.slice(0, 12).map(({ c, q }) => (
          <button key={c.ticker} onClick={() => open(c.ticker)}>
            <b>{c.name}</b> <span className="ts-sub">{c.ticker}</span>
            <span className={`ts-num ${tone(q.chgPct)}`}>{pp(q.chgPct)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** 가격 알림 감시: 어느 화면에 있든 알림 가격을 넘으면 토스트를 띄운다 */
export function AlertWatcher({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const [alerts, setAlerts] = useAlerts();
  const [priceOn] = usePriceAlertOn();
  const [breakingOn] = useBreakingOn();
  const [toast, setToast] = useState<{ text: string; go: () => void } | null>(null);
  const openNews = useOpenNews();
  const snap = eng.snap;
  // 속보: 켜 둔 뒤 새로 나온 것만. 루머는 띄우지 않는다
  const seen = useRef(snap?.now ?? 0);
  useEffect(() => {
    const n = eng.news.find((x) => x.time > seen.current && x.importance >= 3 && x.certainty !== '루머');
    seen.current = Math.max(seen.current, snap?.now ?? 0);
    if (n && breakingOn) setToast({ text: `속보 · ${n.headline}`, go: () => openNews(n) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eng.news]);
  useEffect(() => {
    if (!snap || !priceOn || !alerts.length) return;
    const hit = alerts.find((a) => {
      const q = snap.quotes[TICKER_INDEX[a.ticker]];
      return q && (a.dir === 'up' ? q.price >= a.price : q.price <= a.price);
    });
    if (!hit) return;
    setAlerts(alerts.filter((a) => a !== hit));
    const c = COMPANIES[TICKER_INDEX[hit.ticker]];
    setToast({ go: () => open(hit.ticker), text: `${c.name} ${price(hit.price)} ${hit.dir === 'up' ? '돌파' : '하회'} · 지금 ${price(snap.quotes[TICKER_INDEX[hit.ticker]].price)}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap?.now]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(id);
  }, [toast]);
  if (!toast) return null;
  return (
    <button className="ts-toast" onClick={() => (toast.go(), setToast(null))}>
      🔔 {toast.text}
    </button>
  );
}
