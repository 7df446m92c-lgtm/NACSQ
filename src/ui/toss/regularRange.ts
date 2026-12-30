// 1일·52주 범위와 시가. 차트와 같은 정규장 일봉에서 뽑아 차트의 최고·최저와 늘 같은 값이 나온다
import { useEffect, useState } from 'react';
import type { ChartBar } from '../../engine/engine';
import type { Session } from '../../engine/calendar';
import type { AnyQuote } from '../quotes';
import type { EngineView } from '../useEngine';

export interface RegularRange {
  /** 최근 1년 정규장 일봉 */
  daily: ChartBar[];
  /** 정규장 기준 지금 가격 (정규장 밖에서는 지난 정규장 종가) */
  price: number;
  open: number;
  day: { hi: number; lo: number };
  year: { hi: number; lo: number };
}

export function useRegularRange(request: EngineView['request'], q: AnyQuote, session: Session): RegularRange {
  const { ticker } = q;
  const [got, setGot] = useState<{ ticker: string; bars: ChartBar[] } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      request({ kind: 'tchart', target: ticker, range: '1y' }).then((r) => {
        if (alive && r.kind === 'tchart') setGot({ ticker, bars: r.chart.bars });
      });
    void load();
    const id = setInterval(load, 15_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [ticker, session, request]);

  const daily = got?.ticker === ticker ? got.bars : [];
  const last = daily[daily.length - 1];
  const price = session === 'day' || session === 'pre' ? q.prev : q.price;
  // 정규장 중에는 새로 받기 전까지의 가격도 고점·저점에 넣는다
  const live = session === 'regular' || !last ? [price] : [];
  const range = (bars: ChartBar[]) => ({ hi: Math.max(...bars.map((b) => b.high), ...live), lo: Math.min(...bars.map((b) => b.low), ...live) });
  return { daily, price, open: last?.open ?? price, day: range(last ? [last] : []), year: range(daily) };
}
