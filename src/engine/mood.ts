// 장 분위기. 커뮤니티 글과 뉴스 해석(reading.ts)이 같이 쓴다
import type { MarketState } from './types';

/** 오늘과 최근 5거래일 지수 등락 */
export function indexTrend(state: MarketState): { day: number; week: number } {
  const lv = state.index.level;
  const closes = state.futures?.closes ?? [];
  const base = closes.length >= 5 ? closes[closes.length - 5] : closes[0];
  return { day: state.index.prevClose > 0 ? lv / state.index.prevClose - 1 : 0, week: base ? lv / base - 1 : 0 };
}

/** 장 분위기 (-2 ~ +2). 최근 5거래일 흐름을 오늘 등락보다 무겁게 본다 */
export function marketMood(state: MarketState): number {
  const { day, week } = indexTrend(state);
  return Math.max(-2, Math.min(2, (day / 0.012) * 0.45 + (week / 0.03) * 0.7));
}
