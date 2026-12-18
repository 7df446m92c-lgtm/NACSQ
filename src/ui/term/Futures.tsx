// 메인 화면 선물 칸: NACSQ 선물(NQ)·국채 2년물·10년물·원유·비브라늄·언옵테늄 선물.
// 작은 차트 6개를 한눈에 보고, 누르면 위쪽 큰 차트로 기간을 바꿔 가며 본다.
import { useEffect, useState } from 'react';
import type { FutChart, FutQuote, FutRange } from '../../engine/engine';
import type { FutKey } from '../../engine/futures';
import type { EngineView } from '../useEngine';
import { pp, tone } from '../format';
import { MiniChart } from './MiniChart';

const RANGES: [FutRange, string][] = [
  ['1d', '1일'],
  ['1w', '1주'],
  ['3m', '3달'],
  ['1y', '1년'],
  ['5y', '5년'],
];

const fmt = (v: number, d: number) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const isY = (q: FutQuote) => q.bp !== undefined;
const bpText = (bp: number) => `${bp > 0 ? '+' : ''}${bp.toFixed(1)}bp`;

function useFChart(eng: EngineView, key: FutKey, range: FutRange, every: number): FutChart | null {
  const [c, setC] = useState<FutChart | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      eng.request({ kind: 'fchart', key, range }).then((r) => {
        if (alive && r.kind === 'fchart') setC(r.chart);
      });
    void load();
    const id = setInterval(load, every);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [eng.request, key, range, every]);
  return c && c.key === key && c.range === range ? c : null;
}

function Price({ q }: { q: FutQuote }) {
  return <span>{isY(q) ? `${q.price.toFixed(3)}%` : fmt(q.price, q.digits)}</span>;
}

function Card({ eng, q, on, pick }: { eng: EngineView; q: FutQuote; on: boolean; pick: () => void }) {
  const c = useFChart(eng, q.key, '1d', 30_000);
  const chg = isY(q) ? q.bp! : q.chgPct;
  return (
    <button className={`ft-card ${on ? 'on' : ''}`} onClick={pick} title={q.desc}>
      <div className="ft-head">
        <b>{q.name}</b>
        <span className="mono dim">{q.sym}</span>
        {!q.open && <span className="ft-closed">휴장</span>}
      </div>
      <div className="ft-price mono">
        <Price q={q} />
        <em className={tone(chg)}>{isY(q) ? bpText(q.bp!) : pp(q.chgPct)}</em>
      </div>
      <MiniChart bars={c?.bars ?? []} base={c?.prevClose} kind="line" height={58} showLast={false} />
    </button>
  );
}

export function FuturesPanel({ eng }: { eng: EngineView }) {
  const board = eng.snap!.fut;
  const [sel, setSel] = useState<FutKey>('NQ');
  const [range, setRange] = useState<FutRange>('1d');
  const big = useFChart(eng, sel, range, 20_000);
  if (!board) return null;
  const q = board.list.find((x) => x.key === sel) ?? board.list[0];
  const y = isY(q);
  const ox = board.opex;
  return (
    <section className="tm-panel ft">
      <h3 className="mono">
        <b>FUTURES</b>
        <span>선물 · 국채금리 · 원자재 · NQ {board.contract}</span>
      </h3>
      {ox && (
        <div className={`ft-opex ${ox.gamma}`}>
          오늘 {ox.quad ? '세 마녀의 날 (분기 선물·옵션 동시 만기)' : '월간 옵션 만기'}
          {ox.record ? ' · 만기 규모 역대 최대' : ''} · {ox.why} ·{' '}
          {ox.gamma === 'short' ? '딜러 숏 감마라 장 막판까지 크게 출렁일 수 있어요' : '롱 감마라 행사가 근처에 묶이다 막판에 풀릴 수 있어요'}
        </div>
      )}
      <div className="ft-body">
        <div className="ft-main">
          <div className="ft-main-top">
            <div>
              <b>{q.name}</b> <span className="dim small">{q.desc}</span>
            </div>
            <div className="ft-main-px mono">
              <span className={tone(y ? q.bp! : q.chgPct)}>
                <Price q={q} />
              </span>
              {y ? (
                <em className={tone(q.bp!)}>{bpText(q.bp!)}</em>
              ) : (
                <em className={tone(q.chgPct)}>
                  {q.price - q.prev >= 0 ? '+' : ''}
                  {fmt(q.price - q.prev, q.digits)} ({pp(q.chgPct)})
                </em>
              )}
            </div>
          </div>
          <MiniChart bars={big?.bars ?? []} base={range !== '1d' ? null : big?.prevClose} kind="area" height={188} />
          <div className="ft-ranges mono">
            {RANGES.map(([k, label]) => (
              <button key={k} className={range === k ? 'on' : ''} onClick={() => setRange(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="ft-grid">
          {board.list.map((x) => (
            <Card key={x.key} eng={eng} q={x} on={x.key === sel} pick={() => setSel(x.key)} />
          ))}
        </div>
      </div>
    </section>
  );
}
