// 종목과 ETF를 가리지 않고 이름과 시세를 찾는다
import { ALL_COMPANIES, ALL_INDEX, TICKER_INDEX } from '../engine/data/companies';
import { ETF_INDEX, etfOf, offerOf } from '../engine/data/etfs';
import { ETF_LAUNCH } from '../engine/etfPlan';
import type { Snapshot } from '../engine/engine';

/** 종목·ETF 시세에 모두 있는 값 */
export interface AnyQuote {
  ticker: string;
  price: number;
  prev: number;
  chgPct: number;
  volume: number;
  value: number;
  halted: boolean;
}

/** 시세가 있는 종목이나 ETF인가 */
export const isQuoted = (t: string): boolean => t in TICKER_INDEX || t in ETF_INDEX;
export const quoteOf = (snap: Snapshot, t: string): AnyQuote | undefined => (t in ETF_INDEX ? snap.etfs[ETF_INDEX[t]] : snap.quotes[TICKER_INDEX[t]]);
/** 아직 거래를 시작하지 않은 ETF. 시세 자리에 출시일을 보여 준다 */
export const isSoon = (t: string, now: number): boolean => offerOf(t) !== undefined && now < ETF_LAUNCH;
export const SOON = '1월 4일 출시';
export const nameOf = (t: string): string => etfOf(t)?.name ?? ALL_COMPANIES[ALL_INDEX[t]]?.name ?? t;
