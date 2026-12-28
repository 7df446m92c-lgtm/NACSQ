// 시장 탭(#/, 첫 화면). 토스증권 "시장" 화면 구성:
// 장 상태 → 지수·선물 카드 → 실시간 이슈 → 증시 동향 → 실시간 시장 차트 → 투자자별 매매 순위.
import { useEffect, useState, type ReactNode } from 'react';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import { holidayNow } from '../../engine/calendar';
import type { Quote } from '../../engine/engine';
import { INVESTORS, type Investor, type InvestorBoard } from '../../engine/investors';
import { CompanyLogo } from '../components/CompanyLogo';
import { big, hm, int, pp, price, tone } from '../format';
import { useKept } from '../kept';
import { useWatchlist } from '../toss/prefs';
import type { EngineView } from '../useEngine';
import { LineChart } from './LineChart';
import { LiveIssues } from './LiveIssues';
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
        <LiveIssues eng={eng} open={open} />
      </section>
      <MarketMap quotes={snap.quotes} open={open} />
      <div className="mk-two">
        <LiveChart quotes={snap.quotes} open={open} />
        <Investors eng={eng} open={open} />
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

/* ── 종목 한 줄: 순위 · 로고 · 이름 · 가격과 등락. 오른쪽 칸은 목록마다 다르다 ── */
function Row({ no, q, open, children }: { no: number; q: Quote; open: Open; children: ReactNode }) {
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
            {price(q.price)} NUD <em className={tone(q.chgPct)}>{pp(q.chgPct, 1)}</em>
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
      <p className="mk-note">{INVESTORS.find((x) => x.k === who)!.about} {side === 'buy' ? '판 것보다 더 많이 산 금액이에요.' : '산 것보다 더 많이 판 금액이에요.'}</p>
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
