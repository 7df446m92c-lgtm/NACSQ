import { useMemo, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../engine/data/companies';
import { INDEX_NAME } from '../engine/data/world';
import { useEngine } from './useEngine';
import { TopBar } from './components/TopBar';
import { StockTable } from './components/StockTable';
import { ChartPanel, type ChartTarget } from './components/ChartPanel';
import { OrderPanel } from './components/OrderPanel';
import { AccountPanel } from './components/AccountPanel';
import { FeedPanel } from './components/FeedPanel';
import { AwayModal } from './components/AwayModal';
import { Loading } from './components/Loading';
import { big, int, pp, price, signed, tone } from './format';

type ChartKind = 'stock' | 'INDEX' | 'VIB' | 'UNO';
const EXPO: Record<string, string> = { 생산: '생산', 높음: '많이 씀', 중간: '조금 씀', 낮음: '거의 안 씀' };

export function App() {
  const eng = useEngine();
  const [selected, setSelected] = useState('STRK');
  const [chartKind, setChartKind] = useState<ChartKind>('stock');
  const snap = eng.snap;

  const held = useMemo(() => new Set(snap?.account.positions.map((p) => p.ticker) ?? []), [snap?.account.positions]);

  if (eng.status !== 'ready' || !snap) return <Loading stage={eng.progress.stage} p={eng.progress.p} error={eng.error} />;

  const quote = snap.quotes.find((q) => q.ticker === selected) ?? snap.quotes[0];
  const c = COMPANIES[TICKER_INDEX[quote.ticker]];
  const select = (t: string) => {
    setSelected(t);
    setChartKind('stock');
  };

  const target: ChartTarget =
    chartKind === 'stock'
      ? { key: quote.ticker, label: `${quote.ticker} ${c.name}`, live: quote.price }
      : chartKind === 'INDEX'
        ? { key: 'INDEX', label: INDEX_NAME, live: snap.index.level }
        : chartKind === 'VIB'
          ? { key: 'VIB', label: '비브라늄 현물 (VIB)', live: snap.vib.price }
          : { key: 'UNO', label: '언옵테늄 현물 (UNO)', live: snap.uno.price };

  return (
    <div className="app">
      <TopBar snap={snap} offset={eng.offset} memory={eng.memory} />
      <main className="layout">
        <StockTable quotes={snap.quotes} selected={selected} onSelect={select} held={held} />

        <div className="center">
          <section className="panel stock-head">
            <div className="sh-main">
              <div>
                <div className="sh-name">
                  <b>{c.name}</b> <span className="tk">{c.ticker}</span>
                  <span className="tag">{SECTORS[c.sector]}</span>
                  {c.sector2 && <span className="tag">{SECTORS[c.sector2]}</span>}
                  {quote.halted && <span className="tag warn">거래 정지 · {quote.haltReason}</span>}
                </div>
                <div className="sh-role muted small">
                  {c.role} · 본거지 {c.home}
                </div>
              </div>
              <div className={`sh-price mono ${tone(quote.chg)}`}>
                {price(quote.price)}
                <small>
                  {signed(quote.chg)} ({pp(quote.chgPct)})
                </small>
              </div>
            </div>
            <div className="sh-row">
              <div className="sh-stats mono small">
                <Stat k="시가" v={price(quote.open)} />
                <Stat k="고가" v={price(quote.high)} />
                <Stat k="저가" v={price(quote.low)} />
                <Stat k="전일" v={price(quote.prev)} />
                <Stat k="거래량" v={int(quote.volume)} />
                <Stat k="거래대금" v={big(quote.value)} />
                <Stat k="시가총액" v={big(quote.cap)} />
                <Stat k="VIB" v={EXPO[c.vib]} />
                <Stat k="UNO" v={EXPO[c.uno]} />
              </div>
            <div className="seg chart-kind">
              <button className={chartKind === 'stock' ? 'on' : ''} onClick={() => setChartKind('stock')}>
                {quote.ticker}
              </button>
              <button className={chartKind === 'INDEX' ? 'on' : ''} onClick={() => setChartKind('INDEX')}>
                지수
              </button>
              <button className={chartKind === 'VIB' ? 'on' : ''} onClick={() => setChartKind('VIB')}>
                VIB
              </button>
              <button className={chartKind === 'UNO' ? 'on' : ''} onClick={() => setChartKind('UNO')}>
                UNO
              </button>
            </div>
            </div>
          </section>
          <ChartPanel target={target} request={eng.request} now={snap.now} />
          <AccountPanel snap={snap} request={eng.request} onSelect={select} />
        </div>

        <div className="col-right">
          <OrderPanel snap={snap} quote={quote} request={eng.request} />
          <FeedPanel news={eng.news} posts={eng.posts} now={snap.now} selected={quote.ticker} onSelect={select} />
        </div>
      </main>
      {eng.away && <AwayModal away={eng.away} onClose={eng.dismissAway} />}
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <span className="stat">
      <i>{k}</i> {v}
    </span>
  );
}
