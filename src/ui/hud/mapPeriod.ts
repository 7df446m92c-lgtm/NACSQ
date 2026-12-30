// 히트맵 기간: 기준가는 엔진에서 한 번 받고, 등락률은 지금 가격이 바뀔 때마다 화면에서 다시 계산한다.
import { useEffect, useState } from 'react';
import type { MapPeriod, PeriodBase, Quote, Snapshot } from '../../engine/engine';
import type { EngineView } from '../useEngine';

export const PERIODS: { k: MapPeriod; label: string }[] = [
  { k: '1d', label: '1일' },
  { k: '1w', label: '1주' },
  { k: '1m', label: '1달' },
  { k: '3m', label: '3달' },
  { k: 'ytd', label: 'YTD' },
  { k: '1y', label: '1년' },
];

/** 색이 가장 진해지는 등락률. 기간이 길수록 많이 움직이므로 넓힌다. YTD는 올해 지난 거래일 수를 따른다 */
export const fullOf = (days: number) => (days <= 2 ? 3 : days <= 10 ? 5 : days <= 42 ? 10 : days <= 126 ? 20 : 30);

/** 기간별 기준가. 거래일이나 장 상태가 바뀌거나 새 종목이 상장하면 다시 받는다 */
export function usePeriodBases(request: EngineView['request'], snap: Snapshot): Record<MapPeriod, PeriodBase> | null {
  const [board, setBoard] = useState<Record<MapPeriod, PeriodBase> | null>(null);
  const n = snap.quotes.length;
  useEffect(() => {
    let alive = true;
    void request({ kind: 'periods' }).then((r) => {
      if (alive && r.kind === 'periods') setBoard(r.board);
    });
    return () => {
      alive = false;
    };
  }, [request, snap.session, snap.tradingDay, n]);
  return board;
}

export const chgFrom = (price: number, base: number | undefined): number | null => (base ? (price / base - 1) * 100 : null);

/** 여러 종목을 한 덩어리로 본 등락률: 기준일 시가총액이 지금까지 얼마나 변했나 */
export function capChange(qs: Quote[], chgOf: (q: Quote) => number | null): number {
  let now = 0;
  let before = 0;
  for (const q of qs) {
    const c = chgOf(q);
    if (c === null) continue;
    now += q.cap;
    before += q.cap / (1 + c / 100);
  }
  return before ? (now / before - 1) * 100 : 0;
}
