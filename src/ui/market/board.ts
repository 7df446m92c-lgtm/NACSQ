// 시장 탭 위쪽 카드와 지수·선물 화면이 함께 쓰는 시세 목록: 종합지수 · 변동성 지수 · 선물 · 국채 · 원자재.
import { useEffect, useState } from 'react';
import type { BoardKey, FutChart, FutQuote, FutRange, Snapshot } from '../../engine/engine';
import type { EngineView } from '../useEngine';
import { pp } from '../format';

export type BoardQuote = Omit<FutQuote, 'key'> & { key: BoardKey };

export const isYield = (q: BoardQuote) => q.bp !== undefined;
const fmt = (v: number, d: number) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
/** 값: 국채는 4.272%, 나머지는 자릿수에 맞춘 숫자 */
export const valueText = (q: BoardQuote, v = q.price) => (isYield(q) ? `${v.toFixed(3)}%` : fmt(v, q.digits));
/** 기준 대비 등락: 국채는 bp, 나머지는 % */
export const moveOf = (q: BoardQuote, base = q.prev) => (isYield(q) ? Math.round((q.price - base) * 1000) / 10 : base > 0 ? (q.price / base - 1) * 100 : 0);
export const moveText = (q: BoardQuote, v: number, digits = 1) => (isYield(q) ? `${v > 0 ? '+' : ''}${v.toFixed(1)}bp` : pp(v, digits));
export const diffText = (q: BoardQuote, base: number) => `${q.price >= base ? '+' : ''}${fmt(q.price - base, q.digits)}`;

const ORDER: BoardKey[] = ['INDEX', 'NQ', 'NVX', 'CL', 'VB', 'UN', 'US10Y', 'US2Y'];
export const isBoardKey = (k: string): k is BoardKey => (ORDER as string[]).includes(k);

export function boardQuotes(snap: Snapshot): BoardQuote[] {
  const open = snap.session !== 'closed';
  const ix = snap.index;
  const all: BoardQuote[] = [
    { key: 'INDEX', name: 'NACSQ 종합', sym: '지수', desc: 'NACSQ Composite · 전 종목 시가총액 가중 지수', price: ix.level, prev: ix.prev, chgPct: ix.chgPct, digits: 2, open },
    { key: 'NVX', name: 'NVX', sym: '변동성', desc: '최근 20일 지수 변동성으로 만든 지수. 높을수록 시장이 불안하다는 뜻이에요', ...snap.nvx, digits: 2, open },
    ...(snap.fut?.list ?? []),
  ];
  return ORDER.flatMap((k) => all.find((q) => q.key === k) ?? []);
}

export function useBoardChart(eng: EngineView, key: BoardKey, range: FutRange, every: number): FutChart | null {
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
