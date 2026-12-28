// 시장 탭(#/, 첫 화면). 토스증권 "시장" 화면 구성:
// 장 상태 → 지수·선물 카드 → 시장 요약 → 증시 동향 → 실시간 시장 차트 → 투자자별 매매 순위 → 주요 뉴스 · 다가오는 일정.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX } from '../../engine/data/companies';
import { holidayNow } from '../../engine/calendar';
import type { Quote } from '../../engine/engine';
import { eventsBetween, isKnown } from '../../engine/events';
import { INVESTORS, type Investor, type InvestorBoard } from '../../engine/investors';
import { rankIssues } from '../../engine/issues';
import type { NewsItem } from '../../engine/types';
import { CompanyLogo } from '../components/CompanyLogo';
import { big, hm, int, pp, price, tone } from '../format';
import { useOpenNews } from '../hud/NewsDetail';
import { KIND_LABEL } from '../hud/NuxCalendar';
import { useKept } from '../kept';
import { useWatchlist } from '../toss/prefs';
import type { EngineView } from '../useEngine';
import { LineChart } from './LineChart';
import { MarketMap } from './MarketMap';
import { boardQuotes, moveOf, moveText, useBoardChart, valueText, type BoardQuote } from './board';
import './market.css';

type Open = (ticker: string) => void;

export function Market({ eng, open }: { eng: EngineView; open: Open }) {
  const snap = eng.snap!;
  const holiday = snap.session === 'closed' ? holidayNow(snap.now) : null;
  const futOpen = snap.fut?.list.some((f) => f.key !== 'NQ' && f.open);
  return (
    <main className="mk">
      <section className="mk-top">
        <div className="mk-status">
          <span className={snap.session === 'closed' ? '' : 'live'}>{holiday ? `주식 휴장 · ${holiday}` : snap.session === 'closed' ? '주식 장 닫힘' : `주식 ${snap.sessionLabel}`}</span>
          <span className={futOpen ? 'live' : ''}>{futOpen ? '선물·원자재 거래 중' : '선물·원자재 쉬는 시간'}</span>
        </div>
        <div className="mk-cards">
          {boardQuotes(snap).map((q) => (
            <IndexCard key={q.key} eng={eng} q={q} />
          ))}
        </div>
        <Summary eng={eng} open={open} />
      </section>
      <MarketMap quotes={snap.quotes} open={open} />
      <div className="mk-two">
        <LiveChart quotes={snap.quotes} open={open} />
        <Investors eng={eng} open={open} />
      </div>
      <div className="mk-two">
        <TopNews eng={eng} />
        <Upcoming now={snap.now} open={open} />
      </div>
    </main>
  );
}

function IndexCard({ eng, q }: { eng: EngineView; q: BoardQuote }) {
  const c = useBoardChart(eng, q.key, '1d', 30_000);
  const v = moveOf(q);
  return (
    <a className="mk-card" href={`#/ix/${q.key}`}>
      <b className="mk-card-name">{q.name}</b>
      <span className="mk-card-sub">{q.open ? '실시간' : '마감'}</span>
      <LineChart chart={c} live={q.price} up={v >= 0} height={62} />
      <b className={`mk-card-px tnum ${tone(v)}`}>{valueText(q)}</b>
      <em className={`tnum ${tone(v)}`}>{moveText(q, v)}</em>
    </a>
  );
}

/* ── 시장 요약: 한 시간마다 바뀌는 한 줄. 누르면 요약 문장과 많이 다뤄지는 이슈가 펼쳐진다 ── */
function Summary({ eng, open }: { eng: EngineView; open: Open }) {
  const snap = eng.snap!;
  const openNews = useOpenNews();
  const [on, setOn] = useKept('mk.summary', false);
  const hour = Math.floor(snap.now / 3600_000) * 3600_000;
  const issues = useMemo(() => rankIssues(eng.news, hour, 7), [eng.news, hour]);
  const ix = snap.index;
  const move = `${ix.name} ${price(ix.level)}, 전일보다 ${pp(ix.chgPct, 1)}`;
  const lines = () => {
    const up = snap.quotes.filter((q) => q.chgPct > 0).length;
    const down = snap.quotes.filter((q) => q.chgPct < 0).length;
    const sec = SECTOR_LIST.map((s) => {
      const qs = snap.quotes.filter((q) => COMPANIES[TICKER_INDEX[q.ticker]].sector === s);
      const cap = qs.reduce((a, q) => a + q.cap, 0);
      return { s, n: qs.length, chg: cap ? qs.reduce((a, q) => a + q.chgPct * q.cap, 0) / cap : 0 };
    })
      .filter((x) => x.n)
      .sort((a, b) => b.chg - a.chg);
    const by = [...snap.quotes].sort((a, b) => b.chgPct - a.chgPct);
    const name = (q: Quote) => `${COMPANIES[TICKER_INDEX[q.ticker]].name} ${pp(q.chgPct, 1)}`;
    return [
      `${move}. 오른 종목 ${up}개, 내린 종목 ${down}개.`,
      `가장 강한 업종은 ${SECTORS[sec[0].s]} ${pp(sec[0].chg, 1)}, 가장 약한 업종은 ${SECTORS[sec[sec.length - 1].s]} ${pp(sec[sec.length - 1].chg, 1)}.`,
      `가장 많이 움직인 종목은 ${name(by[0])}, ${name(by[by.length - 1])}.`,
    ];
  };
  return (
    <div className={`mk-sum ${on ? 'on' : ''}`}>
      <button className="mk-sum-bar" onClick={() => setOn(!on)} aria-expanded={on}>
        <span className="mk-sum-tag">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <defs>
              <linearGradient id="mk-spark" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#7c6cff" />
                <stop offset="1" stopColor="#3ba7ff" />
              </linearGradient>
            </defs>
            <path d="M12 1.5c.6 4.8 2.7 7.4 9.5 10.5-6.8 3.1-8.9 5.7-9.5 10.5-.6-4.8-2.7-7.4-9.5-10.5C9.3 8.9 11.4 6.3 12 1.5Z" fill="url(#mk-spark)" />
          </svg>
          <b>시장 요약</b> <i className="tnum">{hm(hour)} 기준</i>
        </span>
        <span className="mk-sum-line">
          <b>{issues[0]?.headline ?? move}</b>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
            <path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
      {on && (
        <div className="mk-sum-body">
          {lines().map((t, i) => (
            <p key={i}>{t}</p>
          ))}
          {issues.length > 0 && (
            <>
              <h3>지금 많이 다뤄지는 이슈</h3>
              <ol>
                {issues.map((n, i) => (
                  <li key={n.id}>
                    <button className="mk-issue" onClick={() => openNews(n)}>
                      <b className="tnum">{i + 1}</b>
                      <span>{n.headline}</span>
                    </button>
                    {n.tickers.some((t) => snap.quotes[TICKER_INDEX[t]]) && (
                      <span className="mk-issue-tk">
                        {n.tickers.slice(0, 3).map((t) => {
                          const q = snap.quotes[TICKER_INDEX[t]];
                          return (
                            q && (
                              <button key={t} onClick={() => open(t)}>
                                {COMPANIES[TICKER_INDEX[t]].name} <em className={`tnum ${tone(q.chgPct)}`}>{pp(q.chgPct, 1)}</em>
                              </button>
                            )
                          );
                        })}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
          <a href="#/brief">매일 나오는 장 마감 리포트 보기 ›</a>
        </div>
      )}
    </div>
  );
}

/* ── 종목 한 줄: 순위 · 로고 · 이름 · 가격과 등락. 오른쪽 칸은 목록마다 다르다 ── */
function Row({ no, q, open, children }: { no: number; q: Quote; open: Open; children: ReactNode }) {
  const last = useRef(q.price);
  const flash = last.current === q.price ? '' : q.price > last.current ? 'flash-up' : 'flash-down';
  useEffect(() => {
    last.current = q.price;
  }, [q.price]);
  return (
    <li className="mk-row">
      <button className="mk-row-main" onClick={() => open(q.ticker)}>
        <span className="mk-no tnum">{no}</span>
        <CompanyLogo ticker={q.ticker} size={42} />
        <span className="mk-row-txt">
          <b>
            {COMPANIES[TICKER_INDEX[q.ticker]].name}
            {q.halted && <i className="mk-halt">정지</i>}
          </b>
          <span className="tnum">
            <span className={flash}>{price(q.price)} NUD</span> <em className={tone(q.chgPct)}>{pp(q.chgPct, 1)}</em>
          </span>
        </span>
      </button>
      {children}
    </li>
  );
}

const CHARTS: { k: string; label: string; of: (q: Quote) => number; sub?: (q: Quote) => string }[] = [
  { k: 'value', label: '거래대금', of: (q) => q.value, sub: (q) => big(q.value) },
  { k: 'volume', label: '거래량', of: (q) => q.volume, sub: (q) => `${int(q.volume)}주` },
  { k: 'gain', label: '급상승', of: (q) => q.chgPct },
  { k: 'loss', label: '급하락', of: (q) => -q.chgPct },
];

function LiveChart({ quotes, open }: { quotes: Quote[]; open: Open }) {
  const [key, setKey] = useKept('mk.rank', 'value');
  const [watch, setWatch] = useWatchlist();
  const cur = CHARTS.find((c) => c.k === key)!;
  const rows = [...quotes].sort((a, b) => cur.of(b) - cur.of(a)).slice(0, 5);
  return (
    <section className="mk-sec">
      <header className="mk-head">
        <h2>실시간 시장 차트</h2>
      </header>
      <p className="mk-note">시장 전체 거래 기준이에요.</p>
      <div className="mk-pills" role="group" aria-label="순위 기준">
        {CHARTS.map((c) => (
          <button key={c.k} className={key === c.k ? 'on' : ''} aria-pressed={key === c.k} onClick={() => setKey(c.k)}>
            {c.label}
          </button>
        ))}
      </div>
      <ol className="mk-rows">
        {rows.map((q, i) => {
          const on = watch.includes(q.ticker);
          return (
            <Row key={q.ticker} no={i + 1} q={q} open={open}>
              {cur.sub && <span className="mk-amt tnum">{cur.sub(q)}</span>}
              <button
                className={`mk-heart ${on ? 'on' : ''}`}
                aria-pressed={on}
                aria-label={`${COMPANIES[TICKER_INDEX[q.ticker]].name} 관심 종목`}
                onClick={() => setWatch(on ? watch.filter((t) => t !== q.ticker) : [...watch, q.ticker])}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden>
                  <path d="M12 21S2.5 15.2 2.5 8.7A5.2 5.2 0 0 1 12 5.8a5.2 5.2 0 0 1 9.5 2.9C21.5 15.2 12 21 12 21Z" fill="currentColor" />
                </svg>
              </button>
            </Row>
          );
        })}
      </ol>
      <a className="mk-more" href="#/rank">
        더 보기
      </a>
    </section>
  );
}

/* ── 투자자별 매매 순위 (10분마다 다시 더한다) ── */
function Investors({ eng, open }: { eng: EngineView; open: Open }) {
  const snap = eng.snap!;
  const [who, setWho] = useKept<Investor>('mk.who', 'foreign');
  const [side, setSide] = useKept<'buy' | 'sell'>('mk.side', 'buy');
  const [all, setAll] = useKept('mk.whoAll', false);
  const [board, setBoard] = useState<InvestorBoard | null | undefined>(undefined);
  const mark = Math.floor(snap.now / 600_000);
  const n = snap.quotes.length;
  useEffect(() => {
    let alive = true;
    void eng.request({ kind: 'investors' }).then((r) => alive && r.kind === 'investors' && setBoard(r.board));
    return () => {
      alive = false;
    };
  }, [eng.request, mark, n]);
  const sign = side === 'buy' ? 1 : -1;
  const list = (board?.rows ?? [])
    .filter((r) => r[who] * sign > 0 && snap.quotes[TICKER_INDEX[r.ticker]])
    .sort((a, b) => (b[who] - a[who]) * sign);
  return (
    <section className="mk-sec">
      <header className="mk-head">
        <h2>투자자별 매매 순위</h2>
        <div className="mk-seg" role="group" aria-label="순매수와 순매도">
          <button className={side === 'buy' ? 'on' : ''} aria-pressed={side === 'buy'} onClick={() => setSide('buy')}>
            순매수
          </button>
          <button className={side === 'sell' ? 'on' : ''} aria-pressed={side === 'sell'} onClick={() => setSide('sell')}>
            순매도
          </button>
        </div>
      </header>
      <p className="mk-note">{side === 'buy' ? '판 것보다 더 많이 산 금액이에요.' : '산 것보다 더 많이 판 금액이에요.'}</p>
      <div className="mk-pills" role="group" aria-label="투자자">
        {INVESTORS.map((x) => (
          <button key={x.k} className={who === x.k ? 'on' : ''} aria-pressed={who === x.k} onClick={() => setWho(x.k)}>
            {x.label}
          </button>
        ))}
        {board && <span className="mk-asof tnum">{asOfText(board.asOf, snap.now)} 기준</span>}
      </div>
      <ol className="mk-rows">
        {list.slice(0, all ? 15 : 5).map((r, i) => (
          <Row key={r.ticker} no={i + 1} q={snap.quotes[TICKER_INDEX[r.ticker]]} open={open}>
            <span className="mk-amt tnum">{big(Math.abs(r[who]))} NUD</span>
          </Row>
        ))}
        {board !== undefined && !list.length && <li className="mk-none">아직 집계한 거래가 없어요</li>}
      </ol>
      {list.length > 5 && (
        <button className={`mk-more ${all ? 'up' : ''}`} onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? '접기' : '더 보기'}
        </button>
      )}
    </section>
  );
}

const kstDay = (t: number) => Math.floor((t + 9 * 3600_000) / 86400_000);
const md = (t: number) => {
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};
/** 오늘이면 시각만, 지난 날이면 날짜도 */
const asOfText = (t: number, now: number) => (kstDay(t) === kstDay(now) ? hm(t) : `${md(t)} ${hm(t)}`);

function TopNews({ eng }: { eng: EngineView }) {
  const openNews = useOpenNews();
  const kind = (n: NewsItem) => (n.category === 'politics' ? '대통령' : n.category === 'market' ? '시황' : n.certainty === '루머' ? '루머' : n.importance >= 3 ? '속보' : null);
  return (
    <section className="mk-sec">
      <header className="mk-head">
        <h2>실시간 뉴스</h2>
      </header>
      <ul className="mk-news">
        {eng.news.slice(0, 5).map((n) => (
          <li key={n.id}>
            <button onClick={() => openNews(n)}>
              <b>{n.headline}</b>
              <span>
                {kind(n) && <em className={kind(n) === '속보' ? 'hot' : ''}>{kind(n)}</em>}
                {n.source.split(' · ')[0]} · <i className="tnum">{hm(n.time)}</i>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <a className="mk-more" href="#/news">
        더 보기
      </a>
    </section>
  );
}

function Upcoming({ now, open }: { now: number; open: Open }) {
  const minute = Math.floor(now / 60_000);
  const list = useMemo(
    () =>
      eventsBetween(now, now + 7 * 86400_000)
        .filter((e) => e.importance >= 2 && isKnown(e, now))
        .slice(0, 5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minute],
  );
  const day = (t: number) => ['오늘', '내일'][kstDay(t) - kstDay(now)] ?? md(t);
  return (
    <section className="mk-sec">
      <header className="mk-head">
        <h2>다가오는 일정</h2>
      </header>
      <ul className="mk-news">
        {list.map((e) => (
          <li key={e.id}>
            <button onClick={() => (e.tickers.length === 1 ? open(e.tickers[0]) : (location.hash = '#/cal'))}>
              <b>{e.title}</b>
              <span>
                <i className="tnum">
                  {day(e.time)} {hm(e.time)}
                </i>{' '}
                · {KIND_LABEL[e.kind]}
              </span>
            </button>
          </li>
        ))}
        {!list.length && <li className="mk-none">일주일 안에 큰 일정이 없어요</li>}
      </ul>
      <a className="mk-more" href="#/cal">
        더 보기
      </a>
    </section>
  );
}
