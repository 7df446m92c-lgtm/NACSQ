// 기사 중요도 구분 (엔진과 화면이 같이 쓴다)
import type { NewsItem } from './types';

/** 기사 하나가 움직이는 가장 큰 기대 충격(%) */
export function newsMagnitude(n: NewsItem): number {
  let m = 0;
  for (const v of Object.values(n.impact)) m = Math.max(m, Math.abs(v));
  return m;
}

/** 시장에 영향이 큰 기사: 중요도 2 이상이거나 한 종목·원자재를 1.5% 넘게 움직이는 기사 */
export function isMajorNews(n: NewsItem): boolean {
  return n.importance >= 2 || newsMagnitude(n) >= 1.5;
}
