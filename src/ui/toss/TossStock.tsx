// 개별 종목 화면 (토스증권 종목 상세를 거의 그대로): 머리(이름·티커·가격·등락) → 탭(차트·호가·종목정보·뉴스·커뮤니티).
// 차트 탭: 프리마켓/정규장 분리 차트, 기간 탭, 캔들/선, 전일 종가 점선, 시세 범위, 실시간·일별 시세.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import type { ChartBar, TossRange } from '../../engine/engine';
import type { Book } from '../../engine/book';
import type { NewsItem, Post } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { ago, big, countdown, int, pp, price, signed, tone } from '../format';
import { ChartPanel } from '../components/ChartPanel';
import { Nav } from '../hud/Nav';
import { PostCard } from '../hud/PostCard';
import { StockInfo } from '../hud/StockInfo';
import { CAT, useOpenNews } from '../hud/NewsDetail';
import { TossChart, defaultRange, type ChartKind } from './TossChart';
import { useAlerts, useStored, useTheme, useWatchlist } from './prefs';
import './toss.css';

type Tab = 'chart' | 'book' | 'info' | 'news' | 'community';
const TABS: { k: Tab; label: string }[] = [
  { k: 'chart', label: '차트' },
  { k: 'book', label: '호가' },
  { k: 'info', label: '종목정보' },
  { k: 'news', label: '뉴스' },
  { k: 'community', label: '커뮤니티' },
];

export function TossStock({ eng, ticker, back, open }: { eng: EngineView; ticker: string; back: () => void; open: (t: string) => void }) {
  const snap = eng.snap!;
  const i = TICKER_INDEX[ticker];
  const c = COMPANIES[i];
  const q = snap.quotes[i];
  const [theme, setTheme] = useTheme();
  const [tab, setTab] = useState<Tab>('chart');
  const [range, setRange] = useState<TossRange>(() => defaultRange(snap.session));
  const [kind, setKind] = useStored<ChartKind>('nacsq.chartKind', 'candle');
  const [detailed, setDetailed] = useStored<boolean>('nacsq.detailedChart', false);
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
  const shown = hover ? hover.bar.close : q.price;
  const base = hover ? (hover.base ?? q.prev) : q.prev;
  const diff = shown - base;
  const diffPct = base ? (diff / base) * 100 : 0;
  const vsLabel = hover ? hover.label : snap.session === 'day' || snap.session === 'pre' ? '지난 정규장보다' : snap.session === 'regular' ? '어제보다' : '지난 정규장보다';
  const left = snap.sessionEnd - snap.now;

  return (
    <div className={`toss ${theme}`}>
      <div className="ts-site">
        <a className="ts-logo" href="#/">
          <span>N</span> NACSQ
        </a>
        <Nav page="stock" />
      </div>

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
              <span className="ts-num">{price(q.price)}</span>
              <span className={`ts-num ${tone(q.chg)}`}>{pp(q.chgPct, 1)}</span>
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
                setTheme(theme === 'light' ? 'dark' : 'light');
                setMenu(null);
              }}
            >
              {theme === 'light' ? '어두운 화면으로' : '밝은 화면으로'}
            </button>
            <button
              onClick={() => {
                setDetailed(!detailed);
                setTab('chart');
                setMenu(null);
              }}
            >
              {detailed ? '간단한 차트로' : '자세한 차트로'}
            </button>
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
                {signed(diff)} ({Math.abs(diffPct).toFixed(1)}%)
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
              <label className="ts-detail">
                <input type="checkbox" checked={detailed} onChange={(e) => setDetailed(e.target.checked)} />
                <i aria-hidden />
                자세한 차트
              </label>
              {detailed ? (
                <div className="ts-detailed">
                  <ChartPanel target={{ key: q.ticker, label: `${q.ticker} ${c.name}`, live: q.price }} request={eng.request} now={snap.now} />
                </div>
              ) : (
                <TossChart ticker={ticker} request={eng.request} live={q.price} now={snap.now} session={snap.session} range={range} setRange={setRange} kind={kind} setKind={setKind} onHover={setHover} />
              )}
              <Quotes eng={eng} ticker={ticker} />
              <PreviewNews news={news} now={snap.now} more={() => setTab('news')} self={ticker} />
              <section className="ts-card">
                <h3 className="ts-h3">
                  커뮤니티 <button onClick={() => setTab('community')}>더 보기</button>
                </h3>
                {posts.slice(0, 3).map((p) => (
                  <PostCard key={p.id} p={p} now={snap.now} compact />
                ))}
                {!posts.length && <div className="ts-empty">아직 이 종목 글이 없어요.</div>}
              </section>
            </section>
          )}

          {tab === 'book' && <OrderBook eng={eng} ticker={ticker} />}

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
                <PostCard key={p.id} p={p} now={snap.now} compact />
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

/* ── 시세: 1일·52주 범위, 주요 값, 실시간·일별 시세 ── */
function Quotes({ eng, ticker }: { eng: EngineView; ticker: string }) {
  const snap = eng.snap!;
  const q = snap.quotes[TICKER_INDEX[ticker]];
  const [mode, setMode] = useState<'live' | 'daily'>('live');
  const [daily, setDaily] = useState<ChartBar[]>([]);
  const [w52, setW52] = useState<{ hi: number; lo: number } | null>(null);
  const [ticks, setTicks] = useState<{ t: number; p: number; v: number }[]>([]);
  const lastVol = useRef<{ ticker: string; v: number; p: number } | null>(null);

  useEffect(() => {
    let alive = true;
    setTicks([]);
    lastVol.current = null;
    eng.request({ kind: 'tchart', target: ticker, range: '1y' }).then((r) => {
      if (!alive || r.kind !== 'tchart') return;
      const b = r.chart.bars;
      setDaily(b.slice(-31));
      if (b.length) setW52({ hi: Math.max(...b.map((x) => x.high)), lo: Math.min(...b.map((x) => x.low)) });
    });
    // 실시간 시세는 들어온 뒤부터 쌓되, 처음엔 최근 5분봉으로 채운다
    eng.request({ kind: 'tchart', target: ticker, range: defaultRange(snap.session) }).then((r) => {
      if (!alive || r.kind !== 'tchart') return;
      setTicks((cur) => (cur.length ? cur : r.chart.bars.slice(-20).reverse().map((b) => ({ t: b.time * 1000, p: b.close, v: b.volume }))));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticker, eng.request]);

  useEffect(() => {
    const prev = lastVol.current;
    lastVol.current = { ticker, v: q.volume, p: q.price };
    if (!prev || prev.ticker !== ticker) return;
    const dv = q.volume - prev.v;
    if (dv <= 0 && q.price === prev.p) return;
    setTicks((cur) => [{ t: snap.now, p: q.price, v: Math.max(0, dv) }, ...cur].slice(0, 40));
  }, [snap.now, ticker, q.volume, q.price]);

  const hi = w52 ? Math.max(w52.hi, q.high) : q.high;
  const lo = w52 ? Math.min(w52.lo, q.low) : q.low;
  const pos = (v: number, a: number, b: number) => `${b > a ? Math.min(100, Math.max(0, ((v - a) / (b - a)) * 100)) : 50}%`;
  const hhmmss = (t: number) => {
    const d = new Date(t + 9 * 3600_000);
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')}`;
  };
  const strength = useMemo(() => {
    // 체결강도: 오른 체결량 ÷ 내린 체결량 (최근 40건)
    let up = 0;
    let down = 0;
    for (let k = 0; k + 1 < ticks.length; k++) {
      if (ticks[k].p > ticks[k + 1].p) up += ticks[k].v;
      else if (ticks[k].p < ticks[k + 1].p) down += ticks[k].v;
    }
    return down > 0 ? (up / down) * 100 : up > 0 ? 200 : 100;
  }, [ticks]);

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
          <dt>매수 호가</dt>
          <dd className="ts-num up">{price(q.bid)}</dd>
          <dt>매도 호가</dt>
          <dd className="ts-num down">{price(q.ask)}</dd>
        </dl>
      </section>

      <section className="ts-card">
        <div className="ts-seg">
          <button className={mode === 'live' ? 'on' : ''} onClick={() => setMode('live')}>
            실시간 시세
          </button>
          <button className={mode === 'daily' ? 'on' : ''} onClick={() => setMode('daily')}>
            일별 시세
          </button>
          {mode === 'live' && (
            <span className="ts-strength ts-sub">
              체결강도 <b className={`ts-num ${tone(strength - 100)}`}>{strength.toFixed(1)}%</b>
            </span>
          )}
        </div>
        <table className="ts-table">
          <thead>
            {mode === 'live' ? (
              <tr>
                <th>체결가</th>
                <th>등락률</th>
                <th>체결량(주)</th>
                <th>시간</th>
              </tr>
            ) : (
              <tr>
                <th>일자</th>
                <th>종가</th>
                <th>등락률</th>
                <th>거래량(주)</th>
              </tr>
            )}
          </thead>
          <tbody>
            {mode === 'live'
              ? ticks.slice(0, 20).map((x, k) => {
                  const ch = q.prev ? (x.p / q.prev - 1) * 100 : 0;
                  const up = k + 1 < ticks.length ? x.p >= ticks[k + 1].p : true;
                  return (
                    <tr key={`${x.t}-${k}`}>
                      <td className="ts-num">{price(x.p)}</td>
                      <td className={`ts-num ${tone(ch)}`}>{pp(ch)}</td>
                      <td className={`ts-num ${up ? 'up' : 'down'}`}>{int(x.v)}</td>
                      <td className="ts-num ts-sub">{hhmmss(x.t)}</td>
                    </tr>
                  );
                })
              : [...daily]
                  .map((b, k, arr) => ({ b, prev: arr[k - 1]?.close }))
                  .slice(1)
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
        {mode === 'live' && !ticks.length && <div className="ts-empty">체결을 기다리는 중</div>}
      </section>
    </>
  );
}

/* ── 호가 ── */
function OrderBook({ eng, ticker }: { eng: EngineView; ticker: string }) {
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
              <b>{n.headline}</b>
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
  const [toast, setToast] = useState<{ ticker: string; text: string } | null>(null);
  const snap = eng.snap;
  useEffect(() => {
    if (!snap || !alerts.length) return;
    const hit = alerts.find((a) => {
      const q = snap.quotes[TICKER_INDEX[a.ticker]];
      return q && (a.dir === 'up' ? q.price >= a.price : q.price <= a.price);
    });
    if (!hit) return;
    setAlerts(alerts.filter((a) => a !== hit));
    const c = COMPANIES[TICKER_INDEX[hit.ticker]];
    setToast({ ticker: hit.ticker, text: `${c.name} ${price(hit.price)} ${hit.dir === 'up' ? '돌파' : '하회'} · 지금 ${price(snap.quotes[TICKER_INDEX[hit.ticker]].price)}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap?.now]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(id);
  }, [toast]);
  if (!toast) return null;
  return (
    <button className="ts-toast" onClick={() => (open(toast.ticker), setToast(null))}>
      🔔 {toast.text}
    </button>
  );
}
