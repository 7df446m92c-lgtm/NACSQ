// 개별 종목 화면 (토스증권 종목 상세를 거의 그대로): 머리(이름·티커·가격·등락) → 탭(차트·옵션·종목정보·뉴스·커뮤니티).
// ETF(#/s/NACQ)도 이 화면을 쓴다. 옵션·종목정보 대신 구성 종목·상품정보 탭이 나온다 (etf/EtfInfo.tsx).
// 차트 탭: 프리마켓/정규장 분리 차트, 기간 탭, 캔들/선, 전일 종가 점선, 시세 범위, 일별 시세, 투자자 평단가.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { ETFS, ETF_GROUPS, ETF_INDEX, etfOf, isNew, levLabel } from '../../engine/data/etfs';
import type { ChartBar, TossRange } from '../../engine/engine';
import type { Book } from '../../engine/book';
import type { NewsItem, Post } from '../../engine/types';
import { EtfHoldings, EtfInfo, EtfSoon, etfTopic, useEtfView } from '../etf/EtfInfo';
import { SOON, isQuoted, isSoon, nameOf, quoteOf } from '../quotes';
import type { EngineView } from '../useEngine';
import { ago, big, int, pp, price, signed, tone } from '../format';
import { PostCard } from '../hud/PostCard';
import { StockInfo } from '../hud/StockInfo';
import { CAT, useOpenNews } from '../hud/NewsDetail';
import { useRegularRange } from './regularRange';
import { TossChart, VS_LABEL, defaultRange, type ChartBase } from './TossChart';
import { TossOptions } from './TossOptions';
import { CostCard } from './CostCard';
import { useAlerts, useBreakingOn, useChartKind, usePriceAlertOn, useTheme, useWatchlist } from './prefs';
import './toss.css';

// 호가 탭은 매매 기능을 붙일 때 다시 연다 (OrderBook은 남겨 둠)
type Tab = 'chart' | 'option' | 'hold' | 'info' | 'news' | 'community';
const TABS: { k: Tab; label: string }[] = [
  { k: 'chart', label: '차트' },
  { k: 'option', label: '옵션' },
  { k: 'info', label: '종목정보' },
  { k: 'news', label: '뉴스' },
  { k: 'community', label: '커뮤니티' },
];
const ETF_TABS: { k: Tab; label: string }[] = [
  { k: 'chart', label: '차트' },
  { k: 'hold', label: '구성 종목' },
  { k: 'info', label: '상품정보' },
  { k: 'news', label: '뉴스' },
  { k: 'community', label: '커뮤니티' },
];

export function TossStock({ eng, ticker, back, open }: { eng: EngineView; ticker: string; back: () => void; open: (t: string) => void }) {
  const snap = eng.snap!;
  const etf = etfOf(ticker);
  const c = etf ? null : COMPANIES[TICKER_INDEX[ticker]];
  const q = quoteOf(snap, ticker)!;
  const soon = isSoon(ticker, snap.now);
  const etfView = useEtfView(eng, etf ? ticker : null);
  // 선물·국채·변동성 ETF는 담은 종목이 없다
  const tabs = !etf ? TABS : etfView && !etfView.holdings.length ? ETF_TABS.filter((t) => t.k !== 'hold') : ETF_TABS;
  const [theme] = useTheme();
  const [tab, setTab] = useState<Tab>('chart');
  // 처음 여는 기간은 장 시간에 맞춘다: 데이·프리마켓에는 프리마켓, 그 밖에는 1일. 직접 고르면 그 종목을 보는 동안 그대로 둔다
  const [picked, setPicked] = useState<{ ticker: string; range: TossRange } | null>(null);
  const range = picked?.ticker === ticker ? picked.range : defaultRange(snap.session);
  const setRange = (r: TossRange) => setPicked({ ticker, range: r });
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
    eng.request({ kind: 'feed', ticker: etfOf(ticker) ? null : ticker, limit: etfOf(ticker) ? 1500 : 300 }).then((r) => {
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

  // ETF는 담은 종목이나 기초자산을 다룬 기사와 글을 모은다
  const topic = useMemo(() => (etf ? etfTopic(etf, etfView) : null), [etf, etfView]);
  const news = useMemo(() => {
    const mine = topic?.news ?? ((n: NewsItem) => n.tickers.includes(ticker) || ticker in n.impact);
    const live = eng.news.filter(mine);
    const seen = new Set(live.map((n) => n.id));
    return [...live, ...archive.news.filter((n) => !seen.has(n.id) && mine(n))].sort((a, b) => b.time - a.time);
  }, [eng.news, archive.news, ticker, topic]);
  const posts = useMemo(() => {
    const mine = topic?.post ?? ((p: Post) => p.ticker === ticker);
    const live = eng.posts.filter(mine);
    const seen = new Set(live.map((p) => p.id));
    return [...live, ...archive.posts.filter((p) => !seen.has(p.id) && mine(p))].sort((a, b) => b.time - a.time);
  }, [eng.posts, archive.posts, ticker, topic]);

  const liked = watch.includes(ticker);
  const toggleLike = () => setWatch(liked ? watch.filter((t) => t !== ticker) : [ticker, ...watch]);

  // 머리 가격: 차트를 누르고 있으면 그 시점 값
  // 가격은 정규장 기준: 정규장 중에는 지금 가격, 그 밖에는 지난 정규장 종가. 데이·프리마켓 시세는 해 모양 탭을 골랐을 때 보인다
  // 데이·프리마켓 중에만 q.prev가 지난 정규장 종가다. 장이 닫혀 있으면 q.price가 마지막 종가다
  const extended = snap.session === 'day' || snap.session === 'pre';
  const now = extended && range !== 'pre' ? q.prev : q.price;
  const shown = hover ? hover.bar.close : now;
  // 등락은 고른 기간 시작 전 거래일의 정규장 종가와 비교한다. 기간을 바꿔 새 기준가를 받기 전에는 비워 둔다
  const base = hover ? hover.base : ref?.ticker === ticker && ref.range === range ? ref.base : null;
  const diff = base != null ? shown - base : NaN;
  const diffPct = base ? (diff / base) * 100 : NaN;
  // 상장 첫날은 견줄 정규장이 없어 공모가가 기준이다
  const firstDay = range === '1d' && snap.ipos.some((v) => v.ticker === ticker && v.offer === q.prev);
  const vsLabel = hover ? hover.label : etf && isNew(etf) && base != null && ref?.baseDay === null ? '출시 기준가보다' : firstDay ? '공모가보다' : VS_LABEL[range];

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
              <b>{etf ? ticker : nameOf(ticker)}</b>
              <span className="ts-num">{price(shown)}</span>
              {!soon && <span className={`ts-num ${tone(diff)}`}>{pp(diffPct, 1)}</span>}
            </>
          )}
        </div>
        <button className={`ts-icon heart ${liked ? 'on' : ''}`} onClick={toggleLike} aria-label={liked ? '관심 종목에서 빼기' : '관심 종목에 담기'} aria-pressed={liked}>
          <svg width="26" height="26" viewBox="0 0 24 24">
            <path d="M12 21s-7.5-4.6-9.4-9.3C1.2 8.2 3.4 4.5 7 4.5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.6 0 5.8 3.7 4.4 7.2C19.5 16.4 12 21 12 21z" />
          </svg>
        </button>
        {!soon && <button className="ts-icon bell" onClick={() => setMenu(menu === 'alert' ? null : 'alert')} aria-label="가격 알림">
          <svg width="26" height="26" viewBox="0 0 24 24">
            <path d="M12 3a6 6 0 0 0-6 6v4.2L4.3 16.5c-.4.7.1 1.5.9 1.5h13.6c.8 0 1.3-.8.9-1.5L18 13.2V9a6 6 0 0 0-6-6z" />
            <circle cx="12" cy="20.2" r="2" />
          </svg>
        </button>}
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
            <div className={`ts-name ${etf ? 'etf-long' : ''}`}>
              <h1>{nameOf(ticker)}</h1>
              <button className="ts-chip" onClick={() => setMenu(menu === 'search' ? null : 'search')} aria-label="다른 종목 찾기">
                {ticker}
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
            </div>
            {soon ? <div className="ts-change ts-sub">출시 기준가</div> : <div className="ts-change">
              <span className="ts-sub">{vsLabel}</span>{' '}
              <span className={`ts-num ${tone(diff)}`}>
                {signed(diff)} ({Number.isFinite(diffPct) ? Math.abs(diffPct).toFixed(1) : '—'}%)
              </span>
              {q.halted && <span className="ts-halt">거래 정지{c && ` · ${snap.quotes[TICKER_INDEX[ticker]].haltReason}`}</span>}
            </div>}
            <div className="ts-tags">
              {etf ? (
                <>
                  <span>ETF · {ETF_GROUPS.find((g) => g.k === etf.group)!.label}</span>
                  {levLabel(etf) && <span>{levLabel(etf)}</span>}
                  <span>{soon ? '시작 순자산' : '순자산'} {big(snap.etfs[ETF_INDEX[ticker]].aum)}</span>
                </>
              ) : (
                <>
                  <span>{SECTORS[c!.sector]}</span>
                  {c!.sector2 && <span>{SECTORS[c!.sector2]}</span>}
                  <span>시총 {big(snap.quotes[TICKER_INDEX[ticker]].cap)}</span>
                </>
              )}
            </div>
          </header>

          <nav className="ts-tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>
                {t.label}
                {t.k === 'news' && news.length > 0 && <em>{news.length > 99 ? '99+' : news.length}</em>}
              </button>
            ))}
          </nav>

          {tab === 'chart' && soon && (
            <section className="ts-sec ei-first">
              <EtfSoon e={etf!} />
            </section>
          )}
          {tab === 'chart' && !soon && (
            <section className="ts-sec chart">
              <TossChart ticker={ticker} request={eng.request} live={q.price} now={snap.now} session={snap.session} range={range} setRange={setRange} kind={kind} setKind={setKind} onBase={setRef} onHover={setHover} />
              <Quotes eng={eng} ticker={ticker} />
              <CostCard eng={eng} ticker={ticker} />
            </section>
          )}

          {tab === 'option' && (
            <section className="ts-sec options">
              <TossOptions ticker={ticker} request={eng.request} />
            </section>
          )}

          {tab === 'hold' && etf && (
            <section className="ts-sec ei-first">
              <EtfHoldings eng={eng} e={etf} view={etfView} open={open} />
            </section>
          )}

          {tab === 'info' && (
            <section className={`ts-sec info ${etf ? 'ei-first' : ''}`}>
              {etf ? <EtfInfo e={etf} q={snap.etfs[ETF_INDEX[ticker]]} view={etfView} /> : <StockInfo eng={eng} q={snap.quotes[TICKER_INDEX[ticker]]} news={news} open={open} />}
            </section>
          )}

          {tab === 'news' && (
            <section className="ts-sec">
              <NewsList news={news.slice(0, 150)} now={snap.now} self={ticker} />
              {!news.length && <div className="ts-empty">아직 관련 기사가 없어요.</div>}
            </section>
          )}

          {tab === 'community' && (
            <section className="ts-sec community">
              {posts.slice(0, 150).map((p) => (
                <PostCard key={p.id} p={p} now={snap.now} compact news={p.news && news.find((n) => n.id === p.news!.id)} />
              ))}
              {!posts.length && <div className="ts-empty">아직 관련 글이 없어요.</div>}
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
  const q = quoteOf(snap, ticker)!;
  const offer = snap.ipos.find((v) => v.ticker === ticker)?.offer;
  const { daily: year, price: now, open, day, year: w52 } = useRegularRange(eng.request, q, snap.session);
  const daily = year.slice(-11);
  const pos = (v: number, a: number, b: number) => `${b > a ? Math.min(100, Math.max(0, ((v - a) / (b - a)) * 100)) : 50}%`;

  return (
    <>
      <section className="ts-card">
        <h3 className="ts-h3">시세</h3>
        <div className="ts-range">
          <span className="ts-sub">1일 범위</span>
          <div className="ts-rbar">
            <i style={{ left: pos(now, day.lo, day.hi) }} />
          </div>
          <div className="ts-rnum ts-num">
            <span>{price(day.lo)}</span>
            <span>{price(day.hi)}</span>
          </div>
        </div>
        <div className="ts-range">
          <span className="ts-sub">52주 범위</span>
          <div className="ts-rbar">
            <i style={{ left: pos(now, w52.lo, w52.hi) }} />
          </div>
          <div className="ts-rnum ts-num">
            <span>{price(w52.lo)}</span>
            <span>{price(w52.hi)}</span>
          </div>
        </div>
        <dl className="ts-kv">
          <dt>시작가</dt>
          <dd className="ts-num">{price(open)}</dd>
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

/* ── 오른쪽: 관심 종목 · 같은 업종 · 거래대금 순위 (토스 PC 사이드창처럼) ── */
function SideList({ eng, ticker, open }: { eng: EngineView; ticker: string; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [watch] = useWatchlist();
  const [tab, setTab] = useState<'watch' | 'value'>(watch.length ? 'watch' : 'value');
  const etf = etfOf(ticker);
  const sector = etf ? null : COMPANIES[TICKER_INDEX[ticker]].sector;
  const list =
    tab === 'watch'
      ? watch.filter(isQuoted).map((t) => quoteOf(snap, t)!)
      : [...snap.quotes].sort((a, b) => b.value - a.value).slice(0, 12);
  const peers = (etf ? ETFS.filter((e) => e.group === etf.group).map((e) => e.ticker) : snap.quotes.map((o) => o.ticker).filter((t) => COMPANIES[TICKER_INDEX[t]].sector === sector)).filter((t) => t !== ticker).slice(0, 6);
  const Row = ({ t, rank }: { t: string; rank?: number }) => {
    const o = quoteOf(snap, t)!;
    return (
      <button className={`sl-row ${t === ticker ? 'on' : ''}`} onClick={() => open(t)}>
        {rank != null && <span className="sl-rank ts-num">{rank}</span>}
        <span className="sl-name">
          <b>{nameOf(t)}</b>
          <span className="ts-sub">{t}</span>
        </span>
        <span className="sl-px ts-num">
          {price(o.price)}
          {isSoon(t, snap.now) ? <em className="soon">{SOON}</em> : <em className={tone(o.chgPct)}>{pp(o.chgPct)}</em>}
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
          <h3 className="ts-h3">{etf ? '비슷한 ETF' : `같은 업종 · ${SECTORS[sector!]}`}</h3>
          {peers.map((t) => (
            <Row key={t} t={t} />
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
  const list = [...COMPANIES.map((c, i) => ({ c, q: snap.quotes[i] })), ...ETFS.map((c, i) => ({ c, q: snap.etfs[i] }))].filter(({ c }) => !k || c.ticker.toLowerCase().includes(k) || c.name.toLowerCase().includes(k));
  return (
    <div className="ts-pop search">
      <input autoFocus placeholder="종목·ETF 이름이나 티커" value={s} onChange={(e) => setS(e.target.value)} onKeyDown={(e) => (e.key === 'Escape' ? close() : e.key === 'Enter' && list[0] && open(list[0].c.ticker))} />
      <div className="sp-list">
        {list.slice(0, 12).map(({ c, q }) => (
          <button key={c.ticker} onClick={() => open(c.ticker)}>
            <b>{c.name}</b> <span className="ts-sub">{c.ticker}</span>
            {isSoon(c.ticker, snap.now) ? <span className="ts-sub">{SOON}</span> : <span className={`ts-num ${tone(q.chgPct)}`}>{pp(q.chgPct)}</span>}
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
      const q = quoteOf(snap, a.ticker);
      return q && (a.dir === 'up' ? q.price >= a.price : q.price <= a.price);
    });
    if (!hit) return;
    setAlerts(alerts.filter((a) => a !== hit));
    setToast({ go: () => open(hit.ticker), text: `${nameOf(hit.ticker)} ${price(hit.price)} ${hit.dir === 'up' ? '돌파' : '하회'} · 지금 ${price(quoteOf(snap, hit.ticker)!.price)}` });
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
