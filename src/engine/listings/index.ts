// 신규 상장 목록. 새 회사는 파일을 하나 만들고 아래 ALL에 한 줄만 더하면 된다 (docs/LISTING.md).
// 순서는 상관없다. 종목 번호는 첫 거래 시각 순서로 붙는다.
import { CYLF } from './cylf';
import { NIGHT_CITY } from './nightcity';
import { ipoTimes } from './schedule';
import type { ListingSpec } from './types';

const ALL: ListingSpec[] = [CYLF, ...NIGHT_CITY];

export const LISTINGS: ListingSpec[] = [...ALL].sort((a, b) => ipoTimes(a).cross - ipoTimes(b).cross);

const BY_TICKER = new Map(LISTINGS.map((l) => [l.company.ticker, l]));
export const listingOf = (ticker: string): ListingSpec | undefined => BY_TICKER.get(ticker);

/** 이 시각에 상장돼 있는가. 처음부터 있던 회사는 늘 참 */
export function listedAt(ticker: string, t: number): boolean {
  const l = BY_TICKER.get(ticker);
  return !l || ipoTimes(l).cross <= t;
}

/** 상장 계획이 알려졌지만 아직 첫 거래 전인 회사 (화면에서 '상장 예정'으로 보여 준다) */
export function upcomingListings(t: number): ListingSpec[] {
  return LISTINGS.filter((l) => ipoTimes(l).draft <= t && t < ipoTimes(l).cross);
}

/** 상장한 지 얼마 안 된 종목은 오래 들고 있던 사람이 없다: 보유 수익률 폭에 곱하는 값 (상장 120일이면 1) */
export function seasoning(ticker: string, t: number): number {
  const l = BY_TICKER.get(ticker);
  // 옮겨 온 회사는 옛 거래소 때부터 들고 있던 사람이 많다
  return l && !l.transfer ? Math.min(1, Math.max(0.08, Math.sqrt(Math.max(0, t - ipoTimes(l).cross) / (120 * 86400_000)))) : 1;
}

/** 회사별 자료표에 이어 붙일 때 쓴다: { CYLF: 값 } */
export function listingTable<T>(pick: (l: ListingSpec) => T | undefined): Record<string, T> {
  const out: Record<string, T> = {};
  for (const l of LISTINGS) {
    const v = pick(l);
    if (v !== undefined) out[l.company.ticker] = v;
  }
  return out;
}

/** 이 날(뉴욕 날짜) 정규장 마감에 상장돼 있는가 */
export function listedBy(ticker: string, day: string): boolean {
  const l = BY_TICKER.get(ticker);
  return !l || l.listDay <= day;
}
