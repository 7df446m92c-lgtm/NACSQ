// 메인 화면: 퀀트 터미널. 위쪽 지표 줄 → 지수·오늘의 급등락·포커스 종목(캔들+호가) →
// 업종 흐름·시세표 → 관계 그래프·NUX Space·시장 리포트 → 일정·분포·출력 로그 → 상태 줄.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX } from '../../engine/data/companies';
import { EXCHANGE_KO, INDEX_NAME } from '../../engine/data/world';
import type { Quote, TossChart } from '../../engine/engine';
import type { Book } from '../../engine/book';
import type { EngineView } from '../useEngine';
import { ago, big, countdown, hm, int, pp, price, tone } from '../format';
import { Nav } from '../hud/Nav';
import { SavePanel } from '../hud/SavePanel';
import { useOpenNews } from '../hud/NewsDetail';
import { KIND_LABEL } from '../hud/NuxCalendar';
import { eventsBetween } from '../../engine/events';
import { Avatar } from '../hud/Avatar';
import { defaultRange } from '../toss/TossChart';
import { useWatchlist } from '../toss/prefs';
import { MiniChart } from './MiniChart';
import { RelGraph, SECTOR_COLOR } from './RelGraph';
import './term.css';

const VERSION = 'v0.9';

function useTChart(eng: EngineView, target: string, every = 20_000): TossChart | null {
  const [c, setC] = useState<TossChart | null>(null);
  const session = eng.snap!.session;
  useEffect(() => {
    let alive = true;
    const load = () =>
      eng.request({ kind: 'tchart', target, range: defaultRange(session) }).then((r) => {
        if (alive && r.kind === 'tchart') setC(r.chart);
      });
    void load();
    const id = setInterval(load, every);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [eng.request, target, session, every]);
  return c;
}

export function Terminal({ eng, open }: { eng: EngineView; open: (ticker: string) => void }) {
  const snap = eng.snap!;
  const ix = snap.index;
  const left = snap.sessionEnd - snap.now;
  const adv = snap.quotes.filter((q) => q.chgPct > 0).length;
  const dec = snap.quotes.filter((q) => q.chgPct < 0).length;
  const totalValue = snap.quotes.reduce((s, q) => s + q.value, 0);
  const totalCap = snap.quotes.reduce((s, q) => s + q.cap, 0);
  const sorted = useMemo(() => [...snap.quotes].sort((a, b) => b.chgPct - a.chgPct), [snap.quotes]);
  const byValue = useMemo(() => [...snap.quotes].sort((a, b) => b.value - a.value), [snap.quotes]);
  const biggest = useMemo(() => [...snap.quotes].sort((a, b) => Math.abs(b.chgPct) - Math.abs(a.chgPct))[0], [snap.quotes]);
  const [focus, setFocus] = useState<string>(() => byValue[0]?.ticker ?? COMPANIES[0].ticker);
  const indexChart = useTChart(eng, 'INDEX');
  const bigChart = useTChart(eng, biggest.ticker);
  const kst = new Date(snap.now + 9 * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const clockStr = `${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}:${pad(kst.getUTCSeconds())}`;
  const boot = useRef(Date.now());

  return (
    <div className="term">
      <header className="tm-top">
        <a className="tm-brand" href="#/" title={EXCHANGE_KO}>
          <span className="tm-logo">N</span>
          <span>
            <b>NACSQ</b>
            <em>NUCA Market Engine · {VERSION}</em>
          </span>
        </a>
        <Stat k={INDEX_NAME} v={price(ix.level)} big />
        <Stat k="오늘" v={pp(ix.chgPct)} cls={tone(ix.chg)} big />
        <Stat k="상승 / 하락" v={`${adv} / ${dec}`} />
        <Stat k="거래대금" v={big(totalValue)} />
        <Stat k="시가총액" v={big(totalCap)} />
        <Stat k="VIB" v={price(snap.vib.price)} sub={pp(snap.vib.chgPct)} subCls={tone(snap.vib.chgPct)} />
        <Stat k="UNO" v={price(snap.uno.price)} sub={pp(snap.uno.chgPct)} subCls={tone(snap.uno.chgPct)} />
        <div className="tm-right mono">
          <span className={`tm-pill s-${snap.session}`}>
            <i /> {snap.sessionLabel}
            {left > 0 && snap.session !== 'closed' && <em> {countdown(left)}</em>}
          </span>
          <span className="tm-pill">
            <i className={snap.pandora.stage !== '휴면' ? 'hot' : ''} /> 판도라 {snap.pandora.stage}
          </span>
          <span className="tm-clock">{clockStr} KST</span>
        </div>
      </header>

      <div className="tm-strip mono">
        <Nav page="main" />
        <div className="tm-tape">
          <span className="lbl">TOP</span>
          {sorted.slice(0, 3).map((q) => (
            <button key={q.ticker} onClick={() => open(q.ticker)}>
              ▲ {q.ticker} <i className="up">{pp(q.chgPct)}</i>
            </button>
          ))}
          <span className="lbl">BOTTOM</span>
          {sorted
            .slice(-3)
            .reverse()
            .map((q) => (
              <button key={q.ticker} onClick={() => open(q.ticker)}>
                ▼ {q.ticker} <i className="down">{pp(q.chgPct)}</i>
              </button>
            ))}
          <span className="lbl">WIRE</span>
          {eng.news[0] && <span className="tm-wire">{hm(eng.news[0].time)} {eng.news[0].headline}</span>}
        </div>
      </div>

      {/* 1줄: 지수 · 오늘의 급등락 · 포커스 종목 */}
      <div className="tm-row tm-r1">
        <Panel title="INDEX" sub={`${INDEX_NAME} · 전 종목 시가총액 가중`} badge={snap.regimeLabel}>
          <div className="tm-hero">
            <div className={`tm-big mono ${tone(ix.chg)}`}>{price(ix.level)}</div>
            <div className="tm-hero-side mono">
              <span className={tone(ix.chg)}>
                {ix.chg >= 0 ? '+' : ''}
                {price(ix.chg)} ({pp(ix.chgPct)})
              </span>
              <span className="dim">전일 {price(ix.prev)}</span>
            </div>
          </div>
          <MiniChart bars={indexChart?.bars ?? []} live={snap.session !== 'closed' ? ix.level : undefined} base={indexChart?.prevClose ?? ix.prev} height={196} color="var(--blue)" />
          <dl className="tm-kv mono">
            <dt>고가</dt>
            <dd>{price(ix.high)}</dd>
            <dt>저가</dt>
            <dd>{price(ix.low)}</dd>
            <dt>상승</dt>
            <dd className="up">{adv}</dd>
            <dt>하락</dt>
            <dd className="down">{dec}</dd>
            <dt>서킷</dt>
            <dd className={snap.cb.level ? 'warn' : ''}>{snap.cb.level ? `${snap.cb.level}단계` : '정상'}</dd>
            <dt>국면</dt>
            <dd>{snap.regimeLabel}</dd>
          </dl>
        </Panel>

        <Panel title="BIGGEST MOVE" sub="오늘 가장 크게 움직인 종목" badge={biggest.ticker} onBadge={() => open(biggest.ticker)}>
          <div className="tm-hero">
            <div className={`tm-big mono ${tone(biggest.chgPct)}`}>{pp(biggest.chgPct)}</div>
            <div className="tm-hero-side mono">
              <b className="link" onClick={() => open(biggest.ticker)}>
                {COMPANIES[TICKER_INDEX[biggest.ticker]].name}
              </b>
              <span className="dim">
                {price(biggest.prev)} → {price(biggest.price)}
              </span>
            </div>
          </div>
          <MiniChart bars={bigChart?.bars ?? []} live={snap.session !== 'closed' ? biggest.price : undefined} base={bigChart?.prevClose ?? biggest.prev} height={196} kind="line" />
          <dl className="tm-kv mono">
            <dt>종목</dt>
            <dd>{biggest.ticker}</dd>
            <dt>업종</dt>
            <dd>{SECTORS[COMPANIES[TICKER_INDEX[biggest.ticker]].sector]}</dd>
            <dt>거래량</dt>
            <dd>{int(biggest.volume)}</dd>
            <dt>거래대금</dt>
            <dd>{big(biggest.value)}</dd>
            <dt>열기</dt>
            <dd>×{biggest.heat.toFixed(2)}</dd>
            <dt>상태</dt>
            <dd className={biggest.halted ? 'warn' : 'ok'}>{biggest.halted ? '거래 정지' : '거래 중'}</dd>
          </dl>
        </Panel>

        <Focus eng={eng} ticker={focus} setTicker={setFocus} open={open} />
      </div>

      {/* 2줄: 업종 흐름 · 시세표 */}
      <div className="tm-row tm-r2">
        <Panel title="SECTOR FLOW" sub="업종별 거래대금 · 등락 · 대표 종목">
          <SectorFlow quotes={snap.quotes} open={open} />
        </Panel>
        <Panel title="MARKET" sub="거래대금 상위" badge={`${snap.quotes.length} 종목`}>
          <MarketTable list={byValue.slice(0, 9)} open={open} />
        </Panel>
      </div>

      {/* 3줄: 관계 그래프 · NUX Space · 시장 리포트 */}
      <div className="tm-row tm-r3">
        <Panel title="NETWORK" sub="종목·업종·원자재·기사·이용자 관계" badge="실시간">
          <RelGraph quotes={snap.quotes} news={eng.news} posts={eng.posts} open={open} />
        </Panel>
        <div className="tm-stack">
          <Panel title="NUX SPACE" sub="커뮤니티 실시간" badge="#/nux" onBadge={() => (location.hash = '#/nux')}>
            <ul className="tm-feed">
              {eng.posts.slice(0, 7).map((p) => (
                <li key={p.id} className={p.ticker ? 'link' : ''} onClick={() => p.ticker && open(p.ticker)}>
                  <Avatar name={p.author} size={24} />
                  <div>
                    <div className="mono">
                      <b className={p.fixed ? 'fixed' : ''}>@{p.author}</b> <span className={`tm-tag t-${p.tag}`}>{p.tag}</span>
                      {p.ticker && <span className="dim"> {p.ticker}</span>}
                    </div>
                    <p>{p.text}</p>
                  </div>
                  {p.hold !== undefined && <span className={`mono ${tone(p.hold)}`}>{pp(p.hold, 1)}</span>}
                </li>
              ))}
            </ul>
          </Panel>
          <Report eng={eng} adv={adv} dec={dec} />
        </div>
      </div>

      {/* 4줄: 일정 · 분포 · 출력 로그 */}
      <div className="tm-row tm-r4">
        <Panel title="CALENDAR" sub="7일 안의 주요 일정" badge="#/cal" onBadge={() => (location.hash = '#/cal')}>
          <Upcoming now={snap.now} open={open} />
        </Panel>
        <Panel title="DISTRIBUTION" sub="종목별 등락 분포 · 업종 순">
          <Spectrum quotes={snap.quotes} open={open} />
          <Histogram quotes={snap.quotes} />
        </Panel>
        <Panel title="OUTPUT" sub={`wire ${eng.news.length} · posts ${eng.posts.length}`} badge="LIVE">
          <Output eng={eng} />
        </Panel>
      </div>

      <section className="tm-board">
        <h2 className="mono">
          ALL SYMBOLS <span className="dim">누르면 종목 화면으로</span>
        </h2>
        {SECTOR_LIST.map((sc) => {
          const list = snap.quotes.filter((q) => COMPANIES[TICKER_INDEX[q.ticker]].sector === sc);
          if (!list.length) return null;
          return (
            <div key={sc} className="tm-board-sec">
              <h4 className="mono">
                <i style={{ background: SECTOR_COLOR[sc] }} /> {SECTORS[sc]}
              </h4>
              <div className="tm-tiles">
                {list.map((q) => (
                  <Tile key={q.ticker} q={q} onClick={() => open(q.ticker)} />
                ))}
              </div>
            </div>
          );
        })}
        <SavePanel eng={eng} />
      </section>

      <StatusBar eng={eng} boot={boot.current} />
    </div>
  );
}

/* ── 부품 ── */
function Stat({ k, v, big: isBig, cls, sub, subCls }: { k: string; v: string; big?: boolean; cls?: string; sub?: string; subCls?: string }) {
  return (
    <div className={`tm-stat ${isBig ? 'big' : ''}`}>
      <span>{k}</span>
      <b className={`mono ${cls ?? ''}`}>
        {v}
        {sub && <i className={subCls}> {sub}</i>}
      </b>
    </div>
  );
}

export function Panel({ title, sub, badge, onBadge, children }: { title: string; sub?: string; badge?: string; onBadge?: () => void; children: React.ReactNode }) {
  return (
    <section className="tm-panel">
      <h3 className="mono">
        <b>{title}</b>
        {sub && <span>{sub}</span>}
        {badge && (
          <button className={`tm-badge ${onBadge ? 'link' : ''}`} onClick={onBadge} disabled={!onBadge}>
            {badge}
          </button>
        )}
      </h3>
      {children}
    </section>
  );
}

function Focus({ eng, ticker, setTicker, open }: { eng: EngineView; ticker: string; setTicker: (t: string) => void; open: (t: string) => void }) {
  const snap = eng.snap!;
  const q = snap.quotes[TICKER_INDEX[ticker]];
  const chart = useTChart(eng, ticker, 15_000);
  const [book, setBook] = useState<Book | null>(null);
  const [watch] = useWatchlist();
  useEffect(() => {
    let alive = true;
    const load = () =>
      eng.request({ kind: 'book', ticker }).then((r) => {
        if (alive && r.kind === 'book') setBook(r.book);
      });
    void load();
    const id = setInterval(load, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [eng.request, ticker]);
  const asks = book?.asks.slice(0, 8) ?? [];
  const bids = book?.bids.slice(0, 8) ?? [];
  const max = Math.max(1, ...asks.map((a) => a[1]), ...bids.map((b) => b[1]));
  const sumA = asks.reduce((s, a) => s + a[1], 0);
  const sumB = bids.reduce((s, b) => s + b[1], 0);
  const imb = sumA + sumB ? (sumB - sumA) / (sumA + sumB) : 0;
  const choices = [...new Set([...watch, ...[...snap.quotes].sort((a, b) => b.value - a.value).map((x) => x.ticker)])].filter((t) => t in TICKER_INDEX);
  return (
    <section className="tm-panel focus">
      <h3 className="mono">
        <select value={ticker} onChange={(e) => setTicker(e.target.value)} aria-label="포커스 종목">
          {choices.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <b className={tone(q.chgPct)}>
          {price(q.price)} {pp(q.chgPct)}
        </b>
        <span>{chart?.range === 'pre' ? '데이·프리마켓' : '정규장'} 5분</span>
        <button className="tm-badge link" onClick={() => open(ticker)}>
          종목 화면
        </button>
      </h3>
      <div className="tm-focus">
        <MiniChart bars={chart?.bars ?? []} live={snap.session !== 'closed' ? q.price : undefined} base={chart?.prevClose} kind="candle" height={232} volume />
        <div className="tm-ladder mono">
          <div className="tl-head">
            <span>PRICE</span>
            <span>SIZE</span>
          </div>
          {[...asks].reverse().map(([p, v]) => (
            <div key={`a${p}`} className="tl-row ask">
              <span>{price(p)}</span>
              <span>
                <i style={{ width: `${(v / max) * 100}%` }} />
                {int(v)}
              </span>
            </div>
          ))}
          <div className="tl-mid">
            <span className={tone(q.chgPct)}>{price(q.price)}</span>
            <span className="dim">spread {price(q.ask - q.bid)}</span>
          </div>
          {bids.map(([p, v]) => (
            <div key={`b${p}`} className="tl-row bid">
              <span>{price(p)}</span>
              <span>
                <i style={{ width: `${(v / max) * 100}%` }} />
                {int(v)}
              </span>
            </div>
          ))}
          <div className="tl-imb">
            imbalance <b className={tone(imb)}>{imb >= 0 ? '+' : ''}
              {imb.toFixed(2)}</b>
          </div>
        </div>
      </div>
    </section>
  );
}

function SectorFlow({ quotes, open }: { quotes: Quote[]; open: (t: string) => void }) {
  const rows = SECTOR_LIST.map((s) => {
    const list = quotes.filter((q) => COMPANIES[TICKER_INDEX[q.ticker]].sector === s).sort((a, b) => b.value - a.value);
    const cap = list.reduce((x, q) => x + q.cap, 0);
    const chg = cap ? list.reduce((x, q) => x + q.chgPct * q.cap, 0) / cap : 0;
    const value = list.reduce((x, q) => x + q.value, 0);
    return { s, list, chg, value };
  }).filter((r) => r.list.length);
  const maxV = Math.max(1, ...rows.map((r) => r.value));
  return (
    <table className="tm-table mono">
      <thead>
        <tr>
          <th>SECTOR</th>
          <th>N</th>
          <th>CHG</th>
          <th className="wide">VALUE FLOW</th>
          <th>VALUE</th>
          <th>LEADER</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.s}>
            <td>
              <i className="dot" style={{ background: SECTOR_COLOR[r.s] }} /> {SECTORS[r.s]}
            </td>
            <td className="dim">{r.list.length}</td>
            <td className={tone(r.chg)}>{pp(r.chg)}</td>
            <td className="wide">
              <div className="tm-flow" style={{ width: `${(r.value / maxV) * 100}%` }}>
                {r.list.map((q) => (
                  <i key={q.ticker} title={`${q.ticker} ${big(q.value)}`} onClick={() => open(q.ticker)} className={q.chgPct >= 0 ? 'up' : 'down'} style={{ flex: Math.max(q.value, 1) }}>
                    {q.value / r.value > 0.2 ? q.ticker : ''}
                  </i>
                ))}
              </div>
            </td>
            <td>{big(r.value)}</td>
            <td>
              <button className="link" onClick={() => open(r.list[0].ticker)}>
                {r.list[0].ticker}
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MarketTable({ list, open }: { list: Quote[]; open: (t: string) => void }) {
  return (
    <table className="tm-table mono">
      <thead>
        <tr>
          <th>#</th>
          <th>SYMBOL</th>
          <th>PRICE</th>
          <th>CHG</th>
          <th>VOLUME</th>
          <th>VALUE</th>
          <th>STATUS</th>
        </tr>
      </thead>
      <tbody>
        {list.map((q, k) => (
          <tr key={q.ticker} className="link" onClick={() => open(q.ticker)}>
            <td className="dim">{k + 1}</td>
            <td>
              <b>{q.ticker}</b>
            </td>
            <td>{price(q.price)}</td>
            <td className={tone(q.chgPct)}>{pp(q.chgPct)}</td>
            <td>{big(q.volume)}</td>
            <td>{big(q.value)}</td>
            <td>
              <span className={`tm-st ${q.halted ? 'halt' : q.heat > 1.6 ? 'hot' : 'ok'}`}>{q.halted ? 'HALT' : q.heat > 1.6 ? 'HOT' : 'LIVE'}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Report({ eng, adv, dec }: { eng: EngineView; adv: number; dec: number }) {
  const snap = eng.snap!;
  const n = snap.quotes.length;
  const breadth = n ? adv / n : 0.5;
  const rumors = eng.news.slice(0, 60).filter((x) => x.certainty === '루머').length;
  const posts = eng.posts.slice(0, 80);
  const bull = posts.filter((p) => (p.hold ?? 0) > 0 || /가즈아|간다|떡상|매수|ㄱㄱ|불장/.test(p.text)).length;
  const bear = posts.filter((p) => (p.hold ?? 0) < 0 || /손절|떡락|망|하락|숏/.test(p.text)).length;
  const sent = bull + bear ? bull / (bull + bear) : 0.5;
  return (
    <Panel title="ATLAS REPORT" sub="시장 요약" badge={snap.session === 'closed' ? 'CLOSED' : 'LIVE'}>
      <div className="tm-report">
        <div>
          <span className="dim mono">상승 비율</span>
          <b className={`mono ${tone(breadth - 0.5)}`}>{breadth.toFixed(3)}</b>
        </div>
        <div className="tm-gauge">
          <i style={{ left: `${breadth * 100}%` }} />
        </div>
        <dl className="tm-kv mono">
          <dt>상승/하락</dt>
          <dd>
            {adv}/{dec}
          </dd>
          <dt>투자 심리</dt>
          <dd className={tone(sent - 0.5)}>{sent >= 0.55 ? '낙관' : sent <= 0.45 ? '비관' : '중립'} {(sent * 100).toFixed(0)}%</dd>
          <dt>국면</dt>
          <dd>{snap.regimeLabel}</dd>
          <dt>루머 비중</dt>
          <dd>{rumors}/60</dd>
          <dt>판도라</dt>
          <dd className={snap.pandora.stage !== '휴면' ? 'warn' : ''}>{snap.pandora.stage}</dd>
          <dt>서킷</dt>
          <dd>{snap.cb.level ? `${snap.cb.level}단계` : '정상'}</dd>
        </dl>
      </div>
    </Panel>
  );
}

function Upcoming({ now, open }: { now: number; open: (t: string) => void }) {
  const list = useMemo(() => eventsBetween(now, now + 7 * 86400_000).filter((e) => e.importance >= 2).slice(0, 8), [Math.floor(now / 60_000)]);
  const day = (t: number) => {
    const d = Math.floor((t + 9 * 3600_000) / 86400_000) - Math.floor((now + 9 * 3600_000) / 86400_000);
    if (d === 0) return '오늘';
    if (d === 1) return '내일';
    const k = new Date(t + 9 * 3600_000);
    return `${k.getUTCMonth() + 1}/${k.getUTCDate()}`;
  };
  return (
    <ul className="tm-cal">
      {list.map((e) => (
        <li key={e.id} className={e.tickers.length === 1 ? 'link' : ''} onClick={() => e.tickers.length === 1 && open(e.tickers[0])}>
          <span className="mono dim">
            {day(e.time)} {hm(e.time)}
          </span>
          <span className={`ev-kind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
          <span>{e.title}</span>
        </li>
      ))}
      {!list.length && <li className="dim">일주일 안에 큰 일정이 없어요</li>}
    </ul>
  );
}

function Spectrum({ quotes, open }: { quotes: Quote[]; open: (t: string) => void }) {
  const order = useMemo(() => [...quotes.keys()].sort((a, b) => SECTOR_LIST.indexOf(COMPANIES[a].sector) - SECTOR_LIST.indexOf(COMPANIES[b].sector)), [quotes.length]);
  const max = Math.max(2, ...quotes.map((q) => Math.abs(q.chgPct)));
  return (
    <div className="tm-spec">
      {order.map((i) => {
        const q = quotes[i];
        const h = (Math.abs(q.chgPct) / max) * 50;
        return (
          <button key={q.ticker} title={`${q.ticker} ${pp(q.chgPct)}`} onClick={() => open(q.ticker)}>
            <i className={q.chgPct >= 0 ? 'up' : 'down'} style={{ height: `${Math.max(1.5, h)}%`, [q.chgPct >= 0 ? 'bottom' : 'top']: '50%' }} />
          </button>
        );
      })}
    </div>
  );
}

function Histogram({ quotes }: { quotes: Quote[] }) {
  const bins = [-Infinity, -3, -2, -1, 0, 1, 2, 3, Infinity];
  const counts = bins.slice(0, -1).map((lo, k) => quotes.filter((q) => q.chgPct >= lo && q.chgPct < bins[k + 1]).length);
  const max = Math.max(1, ...counts);
  const labels = ['<-3', '-3', '-2', '-1', '0', '+1', '+2', '>3'];
  return (
    <div className="tm-hist mono">
      {counts.map((c, k) => (
        <div key={k}>
          <i className={k < 4 ? 'down' : 'up'} style={{ height: `${(c / max) * 100}%` }} />
          <b>{c}</b>
          <span>{labels[k]}</span>
        </div>
      ))}
    </div>
  );
}

function Output({ eng }: { eng: EngineView }) {
  const openNews = useOpenNews();
  const lines = eng.news.slice(0, 16);
  const lvl = (n: (typeof lines)[number]) => (n.category === 'market' ? ['MKT', 'lv-mkt'] : n.certainty === '루머' ? ['RUMOR', 'lv-rumor'] : n.importance >= 3 ? ['ALERT', 'lv-alert'] : n.category === 'system' ? ['SYS', 'lv-sys'] : ['NEWS', 'lv-news']);
  return (
    <div className="tm-out mono">
      {lines.map((n) => {
        const [k, c] = lvl(n);
        const imp = Object.entries(n.impact).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
        return (
          <div key={n.id} className="link" onClick={() => openNews(n)}>
            <span className="dim">{hm(n.time)}</span>
            <span className={`lv ${c}`}>{k}</span>
            <span className="src">{n.source}</span>
            <span className="txt">{n.headline}</span>
            {imp && (
              <span className={tone(imp[1])}>
                {imp[0]} {pp(imp[1], 1)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Tile({ q, onClick }: { q: Quote; onClick: () => void }) {
  const c = COMPANIES[TICKER_INDEX[q.ticker]];
  const heat = Math.min(1, Math.abs(q.chgPct) / 5);
  const col = q.chgPct > 0 ? `rgba(255,93,108,${0.05 + heat * 0.3})` : q.chgPct < 0 ? `rgba(76,141,255,${0.05 + heat * 0.3})` : 'rgba(160,140,200,0.06)';
  return (
    <button className="tm-tile" onClick={onClick} style={{ background: col }}>
      <div className="mono">
        <b>{q.ticker}</b>
        {q.halted && <em className="warn"> HALT</em>}
      </div>
      <div className="tm-tile-name">{c.name}</div>
      <div className="mono">
        {price(q.price)} <span className={tone(q.chgPct)}>{pp(q.chgPct)}</span>
      </div>
    </button>
  );
}

export function StatusBar({ eng, boot }: { eng: EngineView; boot: number }) {
  const snap = eng.snap!;
  const [fps, setFps] = useState(60);
  useEffect(() => {
    let n = 0;
    let t0 = performance.now();
    let id = 0;
    const loop = (t: number) => {
      n++;
      if (t - t0 > 1000) {
        setFps(Math.round((n * 1000) / (t - t0)));
        n = 0;
        t0 = t;
      }
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  return (
    <footer className="tm-status mono">
      <span className="ok">
        <i /> Connected
      </span>
      <span>공용 세계 · seed {eng.seed ?? '—'}</span>
      <span>저장 {eng.memory ? '안 함 (임시 시장)' : eng.savedAt ? ago(eng.savedAt, Date.now()) : '…'}</span>
      <span>
        기사 {int(eng.stored?.news ?? eng.news.length)} · 글 {int(eng.stored?.posts ?? eng.posts.length)}
      </span>
      <span>{snap.quotes.length} symbols</span>
      <span className="grow" />
      <span>uptime {countdown(Date.now() - boot) || '0:00'}</span>
      {mem && <span>MEM {(mem / 1048576).toFixed(0)} MB</span>}
      <span>{fps} fps</span>
      <span>NACSQ {VERSION} · RE{new Date(snap.now).getUTCFullYear() - 2000}</span>
    </footer>
  );
}
