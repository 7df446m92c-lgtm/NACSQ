// 지수·선물 화면(#/ix/키): 시장 탭 위쪽 카드나 다른 화면의 원자재를 누르면 온다. 기간을 바꿔 가며 보는 큰 차트와 나머지 지수 목록.
import type { BoardKey, FutRange } from '../../engine/engine';
import type { EngineView } from '../useEngine';
import { tone } from '../format';
import { useKept } from '../kept';
import { EtfLinks } from '../etf/EtfInfo';
import { LineChart } from './LineChart';
import { boardQuotes, diffText, isYield, moveOf, moveText, useBoardChart, valueText, type BoardQuote } from './board';
import './market.css';

const RANGES: [FutRange, string, string][] = [
  ['1d', '1일', '전일보다'],
  ['1w', '1주', '1주 전보다'],
  ['3m', '3달', '3달 전보다'],
  ['1y', '1년', '1년 전보다'],
  ['5y', '5년', '5년 전보다'],
];

function Item({ eng, q, range, on }: { eng: EngineView; q: BoardQuote; range: FutRange; on: boolean }) {
  const c = useBoardChart(eng, q.key, range, 30_000);
  // 1일은 시세에 들어 있는 기준을 쓴다 (다른 화면과 늘 같은 값)
  const base = range === '1d' ? q.prev : c?.base;
  const v = base ? moveOf(q, base) : 0;
  return (
    // 목록에서 고르면 방문 기록을 쌓지 않는다. 뒤로 가면 바로 시장 탭으로
    <button className={`ixp-item ${on ? 'on' : ''}`} aria-current={on || undefined} onClick={() => location.replace(`#/ix/${q.key}`)}>
      <span className="ixp-name">
        <b>{q.name}</b>
        <i>{q.open ? q.sym : `${q.sym} · 휴장`}</i>
      </span>
      <LineChart chart={c} live={q.price} up={v >= 0} height={40} />
      <span className="ixp-px tnum">
        <b>{valueText(q)}</b>
        {base ? <em className={tone(v)}>{moveText(q, v)}</em> : null}
      </span>
    </button>
  );
}

export function IndexPage({ eng, id, back }: { eng: EngineView; id: BoardKey; back: () => void }) {
  const snap = eng.snap!;
  const [range, setRange] = useKept<FutRange>('ix.range', '1d');
  const list = boardQuotes(snap);
  const q = list.find((x) => x.key === id) ?? list[0];
  const c = useBoardChart(eng, q.key, range, 20_000);
  const base = range === '1d' ? q.prev : c?.base;
  const v = base ? moveOf(q, base) : 0;
  return (
    <main className="mk ix">
      <button className="ixp-back" onClick={back} aria-label="뒤로">
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
          <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className="ixp-grid">
        <section className="ixp-main">
          <h1>{q.name}</h1>
          <div className="ixp-big tnum">{valueText(q)}</div>
          <div className="ixp-move tnum">
            {base ? (
              <>
                {RANGES.find((r) => r[0] === range)![2]} <em className={tone(v)}>{isYield(q) ? moveText(q, v) : `${diffText(q, base)} (${moveText(q, v, 2)})`}</em>
              </>
            ) : (
              ' '
            )}
          </div>
          <LineChart chart={c} live={q.price} up={v >= 0} height={280} full={(x) => valueText(q, x)} />
          <div className="mk-pills ixp-ranges" role="group" aria-label="기간">
            {RANGES.map(([k, label]) => (
              <button key={k} className={range === k ? 'on' : ''} aria-pressed={range === k} onClick={() => setRange(k)}>
                {label}
              </button>
            ))}
          </div>
          <p className="ixp-desc">
            {q.desc}
            {q.key === 'NQ' && snap.fut && ` · ${snap.fut.contract}`}
            {base && c?.baseDay ? ` · 기준 ${c.baseDay.replaceAll('-', '.')} ${valueText(q, base)}` : ''}
          </p>
          <EtfLinks eng={eng} id={q.key} />
        </section>
        <section className="ixp-list" aria-label="지수 · 선물 · 금리 · 원자재">
          <h2>지수 · 선물 · 금리 · 원자재</h2>
          {list.map((x) => (
            <Item key={x.key} eng={eng} q={x} range={range} on={x.key === q.key} />
          ))}
        </section>
      </div>
    </main>
  );
}
