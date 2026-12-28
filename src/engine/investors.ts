// 투자자별(외국인·기관·개인) 순매수. 시장 탭의 "투자자별 매매 순위"가 쓴다.
// 5분봉의 거래대금과 등락, 시드로 정해지는 그날의 성향에서 만든다. 보여 주기만 하고 시장 계산에는 쓰지 않는다.
// 외국인 = NUCA 밖에 본거지를 둔 투자자 (와칸다·유럽·일본·행성간 공화국의 국부펀드·연기금·은행). 기관은 NUCA 안의 기관만 센다.
// 산 만큼 누군가 팔았으므로 세 투자자의 합은 늘 0이다.
import { Rng, hash32, strKey } from './rng';

export type Investor = 'foreign' | 'inst' | 'retail';
export const INVESTORS: { k: Investor; label: string; about: string }[] = [
  { k: 'foreign', label: '외국인', about: '와칸다·유럽·일본·행성간 공화국처럼 NUCA 밖에 본거지를 둔 투자자예요.' },
  { k: 'inst', label: '기관', about: 'NUCA의 연기금·운용사·은행이에요.' },
  { k: 'retail', label: '개인', about: '직접 사고파는 NUCA 시민이에요.' },
];

export interface InvestorBoard {
  /** 집계한 거래일 (뉴욕 날짜) */
  day: string;
  /** 이 시각까지의 거래를 더했다 (ms) */
  asOf: number;
  /** 종목별 순매수 금액 (NUD, 음수 = 순매도) */
  rows: ({ ticker: string } & Record<Investor, number>)[];
}

/** 집계 간격 */
export const INVESTOR_STEP = 10 * 60_000;

export interface FlowBar {
  /** 봉 시작 (UTC 초) */
  time: number;
  open: number;
  close: number;
  volume: number;
}

const KEY = strKey('investors');
/** 5분 등락이 이만큼이면 추세를 따르는 매매가 거의 최대가 된다 */
const MOVE = 0.004;

/** 한 종목의 하루 순매수. bars는 그 거래일의 끝난 5분봉 */
export function investorNet(seed: number, ticker: string, day: string, bars: FlowBar[]): Record<Investor, number> {
  const tk = strKey(ticker);
  const mood = new Rng(hash32(seed, KEY, tk, strKey(day)));
  // 그날 내내 이어지는 성향: 거래대금의 몇 %를 사거나 파는지
  const lean = { foreign: mood.normal() * 0.05, inst: mood.normal() * 0.045 };
  let foreign = 0;
  let inst = 0;
  for (const b of bars) {
    const value = b.volume * b.close;
    if (!(value > 0) || !(b.open > 0)) continue;
    // 외국인과 기관은 오를 때 사는 편이고, 개인은 그 반대편에 선다
    const trend = Math.tanh((b.close / b.open - 1) / MOVE);
    const r = new Rng(hash32(seed, KEY, tk, b.time));
    foreign += value * (lean.foreign + trend * 0.09 + r.normal() * 0.05);
    inst += value * (lean.inst + trend * 0.07 + r.normal() * 0.05);
  }
  return { foreign, inst, retail: -(foreign + inst) };
}
