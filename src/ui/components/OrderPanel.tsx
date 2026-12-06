import { useEffect, useMemo, useState } from 'react';
import type { Book } from '../../engine/book';
import type { Quote, Snapshot } from '../../engine/engine';
import type { OrderType, Side, Tif } from '../../engine/account';
import { FEE_RATE, SELL_TAX_RATE } from '../../engine/account';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import type { EngineView } from '../useEngine';
import { int, price, tone, pp } from '../format';

const STATUS: Record<string, string> = { open: '접수', filled: '체결', cancelled: '취소', rejected: '거부', expired: '만료' };

export function OrderPanel({ snap, quote, request }: { snap: Snapshot; quote: Quote; request: EngineView['request'] }) {
  const [side, setSide] = useState<Side>('buy');
  const [type, setType] = useState<OrderType>('limit');
  const [tif, setTif] = useState<Tif>('DAY');
  const [qty, setQty] = useState('10');
  const [limit, setLimit] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [busy, setBusy] = useState(false);
  const c = COMPANIES[TICKER_INDEX[quote.ticker]];
  const marketOk = snap.session === 'regular' && !snap.cb.closed;
  const closed = snap.session === 'closed' || snap.cb.closed;

  useEffect(() => {
    setLimit(quote.price.toFixed(2));
    setMsg(null);
    setBook(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote.ticker]);

  useEffect(() => {
    if (!marketOk && type === 'market') setType('limit');
  }, [marketOk, type]);

  // 호가 1초마다
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const r = await request({ kind: 'book', ticker: quote.ticker });
      if (alive && r.kind === 'book') setBook(r.book);
    };
    void load();
    const id = setInterval(load, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [quote.ticker, request]);

  const pos = snap.account.positions.find((p) => p.ticker === quote.ticker);
  const q = Math.max(0, Math.floor(Number(qty) || 0));
  const px = type === 'market' ? (side === 'buy' ? quote.ask : quote.bid) : Number(limit) || 0;
  const gross = q * px;
  const fee = gross * FEE_RATE;
  const tax = side === 'sell' ? gross * SELL_TAX_RATE : 0;
  const total = side === 'buy' ? gross + fee : gross - fee - tax;
  const maxBuy = px > 0 ? Math.floor(snap.account.available / (px * (1 + FEE_RATE))) : 0;
  const maxSell = pos?.qty ?? 0;

  const setFrac = (f: number) => setQty(String(Math.max(0, Math.floor((side === 'buy' ? maxBuy : maxSell) * f))));
  const step = (d: number) => {
    const cur = Number(limit) || quote.price;
    const tick = cur >= 100 ? 0.05 : 0.01;
    setLimit((Math.round((cur + d * tick) / tick) * tick).toFixed(2));
  };

  const submit = async () => {
    if (!q) return setMsg({ ok: false, text: '수량을 넣어 주세요' });
    setBusy(true);
    const r = await request({ kind: 'place', req: { ticker: quote.ticker, side, type, qty: q, limit: type === 'limit' ? Number(limit) : undefined, tif } });
    setBusy(false);
    if (r.kind !== 'place') return;
    const o = r.order;
    if (o.status === 'rejected') setMsg({ ok: false, text: o.reason ?? '주문이 거부됐어요' });
    else if (r.fills.length) {
      const filled = r.fills.reduce((a, f) => a + f.qty, 0);
      const avg = r.fills.reduce((a, f) => a + f.qty * f.price, 0) / filled;
      setMsg({ ok: true, text: `${int(filled)}주 체결 · 평균 ${price(avg)}${filled < o.qty ? ` · 남은 ${int(o.qty - filled)}주 대기` : ''}` });
    } else setMsg({ ok: true, text: `${STATUS[o.status]} · ${type === 'limit' ? `${price(o.limit ?? 0)}에 대기` : '대기'}` });
  };

  const asks = useMemo(() => (book ? [...book.asks].slice(0, 10).reverse() : []), [book]);
  const bids = useMemo(() => (book ? book.bids.slice(0, 10) : []), [book]);
  const maxQ = Math.max(1, ...asks.map((a) => a[1]), ...bids.map((b) => b[1]));

  return (
    <section className="panel order-panel">
      <div className="panel-head">
        <h2>
          주문 · {quote.ticker} <span className="muted small">{c.name}</span>
        </h2>
      </div>
      <div className="order-grid">
        <div className="book">
          <div className="book-head muted small">
            <span>호가</span>
            <span>잔량</span>
          </div>
          {asks.map(([p, n]) => (
            <button key={`a${p}`} className="book-row ask" onClick={() => setLimit(p.toFixed(2))}>
              <span className="mono">{price(p)}</span>
              <span className="mono">{int(n)}</span>
              <i style={{ width: `${(n / maxQ) * 100}%` }} />
            </button>
          ))}
          <div className={`book-mid mono ${tone(quote.chg)}`}>
            {price(quote.price)} <small>{pp(quote.chgPct)}</small>
          </div>
          {bids.map(([p, n]) => (
            <button key={`b${p}`} className="book-row bid" onClick={() => setLimit(p.toFixed(2))}>
              <span className="mono">{price(p)}</span>
              <span className="mono">{int(n)}</span>
              <i style={{ width: `${(n / maxQ) * 100}%` }} />
            </button>
          ))}
          {!book && <div className="muted small pad">호가 불러오는 중</div>}
          {book && !book.asks.length && <div className="muted small pad">장이 닫혀 호가가 없어요</div>}
        </div>

        <div className="ticket">
          <div className="seg wide">
            <button className={side === 'buy' ? 'on buy' : ''} onClick={() => setSide('buy')}>
              매수
            </button>
            <button className={side === 'sell' ? 'on sell' : ''} onClick={() => setSide('sell')}>
              매도
            </button>
          </div>
          <div className="seg wide">
            <button className={type === 'limit' ? 'on' : ''} onClick={() => setType('limit')}>
              지정가
            </button>
            <button className={type === 'market' ? 'on' : ''} onClick={() => setType('market')} disabled={!marketOk} title={marketOk ? '' : '시장가는 정규장에서만 받아요'}>
              시장가
            </button>
          </div>
          {type === 'limit' && (
            <label className="field">
              <span>가격</span>
              <div className="stepper">
                <button onClick={() => step(-1)} aria-label="가격 내리기">
                  −
                </button>
                <input className="mono" value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" />
                <button onClick={() => step(1)} aria-label="가격 올리기">
                  +
                </button>
              </div>
            </label>
          )}
          <label className="field">
            <span>수량</span>
            <input className="mono" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" />
          </label>
          <div className="chips">
            {[0.1, 0.25, 0.5, 1].map((f) => (
              <button key={f} onClick={() => setFrac(f)}>
                {f === 1 ? '최대' : `${f * 100}%`}
              </button>
            ))}
          </div>
          {type === 'limit' && (
            <div className="seg wide small">
              <button className={tif === 'DAY' ? 'on' : ''} onClick={() => setTif('DAY')}>
                당일
              </button>
              <button className={tif === 'GTC' ? 'on' : ''} onClick={() => setTif('GTC')}>
                취소할 때까지
              </button>
            </div>
          )}
          <dl className="est mono">
            <dt>{side === 'buy' ? '주문 가능' : '보유'}</dt>
            <dd>{side === 'buy' ? `${int(maxBuy)}주` : `${int(maxSell)}주`}</dd>
            <dt>수수료 0.015%</dt>
            <dd>{price(fee)}</dd>
            {side === 'sell' && (
              <>
                <dt>매도세 0.18%</dt>
                <dd>{price(tax)}</dd>
              </>
            )}
            <dt>{side === 'buy' ? '예상 결제' : '예상 수령'}</dt>
            <dd className="strong">{price(total)}</dd>
          </dl>
          <button className={`submit ${side}`} disabled={busy} onClick={submit}>
            {side === 'buy' ? '매수' : '매도'} {closed ? '예약 주문' : '주문'}
          </button>
          {closed && <div className="muted small">장이 닫혀 있어요. 지정가 주문은 다음 세션부터 체결 대상이 돼요.</div>}
          {msg && <div className={`order-msg ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</div>}
        </div>
      </div>
    </section>
  );
}
