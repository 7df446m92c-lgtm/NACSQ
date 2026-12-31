// ETF 출시 일정과 크기. 날짜만으로 정해지는 순수 함수라서 시세(etf.ts), 기사(etfNews.ts), 달력(events.ts), 화면이 같은 값을 쓴다.
//
// 지수·업종·배당·채권·원자재 ETF는 예전부터 있었다. 2027년 새해 기념으로 레버리지·인버스·변동성 상품과 테마 ETF 15종이 처음 나온다.
// 아래 날짜와 크기는 그 새 상품만의 것이다 (EtfDef.since가 ETF_DAY).
//  - 발표: 뉴욕 2026-12-31 08:00 (한국 22:00)
//  - 첫 거래: 뉴욕 2027-01-04 정규장 개장 09:30 (한국 23:30). 데이마켓·프리마켓은 그다음 거래일부터
//  - 기준가: 2026-12-31 종가로 잰 순자산가치를 상품마다 정한 값(EtfDef.price)에 맞춘다
import { addDays, etToUtc, isTradingDay, parseYmd, ymdKey } from './calendar';
import type { EtfDef } from './data/etfs';
import { Rng, strKey } from './rng';

/** 기준가를 재는 날. 출시 직전 거래일이다 */
export const ETF_BASE_DAY = '2026-12-31';
export const ETF_DAY = '2027-01-04';
export const ETF_ANNOUNCE = etToUtc(parseYmd(ETF_BASE_DAY), 8 * 60);
export const ETF_LAUNCH = etToUtc(parseYmd(ETF_DAY), 9 * 60 + 30);

/** 처음 넣고 시작하는 돈: 자리 잡은 뒤 순자산의 몫 */
const SEED = 0.1;
/** 순자산이 자리를 잡는 빠르기 (거래일) */
const GROW = 120;

const cache = new Map<string, number>();
/** 출시한 뒤 몇 번째 거래일인가. 첫날이 1이고 그전은 0 */
export function etfDays(day: string): number {
  if (day < ETF_DAY) return 0;
  let n = cache.get(day);
  if (n !== undefined) return n;
  n = 1;
  for (let d = parseYmd(ETF_DAY); ymdKey(d) < day; ) {
    d = addDays(d, 1);
    if (isTradingDay(d)) n++;
    cache.set(ymdKey(d), n);
  }
  cache.set(day, n);
  return n;
}

/** 순자산이 얼마나 찼나 (자리 잡은 뒤 = 1). done = 거래를 마친 날 수 */
export const etfSize = (done: number): number => SEED + (1 - SEED) * (1 - Math.exp(-done / GROW));

/** 거래가 얼마나 붙었나 (자리 잡은 뒤 = 1). 첫 며칠은 구경하러 온 사람으로 붐빈다. n = 며칠째인가 */
const etfBusy = (n: number): number => (n < 1 ? 0 : 0.15 + 0.85 * (1 - Math.exp(-(n - 1) / GROW)) + 0.35 * Math.exp(-(n - 1) / 3));

/** 거래대금의 크기. 자리를 잡으면 ETF를 모두 더해 주식 거래대금의 3분의 1쯤 된다 (미국 시장의 ETF 비중 어림) */
const TRADE = 0.3;

/** 시장 거래대금 가운데 이 ETF의 몫. usual = 평소 시장의 하루 거래대금 */
export function etfShare(seed: number, e: EtfDef, day: string, usual: number): number {
  const rng = Rng.of(seed, strKey('etf-vol'), strKey(e.ticker), strKey(day));
  return ((TRADE * e.aumT * 1e12 * e.turn) / usual) * (e.since < ETF_DAY ? 1 : etfBusy(etfDays(day))) * Math.exp(0.22 * rng.normal());
}

/** 그날 몫이 평소의 몇 배인가 (하루하루의 들쭉날쭉함과 출시 초기의 관심) */
export const etfHeat = (seed: number, e: EtfDef, day: string, usual: number): number => etfShare(seed, e, day, usual) / ((TRADE * e.aumT * 1e12 * e.turn) / usual);

/** 평소 시장의 하루 거래대금: 과거 차트의 마지막 석 달 평균 */
export function usualValue(volume: ArrayLike<number>): number {
  const n = Math.min(63, volume.length);
  let sum = 0;
  for (let k = volume.length - n; k < volume.length; k++) sum += volume[k];
  return sum / n;
}

/** 배수 ETF가 하루 등락 r을 따라 마감 전에 사고팔아야 하는 돈 = 배수 × (배수 − 1) × 순자산 × r. 오른 날은 사고 내린 날은 판다 */
export const hedge = (e: EtfDef): number => e.lev * (e.lev - 1) * e.aumT * 1e12;
