import { useMemo, useRef, useState } from 'react';
import type { Quote } from '../../engine/engine';
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX, type SectorCode } from '../../engine/data/companies';
import { big, pp, price, tone } from '../format';

type SortKey = 'cap' | 'chg' | 'value';

export function StockTable({ quotes, selected, onSelect, held }: { quotes: Quote[]; selected: string; onSelect: (t: string) => void; held: Set<string> }) {
  const [sort, setSort] = useState<SortKey>('cap');
  const [sector, setSector] = useState<SectorCode | 'ALL'>('ALL');
  const prev = useRef(new Map<string, number>());
  const flashes = new Map<string, 'up' | 'down'>();
  for (const q of quotes) {
    const p = prev.current.get(q.ticker);
    if (p !== undefined && p !== q.price) flashes.set(q.ticker, q.price > p ? 'up' : 'down');
  }
  prev.current = new Map(quotes.map((q) => [q.ticker, q.price]));

  const rows = useMemo(() => {
    let r = quotes.filter((q) => {
      if (sector === 'ALL') return true;
      const c = COMPANIES[TICKER_INDEX[q.ticker]];
      return c.sector === sector || c.sector2 === sector;
    });
    r = [...r];
    if (sort === 'chg') r.sort((a, b) => b.chgPct - a.chgPct);
    else if (sort === 'value') r.sort((a, b) => b.value - a.value);
    else r.sort((a, b) => b.cap - a.cap);
    return r;
  }, [quotes, sort, sector]);

  return (
    <section className="panel stock-table">
      <div className="panel-head">
        <h2>종목 시세</h2>
        <select value={sector} onChange={(e) => setSector(e.target.value as SectorCode | 'ALL')} aria-label="섹터">
          <option value="ALL">전체 섹터</option>
          {SECTOR_LIST.map((s) => (
            <option key={s} value={s}>
              {SECTORS[s]}
            </option>
          ))}
        </select>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th className={`sortable ${sort === 'cap' ? 'on' : ''}`} onClick={() => setSort('cap')} title="시가총액 순">
                종목 · 시총순
              </th>
              <th className="r">현재가</th>
              <th className={`r sortable ${sort === 'chg' ? 'on' : ''}`} onClick={() => setSort('chg')}>
                등락률
              </th>
              <th className={`r sortable ${sort === 'value' ? 'on' : ''}`} onClick={() => setSort('value')}>
                거래대금
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((q) => {
              const c = COMPANIES[TICKER_INDEX[q.ticker]];
              const f = flashes.get(q.ticker);
              return (
                <tr key={q.ticker} className={`${selected === q.ticker ? 'sel' : ''}`} onClick={() => onSelect(q.ticker)}>
                  <td>
                    <div className="tk">
                      {q.ticker}
                      {held.has(q.ticker) && <span className="dot" title="보유 중" />}
                      {q.halted && <span className="tag warn">{q.haltReason === 'LULD' ? 'LULD' : '정지'}</span>}
                    </div>
                    <div className="nm">{c.name}</div>
                  </td>
                  <td className={`r mono ${f ? `flash-${f}` : ''}`} key={f ? `${q.ticker}-${q.price}` : q.ticker}>
                    {price(q.price)}
                  </td>
                  <td className={`r mono ${tone(q.chgPct)}`}>{pp(q.chgPct)}</td>
                  <td className="r mono muted">{big(q.value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
