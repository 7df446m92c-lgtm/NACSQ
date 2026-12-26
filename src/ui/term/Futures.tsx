// 메인 화면 선물 칸: NACSQ 선물(NQ)·국채 2년물·10년물·원유·비브라늄·언옵테늄 선물.
// 작은 차트 6개를 한눈에 보고, 누르면 위쪽 큰 차트로 기간을 바꿔 가며 본다.
import { useEffect, useState } from 'react';
import type { FutChart, FutQuote, FutRange } from '../../engine/engine';
import type { FutKey } from '../../engine/futures';
import type { EngineView } from '../useEngine';
import { pp, tone } from '../format';
import { takePendingFut } from '../commodity';
import { MiniChart } from './MiniChart';

const RANGES: [FutRange, string][] = [
  ['1d', '1일'],
  ['1w', '1주'],
  ['3m', '3달'],
  ['1y', '1년'],
  ['5y', '5년'],
];
const SINCE: Record<FutRange, string> = { '1d': '전일보다', '1w': '1주 전보다', '3m': '3달 전보다', '1y': '1년 전보다', '5y': '5년 전보다' };

const fmt = (v: number, d: number) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const isY = (q: FutQuote) => q.bp !== undefined;
/** 고른 기간의 등락: 지금 값을 그 기간 전 정산가와 견준다. 국채는 bp, 나머지는 %. 기준을 아직 못 받았으면 null */
function change(q: FutQuote, range: FutRange, c: FutChart | null): { diff: number; v: number } | null {
  // 1일은 시세에 들어 있는 전일 정산가를 쓴다 (다른 화면과 늘 같은 값)
  const base = range === '1d' ? q.prev : c?.base;
  if (!base) return null;
  const diff = q.price - base;
  return { diff, v: isY(q) ? Math.round(diff * 1000) / 10 : (q.price / base - 1) * 100 };
}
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

function Card({ eng, q, range, on, pick }: { eng: EngineView; q: FutQuote; range: FutRange; on: boolean; pick: () => void }) {
  const c = useFChart(eng, q.key, range, 30_000);
  const chg = change(q, range, c);
  return (
    <button className={`ft-card ${on ? 'on' : ''}`} onClick={pick} title={q.desc}>
      <div className="ft-head">
        <b>{q.name}</b>
        <span className="mono dim">{q.sym}</span>
        {!q.open && <span className="ft-closed">휴장</span>}
      </div>
      <div className="ft-price mono">
        <Price q={q} />
        {chg && <em className={tone(chg.v)}>{isY(q) ? bpText(chg.v) : pp(chg.v)}</em>}
      </div>
      <MiniChart bars={c?.bars ?? []} base={c?.base} kind="line" height={58} showLast={false} />
    </button>
  );
}

export function FuturesPanel({ eng }: { eng: EngineView }) {
  const board = eng.snap!.fut;
  const [sel, setSel] = useState<FutKey>('NQ');
  const [range, setRange] = useState<FutRange>('1d');
  const big = useFChart(eng, sel, range, 20_000);
  // 다른 화면(검색·카이랄 네트워크·히트맵)에서 고르고 온 원자재
  useEffect(() => {
    const k = takePendingFut();
    if (!k) return;
    setSel(k);
    document.getElementById('fut')?.scrollIntoView({ block: 'start' });
  }, []);
  // 메인 위쪽 바로가기 타일(선물·국채·원자재·원유)이 고른 칸
  useEffect(() => {
    const on = (e: Event) => setSel((e as CustomEvent<FutKey>).detail);
    window.addEventListener('nacsq:fut', on);
    return () => window.removeEventListener('nacsq:fut', on);
  }, []);
  if (!board) return null;
  const q = board.list.find((x) => x.key === sel) ?? board.list[0];
  const y = isY(q);
  const chg = change(q, range, big);
  return (
    <section className="tm-panel ft" id="fut">
      <h3 className="mono">
        <b>선물 · 금리 · 원자재</b>
        <span>NQ {board.contract}</span>
      </h3>
      <div className="ft-body">
        <div className="ft-main">
          <div className="ft-main-top">
            <div>
              <b>{q.name}</b> <span className="dim small">{q.desc}</span>
            </div>
            <div className="ft-main-px mono">
              <span className={tone(chg?.v ?? 0)}>
                <Price q={q} />
              </span>
              {chg && (
                <em className={tone(chg.v)}>
                  <span className="ft-since">{SINCE[range]}</span>{' '}
                  {y ? bpText(chg.v) : `${chg.diff >= 0 ? '+' : ''}${fmt(chg.diff, q.digits)} (${pp(chg.v)})`}
                </em>
              )}
            </div>
          </div>
          <MiniChart bars={big?.bars ?? []} base={big?.base} kind="area" height={188} />
          <div className="ft-ranges mono">
            {RANGES.map(([k, label]) => (
              <button key={k} className={range === k ? 'on' : ''} onClick={() => setRange(k)}>
                {label}
              </button>
            ))}
          </div>
          {big?.base != null && big.baseDay && (
            <div className="ft-basis">
              기준 {big.baseDay.replaceAll('-', '.')} 정산가 {y ? `${big.base.toFixed(3)}%` : fmt(big.base, q.digits)}
            </div>
          )}
        </div>
        <div className="ft-grid">
          {board.list.map((x) => (
            <Card key={x.key} eng={eng} q={x} range={range} on={x.key === sel} pick={() => setSel(x.key)} />
          ))}
        </div>
      </div>
    </section>
  );
}
