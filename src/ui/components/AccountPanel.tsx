import { useState } from 'react';
import type { Snapshot } from '../../engine/engine';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import type { EngineView } from '../useEngine';
import { big, hm, int, pct, pp, price, signed, tone } from '../format';

type Tab = 'pos' | 'orders' | 'fills' | 'rank';
const STATUS: Record<string, string> = { open: '대기', filled: '체결', cancelled: '취소', rejected: '거부', expired: '만료' };

export function AccountPanel({ snap, request, onSelect }: { snap: Snapshot; request: EngineView['request']; onSelect: (t: string) => void }) {
  const [tab, setTab] = useState<Tab>('pos');
  const a = snap.account;
  const open = a.orders.filter((o) => o.status === 'open');
  return (
    <section className="panel account-panel">
      <div className="panel-head">
        <div className="tabs">
          <button className={tab === 'pos' ? 'on' : ''} onClick={() => setTab('pos')}>
            보유 {a.positions.length || ''}
          </button>
          <button className={tab === 'orders' ? 'on' : ''} onClick={() => setTab('orders')}>
            주문 {open.length ? <span className="badge">{open.length}</span> : ''}
          </button>
          <button className={tab === 'fills' ? 'on' : ''} onClick={() => setTab('fills')}>
            체결
          </button>
          <button className={tab === 'rank' ? 'on' : ''} onClick={() => setTab('rank')}>
            실시간 랭킹
          </button>
        </div>
        <div className="acct-sum mono small">
          <span>예수금 {big(a.cash)}</span>
          <span>평가손익 <b className={tone(a.unrealized)}>{signed(a.unrealized, big)}</b></span>
          <span>실현 <b className={tone(a.realized)}>{signed(a.realized, big)}</b></span>
          <span className="muted" title="보유 종목의 원자재 민감도 가중 평균. 음수면 원자재가 오를 때 손해">VIB 민감도 {a.exposure.vib.toFixed(2)} · UNO 민감도 {a.exposure.uno.toFixed(2)}</span>
        </div>
      </div>
      <div className="table-scroll">
        {tab === 'pos' &&
          (a.positions.length ? (
            <table>
              <thead>
                <tr>
                  <th>종목</th>
                  <th className="r">수량</th>
                  <th className="r">평균단가</th>
                  <th className="r">현재가</th>
                  <th className="r">평가금액</th>
                  <th className="r">손익</th>
                  <th className="r hide-sm">비중</th>
                </tr>
              </thead>
              <tbody>
                {a.positions.map((p) => (
                  <tr key={p.ticker} onClick={() => onSelect(p.ticker)}>
                    <td>
                      <div className="tk">{p.ticker}</div>
                      <div className="nm">{COMPANIES[TICKER_INDEX[p.ticker]].name}</div>
                    </td>
                    <td className="r mono">{int(p.qty)}</td>
                    <td className="r mono">{price(p.avgCost)}</td>
                    <td className="r mono">{price(p.price)}</td>
                    <td className="r mono">{big(p.value)}</td>
                    <td className={`r mono ${tone(p.pnl)}`}>
                      {signed(p.pnl, big)}
                      <div className="small">{pp(p.pnlPct)}</div>
                    </td>
                    <td className="r mono muted hide-sm">{pct(p.weight, 1).replace('+', '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty text="아직 보유한 종목이 없어요. 시작 자금은 1억 NUD예요." />
          ))}
        {tab === 'orders' &&
          (a.orders.length ? (
            <table>
              <thead>
                <tr>
                  <th>시각</th>
                  <th>종목</th>
                  <th>구분</th>
                  <th className="r">가격</th>
                  <th className="r">체결/수량</th>
                  <th>상태</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {a.orders.slice(0, 60).map((o) => (
                  <tr key={o.id}>
                    <td className="mono muted">{hm(o.createdAt)}</td>
                    <td className="tk">{o.ticker}</td>
                    <td className={o.side === 'buy' ? 'up' : 'down'}>
                      {o.side === 'buy' ? '매수' : '매도'} · {o.type === 'limit' ? `지정가 ${o.tif === 'GTC' ? 'GTC' : '당일'}` : '시장가'}
                    </td>
                    <td className="r mono">{o.type === 'limit' ? price(o.limit ?? 0) : o.avgPrice ? price(o.avgPrice) : '시장가'}</td>
                    <td className="r mono">
                      {int(o.filled)}/{int(o.qty)}
                    </td>
                    <td title={o.reason}>
                      <span className={`tag s-${o.status}`}>{STATUS[o.status]}</span>
                      {o.reason && <div className="small muted">{o.reason}</div>}
                    </td>
                    <td>
                      {o.status === 'open' && (
                        <button className="link" onClick={() => void request({ kind: 'cancel', id: o.id })}>
                          취소
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty text="주문 내역이 없어요." />
          ))}
        {tab === 'fills' &&
          (a.fills.length ? (
            <table>
              <thead>
                <tr>
                  <th>시각</th>
                  <th>종목</th>
                  <th>구분</th>
                  <th className="r">수량</th>
                  <th className="r">체결가</th>
                  <th className="r">수수료·세금</th>
                </tr>
              </thead>
              <tbody>
                {a.fills.slice(0, 80).map((f) => (
                  <tr key={f.id}>
                    <td className="mono muted">{hm(f.time)}</td>
                    <td className="tk">{f.ticker}</td>
                    <td className={f.side === 'buy' ? 'up' : 'down'}>{f.side === 'buy' ? '매수' : '매도'}</td>
                    <td className="r mono">{int(f.qty)}</td>
                    <td className="r mono">{price(f.price)}</td>
                    <td className="r mono muted">{price(f.fee + f.tax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty text="체결 내역이 없어요." />
          ))}
        {tab === 'rank' && <Rankings snap={snap} onSelect={onSelect} />}
      </div>
    </section>
  );
}

function Rankings({ snap, onSelect }: { snap: Snapshot; onSelect: (t: string) => void }) {
  const qs = snap.quotes;
  const up = [...qs].sort((a, b) => b.chgPct - a.chgPct).slice(0, 5);
  const down = [...qs].sort((a, b) => a.chgPct - b.chgPct).slice(0, 5);
  const value = [...qs].sort((a, b) => b.value - a.value).slice(0, 5);
  const col = (title: string, rows: typeof qs, show: (q: (typeof qs)[number]) => React.ReactNode) => (
    <div className="rank-col">
      <h3>{title}</h3>
      <ol>
        {rows.map((q) => (
          <li key={q.ticker} onClick={() => onSelect(q.ticker)}>
            <span className="tk">{q.ticker}</span>
            <span className="nm">{COMPANIES[TICKER_INDEX[q.ticker]].name}</span>
            {show(q)}
          </li>
        ))}
      </ol>
    </div>
  );
  return (
    <div className="rankings">
      {col('상승률', up, (q) => <span className={`mono ${tone(q.chgPct)}`}>{pp(q.chgPct)}</span>)}
      {col('하락률', down, (q) => <span className={`mono ${tone(q.chgPct)}`}>{pp(q.chgPct)}</span>)}
      {col('거래대금', value, (q) => <span className="mono muted">{big(q.value)}</span>)}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}
