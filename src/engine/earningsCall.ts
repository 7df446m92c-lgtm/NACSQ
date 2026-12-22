// 실적 발표 → 첫 반응 → 컨퍼런스콜(어닝콜) → 두 번째 반응.
//
// 현실 순서 (미국 상장사 기준):
//  1) 보도자료로 다음 분기 가이던스와 분기 숫자(매출·EPS·부문별 매출)를 먼저 낸다. 장 마감 뒤(AMC)는 16:05 무렵, 장 시작 전(BMO)은 07:00 무렵(뉴욕).
//  2) 시간외·장전 거래가 헤드라인 숫자에 먼저 반응한다.
//  3) 30~90분 뒤 컨퍼런스콜. 운영자 안내 → IR 면책 문구 → CEO 발표 → CFO 숫자·연간 전망(15~20분) → 애널리스트 질의응답(30~40분).
//  4) 주가는 콜에서 다시 움직인다. 연간 전망과 투자 계획이 헤드라인보다 무겁고, 질의응답에서 경영진이 얼버무리거나
//     자신 있게 답하는 말투(톤)도 그 뒤 주가를 설명한다는 연구가 많다(Price 외 2012, Matsumoto 외 2011, Zeckhauser 외 2015).
//     그래서 숫자는 좋았는데 연간 전망이 약해 시간외 상승분을 다 토해 내거나(반전), 숫자는 아쉬웠는데 콜에서 반등하는 일이 흔하다.
//
// 이 파일은 (시드, 일정)만으로 정해지는 순수 함수다. 엔진은 같은 계획으로 가격을 움직이고, 화면은 같은 계획으로 콜 원문을 다시 그린다(earningsScript.ts).
// 세 번의 가격 충격(발표·연간 전망·질의응답)을 더하면 이전과 같은 실적 충격 하나가 되도록 나눠서, 장기 보정(연 수익률·변동성)은 그대로다.

import { COMPANIES, TICKER_INDEX } from './data/companies';
import { eventRng, type CalEvent } from './events';

const MIN = 60_000;

/** 콜이 주가를 어떻게 바꾸나 */
export type CallScenario = 'extend' | 'hold' | 'fade' | 'reverse';
export const SCENARIO_LABEL: Record<CallScenario, string> = {
  extend: '콜에서 폭 확대',
  hold: '첫 반응 유지',
  fade: '콜에서 일부 반납',
  reverse: '콜에서 방향 반전',
};

export interface EarnPlan {
  /** 총 로그 충격 (발표 + 연간 전망 + 질의응답) */
  A: number;
  /** 숫자·다음 분기 가이던스 발표 직후 반응 */
  A1: number;
  /** 콜에서 CFO가 밝힌 연간 전망 */
  A2g: number;
  /** 질의응답 톤 */
  A2q: number;
  scenario: CallScenario;
  /** 헤드라인 숫자 서프라이즈 (z 단위, 발표 반응 기준) */
  zHead: number;
  /** 다음 분기 매출 가이던스 중간값의 컨센서스 대비 % (숫자와 함께 발표) */
  guidePct: number;
  /** 콜에서 밝히는 연간 전망: 1 상향, 0 유지, -1 하향 */
  annual: 1 | 0 | -1;
  /** 질의응답 톤 -1(방어적) ~ 1(자신감) */
  tone: number;
  callStart: number;
  guideAt: number;
  qaAt: number;
  callEnd: number;
  sig: number;
}

/** 실적 반응 크기 (종목 변동성에 맞춰) */
export function earnSigma(i: number): number {
  return 0.07 * Math.pow(COMPANIES[i].idio / 0.25, 0.7);
}

const clampA = (a: number) => Math.max(-0.42, Math.min(0.48, a));

export function earningsPlan(seed: number, ev: CalEvent): EarnPlan {
  const i = TICKER_INDEX[ev.tickers[0]];
  const r = eventRng(seed, ev.id);
  let z = r.t4();
  // 가끔 시장이 전혀 예상 못한 수치 (어닝 서프라이즈·쇼크)
  if (r.chance(0.05)) z *= 1.8;
  const sig = earnSigma(i);
  // 로그 충격의 볼록성 보정 (충격이 커져도 장기 평균 수익률은 그대로)
  const A = clampA(z * sig) - 0.5 * sig * sig * 1.11;
  // 콜 시나리오. 현실에서 시간외 첫 방향이 콜 뒤에 뒤집히는 일은 다섯 번에 한 번꼴
  const scenario = r.weighted<CallScenario>(['extend', 'hold', 'fade', 'reverse'], [0.3, 0.26, 0.26, 0.18]);
  let A1: number;
  if (scenario === 'extend') A1 = A * r.range(0.45, 0.7);
  else if (scenario === 'hold') A1 = A * r.range(0.85, 1.1);
  else if (scenario === 'fade') A1 = A * r.range(1.35, 1.9);
  else A1 = -Math.sign(A || 1) * Math.max(Math.abs(A) * r.range(0.4, 0.9), sig * r.range(0.35, 0.8));
  A1 = clampA(A1);
  const A2 = A - A1;
  // 연간 전망이 콜 반응의 대부분, 나머지는 질의응답
  const gShare = r.range(0.55, 0.75);
  const A2g = A2 * gShare;
  const A2q = A2 - A2g;
  const zHead = A1 / sig;
  const zCall = A2 / sig;
  const guidePct = Math.round(Math.max(-14, Math.min(14, zHead * 2 + r.normal() * 0.6)) * 10) / 10;
  const annual: 1 | 0 | -1 = zCall > 0.35 ? 1 : zCall < -0.35 ? -1 : 0;
  const tone = Math.max(-1, Math.min(1, (A2q / sig) * 2.2 + r.normal() * 0.15));
  const callStart = ev.callTime ?? ev.time + (ev.timing === 'BMO' ? 90 : 55) * MIN;
  const guideAt = callStart + r.int(12, 17) * MIN;
  const qaAt = callStart + r.int(27, 36) * MIN;
  const callEnd = callStart + r.int(52, 64) * MIN;
  return { A, A1, A2g, A2q, scenario, zHead, guidePct, annual, tone, callStart, guideAt, qaAt, callEnd, sig };
}

/** 헤드라인 숫자 라벨 */
export function headLabel(z: number): string {
  return z > 2.2 ? '어닝 서프라이즈' : z > 0.6 ? '예상 상회' : z > -0.6 ? '예상 부합' : z > -2.2 ? '예상 하회' : '어닝 쇼크';
}

const pctOf = (a: number) => (Math.exp(a) - 1) * 100;
export const signedPct = (a: number, d = 1) => {
  const v = pctOf(a);
  return `${v >= 0 ? '+' : ''}${v.toFixed(d)}%`;
};
