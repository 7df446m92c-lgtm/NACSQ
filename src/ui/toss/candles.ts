// 캔들 차트용 봉 묶기. 화면이 좁아 봉 사이 틈이 사라지면 봉끼리 붙어 한 덩어리로 보이므로,
// 토스증권처럼 틈이 남을 때까지 봉을 더 긴 단위로 묶는다. 묶어도 최고가·최저가는 그대로다.
import type { ChartBar, TossChart, TossRange } from '../../engine/engine';

export type BarUnit = 'min' | 'day' | 'week' | 'month' | 'quarter' | 'half' | 'year';

export interface Candles {
  bars: ChartBar[];
  unit: BarUnit;
  /** 장중 봉 하나의 길이 (초) */
  step: number;
}

/** 봉 하나가 차지해야 하는 최소 폭 (px) */
export const MIN_SLOT = 5;
/** 정규장·프리마켓 길이를 나머지 없이 나누는 봉 간격 */
const STEPS = [300, 600, 900, 1800];
const DAY = 86_400;

export const BASE_UNIT: Record<TossRange, BarUnit> = { pre: 'min', '1d': 'min', '1w': 'min', '3m': 'day', '1y': 'day', '5y': 'week', all: 'month' };

/** 같은 key끼리 봉 하나로 묶는다. key는 묶은 봉의 시각이 된다 */
export function mergeBars(bars: ChartBar[], key: (time: number) => number): ChartBar[] {
  const out: ChartBar[] = [];
  for (const b of bars) {
    const time = key(b.time);
    const last = out[out.length - 1];
    if (last && last.time === time) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
    } else out.push({ ...b, time });
  }
  return out;
}

const monthStart = (every: number) => (t: number) => {
  const d = new Date(t * 1000);
  return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / every) * every, 1) / 1000;
};
/** 그 주 월요일 (엔진의 주봉과 같은 기준) */
const weekStart = (t: number) => t - ((new Date(t * 1000).getUTCDay() + 6) % 7) * DAY;

/** width px 안에 틈을 두고 그릴 수 있는 가장 촘촘한 캔들 */
export function fitCandles(data: Pick<TossChart, 'range' | 'window' | 'months'>, bars: ChartBar[], width: number): Candles {
  const { range } = data;
  if (data.window) {
    const [w0, w1] = data.window;
    const step = STEPS.find((s) => (width * s) / (w1 - w0) >= MIN_SLOT) ?? STEPS[STEPS.length - 1];
    return { bars: step === STEPS[0] ? bars : mergeBars(bars, (t) => w0 + Math.floor((t - w0) / step) * step), unit: 'min', step };
  }
  const asIs: Candles = { bars, unit: BASE_UNIT[range], step: 0 };
  const fits = (b: ChartBar[]) => width / b.length >= MIN_SLOT;
  if (fits(bars)) return asIs;
  if (range === '1y') return { bars: mergeBars(bars, weekStart), unit: 'week', step: 0 };
  // 주봉은 달을 걸치므로 월봉은 엔진이 일봉에서 바로 묶어 준 것을 쓴다
  if (range === '5y' && data.months) return { bars: data.months, unit: 'month', step: 0 };
  if (range === 'all') {
    for (const [months, unit] of [[3, 'quarter'], [6, 'half']] as const) {
      const merged = mergeBars(bars, monthStart(months));
      if (fits(merged)) return { bars: merged, unit, step: 0 };
    }
    return { bars: mergeBars(bars, monthStart(12)), unit: 'year', step: 0 };
  }
  return asIs;
}
