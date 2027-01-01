// 여러 회사가 같이 쓰는 기사를 낼 만한 상황인가. 자사주·공매도·청문회처럼 어느 회사에나 있는 일은 문장이 비슷할 수밖에 없으므로,
// 그 회사에 실제로 그럴 일이 있었을 때만 낸다. 까닭은 회사별 장부(ledger.ts)와 최근 주가에서 찾는다.
// 리콜·화재·파업·장애처럼 제품과 현장에 따라 달라지는 일은 공용 기사로 내지 않는다. 회사마다 own/에 따로 있다.
import { DAY } from '../calendar';
import { COMPANIES } from '../data/companies';
import { GENERIC_COMPANY, type CompanyTemplate } from '../data/newsTemplates';
import { fits } from '../data/companyTraits';
import type { MarketState } from '../types';

interface Situation {
  /** 최근 2주 평균보다 주가가 얼마나 높은가 (로그) */
  run: number;
  /** 최근 30일에 나빠진 일·좋아진 일 */
  bad: number;
  good: number;
  /** n일 안에 이런 사안이 있었는가 */
  had: (days: number, ...kinds: string[]) => boolean;
  /** 시가총액 (조 NUD) */
  cap: number;
}

const WHEN: [string, (x: Situation) => boolean][] = [
  // 주가가 내려와 있을 때 산다
  ['자사주', (x) => x.run < -0.03],
  ['신용등급 전망', (x) => x.good >= 2 && x.bad === 0],
  // 일이 안 풀리는 회사를 노린다
  ['고담 이벤트', (x) => x.run < -0.03 || x.bad >= 2],
  // 많이 오른 회사를 노린다
  ['공매도 보고서', (x) => x.run > 0.05],
  ['돌연 사임', (x) => x.bad >= 2 || x.had(45, 'feud', 'penalty')],
  ['NSEC', (x) => x.had(60, 'short', 'scandal', 'probe')],
  // 새로 짓거나 늘리는 데 돈이 든다
  ['유상증자', (x) => x.had(45, 'expand', 'busy', 'merge') && x.cap < 8],
  ['신용등급 강등', (x) => x.bad >= 2 && x.run < 0],
  ['청문회 소환', (x) => x.had(21, 'accident', 'scandal', 'leak', 'ai', 'escape', 'recall', 'attack', 'mystery', 'protest')],
];

const whenOf = new Map<CompanyTemplate, (x: Situation) => boolean>();
for (const t of GENERIC_COMPANY) {
  const w = WHEN.find(([k]) => t.h.includes(k));
  if (w) whenOf.set(t, w[1]);
}
/** OWN_FROM 뒤에도 쓰는 공용 기사 */
export const SHARED: readonly CompanyTemplate[] = [...whenOf.keys()];

const meanOf = (s: 1 | -1) => {
  const xs = SHARED.filter((t) => t.sign === s);
  return xs.reduce((a, t) => a + (t.mag[0] + t.mag[1]) / 2, 0) / xs.length;
};
/** 공용 기사의 평균 기대 충격 (좋은 기사, 나쁜 기사) */
export const SHARED_MEAN = { 1: meanOf(1), [-1]: meanOf(-1) } as Record<1 | -1, number>;

/** 지금 이 회사에 쓸 만한 공용 기사 */
export function sharedFor(state: MarketState, i: number, sign: 1 | -1, time: number): CompanyTemplate[] {
  const c = COMPANIES[i];
  const st = state.stocks[i];
  const list = (state.ledger?.by[c.ticker] ?? []).filter((x) => !x.wide && x.last <= time);
  const recent = list.filter((x) => time - x.last < 30 * DAY);
  const x: Situation = {
    run: st.lnP - (st.lnAvg ?? st.lnP),
    bad: recent.filter((q) => q.s < 0).length,
    good: recent.filter((q) => q.s > 0).length,
    had: (days, ...kinds) => list.some((q) => time - q.last < days * DAY && (kinds.includes(q.k) || (!!q.k2 && kinds.includes(q.k2)))),
    cap: c.capT,
  };
  return SHARED.filter((t) => t.sign === sign && fits(c.ticker, t.need, t.avoid) && whenOf.get(t)!(x));
}
