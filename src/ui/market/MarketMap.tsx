// 증시 동향: 업종을 고르면 그 업종의 큰 종목을 세 줄 타일로 보여 준다. 줄이 내려갈수록 작은 종목. 전체 지도는 히트맵 탭.
import { useEffect, useState } from 'react';
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX, type SectorCode } from '../../engine/data/companies';
import type { Quote } from '../../engine/engine';
import { pp, tone } from '../format';
import { useKept } from '../kept';
import { useTheme, useUpDown } from '../toss/prefs';
import { colorOf, inkOf } from '../hud/Heatmap';
import { capChange } from '../hud/mapPeriod';
import { rowsOf } from './rows';

const WIDE = '(min-width: 900px)';
function useWide(): boolean {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
  useEffect(() => {
    const m = matchMedia(WIDE);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

export function MarketMap({ quotes, open }: { quotes: Quote[]; open: (t: string) => void }) {
  const [size, setSize] = useKept<'cap' | 'value'>('mk.size', 'cap');
  const [sector, setSector] = useKept<SectorCode | null>('mk.sector', null);
  const light = useTheme()[0] === 'light';
  const ud = useUpDown()[0];
  const wide = useWide();
  const sectorOf = (q: Quote) => COMPANIES[TICKER_INDEX[q.ticker]].sector;
  const sectors = SECTOR_LIST.map((sc) => {
    const qs = quotes.filter((q) => sectorOf(q) === sc);
    const cap = qs.reduce((a, q) => a + q.cap, 0);
    return { sc, cap, chg: capChange(qs, (q) => q.chgPct) };
  })
    .filter((s) => s.cap)
    .sort((a, b) => b.cap - a.cap);
  const list = quotes.filter((q) => !sector || sectorOf(q) === sector).sort((a, b) => b[size] - a[size]);
  let at = 0;
  const rows = rowsOf(list.length, wide).map((n) => list.slice(at, (at += n)));
  return (
    <section className="mk-sec">
      <header className="mk-head">
        <h2>증시 동향</h2>
        <div className="mk-seg" role="group" aria-label="큰 종목 기준">
          <button className={size === 'cap' ? 'on' : ''} aria-pressed={size === 'cap'} onClick={() => setSize('cap')}>
            시가총액
          </button>
          <button className={size === 'value' ? 'on' : ''} aria-pressed={size === 'value'} onClick={() => setSize('value')}>
            거래대금
          </button>
        </div>
      </header>
      <div className="mk-pills" role="group" aria-label="업종">
        <button className={sector ? '' : 'on'} aria-pressed={!sector} onClick={() => setSector(null)}>
          전체
        </button>
        {sectors.map((s) => (
          <button key={s.sc} className={sector === s.sc ? 'on' : ''} aria-pressed={sector === s.sc} onClick={() => setSector(s.sc)}>
            {SECTORS[s.sc]} <em className={`tnum ${tone(s.chg)}`}>{pp(s.chg, 1)}</em>
          </button>
        ))}
      </div>
      <div className="mk-map">
        {rows.map((row, k) => (
          <div key={k} className={`mk-map-row ${['', 'mid', 'low'][k]}`}>
            {row.map((q) => (
              <button
                key={q.ticker}
                // 넓이 차이는 눈에 보일 만큼만. 그대로 두면 작은 칸에 글자가 안 들어간다
                style={{ flexGrow: Math.sqrt(Math.max(1, q[size]) / Math.max(1, row[0][size])), background: colorOf(q.chgPct, light, ud), color: inkOf(q.chgPct, light) }}
                onClick={() => open(q.ticker)}
                aria-label={`${COMPANIES[TICKER_INDEX[q.ticker]].name} ${pp(q.chgPct, 1)}`}
              >
                <b>{q.ticker}</b>
                <span className="tnum">{pp(q.chgPct, 1)}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      <a className="mk-more" href="#/map">
        종목 더 보기
      </a>
    </section>
  );
}
