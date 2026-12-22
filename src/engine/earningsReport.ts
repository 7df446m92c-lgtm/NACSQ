// 실적 발표 숫자와 기사 본문. 줄 모양은 사용자 첨부 마이크론 실적 기사를 따르고, 싣는 항목과 순서는 회사마다 다르다(data/earningsStyle.ts).
// 발표한 숫자는 state.earnHist에 남겨 다음 해 같은 분기의 "전년 동기"가 그대로 이어지고, 이번 가이던스는 다음 분기 시장 예상의 바탕이 된다.

import { COMPANIES, TICKER_INDEX, sharesOf, type SectorCode } from './data/companies';
import { EARN_INFO } from './data/earningsData';
import { EARN_STYLE, lossMargin, quarterIndex, type EarnItem, type EarnStage, type Kpi } from './data/earningsStyle';
import { shortName } from './data/nicknames';
import { earningsPlan, headLabel } from './earningsCall';
import { epsConsensus, eventRng, revenueConsensus, type CalEvent } from './events';
import { Rng, strKey } from './rng';
import type { EarnFig, EarnReport, EarnSeg, MarketState } from './types';

/** 영업비용(판매관리·연구개발) / 매출 */
const OPEX: Record<SectorCode, number> = { SPC: 0.14, RES: 0.1, NRG: 0.11, DEF: 0.13, FIN: 0.16, TEC: 0.23, CIV: 0.12, BIO: 0.25, LAB: 0.26 };
/** 설비투자 / 매출 */
const CAPEX: Record<EarnStage, number> = { steady: 0.06, income: 0.09, growth: 0.13, loss: 0.11, public: 0.05 };
/** 순이익 / 영업이익 */
const NET_OF_OP = 0.78;
const HIST_KEEP = 5;

const r2 = (v: number) => Math.round(v * 100) / 100;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** 'RE26 4Q'에서 k분기 옮긴 이름 */
export function shiftQuarter(q: string, k: number): string {
  const m = /^RE(\d+) (\d)Q$/.exec(q)!;
  const n = Number(m[1]) * 4 + Number(m[2]) - 1 + k;
  return `RE${Math.floor(n / 4)} ${(n % 4) + 1}Q`;
}
/** 이 회사가 다음에 발표할 분기: 막 끝난 분기를 아직 발표하지 않았으면 그 분기, 발표했으면 지금 분기 */
export function nextReportQuarter(state: MarketState, t: string, now: number): string {
  const d = new Date(now - 5 * 3600_000);
  const m = d.getUTCMonth();
  const cur = `RE${d.getUTCFullYear() - 2000} ${Math.floor(m / 3) + 1}Q`;
  const ended = shiftQuarter(cur, -1);
  // 실적 시즌은 분기가 시작되고 두 달 안에 끝난다
  return m % 3 < 2 && state.earnLast?.[t]?.q !== ended ? ended : cur;
}
/** 'RE26 4Q' → 'RE26 4분기' */
export const quarterKo = (q: string) => q.replace('Q', '분기');

/** 다음 발표의 시장 예상 (매출 억 NUD, EPS NUD). 직전 가이던스가 있으면 그쪽을 더 무겁게 본다 */
export function consensusFor(state: MarketState, t: string, q: string): { rev: number; eps: number } {
  const fixed = state.earnCons?.[t];
  if (fixed) return fixed;
  const s = state.stocks[TICKER_INDEX[t]];
  const px = s.prevClose || s.display;
  const rev = revenueConsensus(t, px);
  const eps = epsConsensus(t, px);
  const m = lossMargin(t, q);
  const base = m === null ? eps : r2((rev * 1e8 * m) / sharesOf(COMPANIES[TICKER_INDEX[t]]));
  const g = state.earnGuide?.[t];
  if (!g) return { rev, eps: base };
  return { rev: Math.round(Math.pow(g.rev, 0.8) * Math.pow(rev, 0.2)), eps: r2(g.eps * 0.8 + base * 0.2) };
}

/** 부문 비중. 분기마다 조금씩 달라지고, 같은 분기는 언제 구해도 같다 */
function segShares(t: string, q: string): number[] {
  const r = Rng.of(strKey('earn-seg'), strKey(t), strKey(q));
  const w = EARN_INFO[t].segs.map(([, s]) => s * (1 + 0.05 * r.normal()));
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
}

/** 부문 매출. 반올림한 합이 전체 매출과 같게 마지막 부문에서 맞춘다 */
function split(total: number, shares: number[]): number[] {
  const out = shares.map((s) => r1(total * s));
  out[out.length - 1] = r1(total - out.slice(0, -1).reduce((a, b) => a + b, 0));
  return out;
}

/** 핵심 지표의 그 분기 기준값. 금액(억)은 매출의 배수, %는 %p로 움직인다 */
function kpiBase(k: Kpi, t: string, q: string, rev: number): number {
  const y = quarterIndex(q) / 4;
  const n = Rng.of(strKey('earn-kpi'), strKey(t), strKey(k.name), strKey(q)).normal();
  if (k.unit === '억') return rev * k.base * Math.pow(1 + (k.grow - 5) / 100, y) * (1 + 0.02 * n);
  if (k.unit === '%') return Math.min(99.9, Math.max(0.1, k.base + k.grow * y + k.base * 0.012 * n * (k.base > 90 ? 0.1 : 1)));
  return k.base * Math.pow(1 + k.grow / 100, y) * (1 + 0.025 * n);
}
const kpiRound = (k: Kpi, v: number) => (k.unit === '억' ? Math.round(v) : k.unit === '%' || k.unit === '배' ? (k.base < 10 ? r2(v) : r1(v)) : Math.max(1, Math.round(v)));

export function buildReport(state: MarketState, ev: CalEvent): EarnReport {
  const t = ev.tickers[0];
  const c = COMPANIES[TICKER_INDEX[t]];
  const st = EARN_STYLE[t];
  const q = ev.quarter!;
  const p = earningsPlan(state.seed, ev);
  const cons = consensusFor(state, t, q);
  const shares = sharesOf(c);
  const opexPct = st.opex ?? OPEX[c.sector];
  const capexPct = CAPEX[st.stage];
  const loss = st.stage === 'loss';
  const minEps = (v: number) => (loss ? r2(v) : Math.max(0.01, r2(v)));

  const fig = (label: string, rev: number, eps: number, opexMul: number, cashMul: number, capMul: number, k: number[]): EarnFig => {
    // 적자면 세금이 없고 이자가 더해져 영업손실이 순손실보다 조금 작다
    const op = r1(((eps * shares) / 1e8) * (eps >= 0 ? 1 / NET_OF_OP : 0.95));
    const opex = r1(rev * opexPct * opexMul);
    const ocf = loss ? op + rev * 0.06 * cashMul : op * cashMul;
    return { q: label, rev, eps, op, opex, gm: r1(((op + opex) / rev) * 100), ocf: r1(ocf), capex: r1(rev * capexPct * capMul), k };
  };

  // 이번 분기. EPS는 대개 예상을 조금 넘고, 첫 반응(zHead)은 얼마나 넘었는지에 비례한다
  const r = eventRng(state.seed, ev.id, 11);
  const epsSurp = 3 + p.zHead * 9 + r.normal() * 2;
  const revSurp = 0.8 + p.zHead * 2.4 + r.normal() * 0.6;
  const x = eventRng(state.seed, ev.id, 14);
  // 적자나 손익분기 근처에서도 서프라이즈 크기가 말이 되게 매출의 4%를 바닥으로 둔다
  const unit = loss ? Math.max(Math.abs(cons.eps), (cons.rev * 0.04 * 1e8) / shares) : cons.eps;
  const rev = Math.max(1, Math.round(cons.rev * (1 + revSurp / 100)));
  const eps = minEps(cons.eps + (unit * epsSurp) / 100);
  const kCons = st.kpis.map((k) => kpiRound(k, kpiBase(k, t, q, cons.rev)));
  const kAct = st.kpis.map((k, n) => {
    const good = (revSurp * 0.7 + x.normal() * 1.2) * (k.low ? -1 : 1);
    const pctUnit = k.unit === '%';
    const v = kCons[n] * (1 + ((pctUnit ? 0.4 : 1) * good) / 100);
    return kpiRound(k, pctUnit ? Math.min(99.9, k.base > 90 ? kCons[n] + good * 0.05 : v) : v);
  });
  const cur = fig(q, rev, eps, (cons.rev / rev) * (1 + 0.03 * x.normal()), x.range(0.85, 1.1), x.range(0.9, 1.1), kAct);
  const consFig = fig(q, cons.rev, cons.eps, 1, 0.95, 1, kCons);

  // 전년 동기·직전 분기: 발표한 기록이 있으면 그 숫자, 없으면 성장률로 거꾸로 잡는다
  const hist = state.earnHist?.[t] ?? [];
  const past = (n: number): EarnFig => {
    const label = shiftQuarter(q, -n);
    const known = hist.find((h) => h.q === label);
    if (known) return known;
    const h = Rng.of(strKey('earn-past'), strKey(t), strKey(label));
    const back = Math.pow(1 + c.growth, -n / 4);
    const prevRev = Math.max(1, Math.round(cons.rev * back * (1 + 0.025 * h.normal())));
    const m = lossMargin(t, label);
    const e = (m === null ? cons.eps * back : (prevRev * 1e8 * m) / shares) * (1 + 0.06 * h.normal());
    return fig(label, prevRev, minEps(e), 1 + 0.03 * h.normal(), h.range(0.85, 1.1), h.range(0.9, 1.1), st.kpis.map((k) => kpiRound(k, kpiBase(k, t, label, prevRev))));
  };
  const yoy = past(4);
  const prev = past(1);

  // 부문: 전체 서프라이즈를 부문마다 다르게 나눠 가진다
  const act = split(cur.rev, segShares(t, q));
  const old = split(yoy.rev, segShares(t, yoy.q));
  const exp = split(
    cons.rev,
    (() => {
      const w = segShares(t, q).map((s) => s * (1 + 0.035 * x.normal()));
      const sum = w.reduce((a, b) => a + b, 0);
      return w.map((v) => v / sum);
    })(),
  );
  const segs: EarnSeg[] = EARN_INFO[t].segs.map(([name], n) => ({ name, rev: act[n], yoy: old[n], cons: exp[n] }));

  // 다음 분기 전망 (중간값이 시장 예상보다 guidePct% 높다). 가이던스를 내지 않는 회사도 다음 시장 예상의 바탕으로 쓴다
  const nq = shiftQuarter(q, 1);
  const step = Math.pow(1 + c.growth, 0.25);
  const nRev = Math.max(1, Math.round(cons.rev * step * (1 + revSurp / 300)));
  const nm = lossMargin(t, nq);
  const nEps = minEps((nm === null ? cons.eps * step : (nRev * 1e8 * nm) / shares) + (unit * epsSurp) / 300);
  const mid = nRev * (1 + p.guidePct / 100);
  const midEps = nEps + (unit * p.guidePct * 1.5) / 100;
  const pm = Math.max(1, Math.round(mid * 0.022));
  const pmEps = Math.max(0.01, r2(unit * 0.025));
  const consGm = r1((consFig.gm + cur.gm) / 2);
  const guide = {
    q: nq,
    rev: [Math.max(1, Math.round(mid - pm)), Math.round(mid + pm)] as [number, number],
    eps: [minEps(midEps - pmEps), r2(midEps + pmEps)] as [number, number],
    gm: r1(consGm + p.guidePct * 0.15),
    consRev: nRev,
    consEps: nEps,
    consGm,
    k: st.kpis.map((k) => kpiRound(k, kpiBase(k, t, nq, nRev))),
  };

  // 주주환원: 자사주를 사는 회사만, 배당을 주는 회사만
  const more = st.buyback && st.ret !== 'offset' && p.zHead > -0.5 && x.chance(0.45) ? Math.max(1, Math.round((cur.ocf * x.range(0.8, 2.2)) / 10) * 10) : 0;
  // 성장주는 방식에 따라 다르다: flex는 투자가 계획보다 몰린 분기에 멈추고, lumpy는 사는 분기에 크게 산다
  const buys =
    st.ret === 'flex' ? cur.capex <= consFig.capex * 1.03 : st.ret === 'lumpy' ? x.chance(0.6) : st.ret === 'offset' ? true : p.zHead > -1.5 || x.chance(0.5);
  const [lo, hi] = st.ret === 'lumpy' ? [0.45, 1] : st.ret === 'offset' ? [0.06, 0.14] : [0.12, 0.3];
  const bought = st.buyback && buys ? Math.max(1, Math.round(cur.ocf * x.range(lo, hi))) : 0;
  // 쉬는 분기에 한도만 늘리면 앞뒤가 안 맞는다
  const buyback = st.ret && !bought ? 0 : more;
  const last = state.earnLast?.[t];
  const rep: EarnReport = { q, t, cur, yoy, prev, cons: consFig, segs, guide, buyback, bought };
  const s = state.stocks[TICKER_INDEX[t]];
  if (st.ret === 'special' && q.endsWith('4Q') && cur.eps >= consFig.eps && x.chance(0.5)) rep.special = Math.max(0.01, r2((s.prevClose || s.display) * x.range(0.01, 0.02)));
  if (st.dividend) {
    const before = last?.dps?.[0] ?? Math.max(0.01, r2(((s.prevClose || s.display) * st.dividend) / (st.ret === 'semi' ? 2 : 4)));
    // 배당은 한 해에 한 번, 4분기 발표 때만 올린다
    const raise = q.endsWith('4Q') && p.zHead > -0.5 ? Math.max(0.01, r2(before * (0.02 + c.growth * 0.5))) : 0;
    rep.dps = [r2(before + raise), before];
    if (st.ret === 'semi') rep.half = /[24]Q$/.test(q) ? 'pay' : 'skip';
  }
  if (loss) {
    const flow = cur.ocf - cur.capex;
    const start = last?.cash?.have ?? cur.rev * 1.9;
    // 1년 치 현금이 안 남으면 돈을 빌려 온다
    const raised = flow < 0 && start + flow < -flow * 4 ? Math.max(10, Math.round((-flow * 5) / 10) * 10) : 0;
    const have = r1(Math.max(1, start + flow + raised));
    rep.cash = { have, raised, months: flow < 0 ? Math.round((have / -flow) * 3) : 0 };
  }
  return rep;
}

/** 발표 숫자를 상태에 남긴다 */
export function recordReport(state: MarketState, rep: EarnReport): void {
  const h = ((state.earnHist ??= {})[rep.t] ??= []);
  h.push(rep.cur);
  if (h.length > HIST_KEEP) h.splice(0, h.length - HIST_KEEP);
  (state.earnGuide ??= {})[rep.t] = { rev: (rep.guide.rev[0] + rep.guide.rev[1]) / 2, eps: (rep.guide.eps[0] + rep.guide.eps[1]) / 2 };
  (state.earnLast ??= {})[rep.t] = rep;
  if (state.earnCons) delete state.earnCons[rep.t];
}

// ── 글로 쓰기 ──

const nf = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

/** 억 NUD 값을 "636억 1,000만 NUD"처럼. 1,000억이 넘으면 억까지만 쓴다 */
export function amount(v: number): string {
  if (v < 0) return `-${amount(-v)}`;
  if (Math.round(v) >= 10_000) {
    const eok = Math.round(v);
    const rest = eok % 10_000;
    return `${nf(Math.floor(eok / 10_000))}조${rest ? ` ${nf(rest)}억` : ''} NUD`;
  }
  if (v >= 1000) return `${nf(Math.round(v))}억 NUD`;
  const man = Math.round(v * 10) * 1000;
  const eok = Math.floor(man / 10_000);
  const rest = man % 10_000;
  return `${[eok ? `${nf(eok)}억` : '', rest ? `${nf(rest)}만` : ''].filter(Boolean).join(' ') || '0'} NUD`;
}
/** "665억~695억 NUD" */
const range = ([a, b]: [number, number]) => `${amount(a).replace(' NUD', '')}~${amount(b)}`;
const pct = (v: number) => `${v.toFixed(1).replace(/\.0$/, '')}%`;
export const epsText = (v: number) => `${nf(v, 2)} NUD`;
export const opMargin = (f: EarnFig) => r1((f.op / f.rev) * 100);
export const change = (a: number, b: number) => (a / b - 1) * 100;
const signedInt = (v: number) => `${Math.round(v) > 0 ? '+' : ''}${Math.round(v)}%`;

export interface ReportSection {
  title: string;
  lines: string[];
}

/** 핵심 지표 값 ("214곳", "2.4%", "5조 7,000억 NUD") */
export function kpiText(k: Kpi, v: number): string {
  if (k.unit === '억') return amount(v);
  const pctUnit = k.unit === '%';
  return `${pctUnit || k.unit === '배' ? v.toFixed(k.base < 10 ? 2 : 1) : nf(v)}${pctUnit ? '%' : k.unit}`;
}

const ITEM: Record<EarnItem, (r: EarnReport, growth: boolean) => string> = {
  eps: ({ cur, yoy, cons }) => `조정 EPS: ${epsText(cur.eps)} (전년 동기: ${epsText(yoy.eps)}, 예상: ${epsText(cons.eps)})`,
  // 성장 단계 회사는 매출 증가율을 앞세운다
  rev: ({ cur, yoy, cons }, growth) => `조정 매출: ${amount(cur.rev)} (${growth ? `전년 대비 ${signedInt(change(cur.rev, yoy.rev))}` : `전년 동기: ${amount(yoy.rev)}`}, 예상: ${amount(cons.rev)})`,
  gm: ({ cur, yoy, cons }) => `조정 매출총이익률: ${pct(cur.gm)} (전년 동기: ${pct(yoy.gm)}, 예상: ${pct(cons.gm)})`,
  op: ({ cur, yoy, cons }) => `조정 ${cur.op < 0 ? '영업손익' : '영업이익'}: ${amount(cur.op)} (전년 동기: ${amount(yoy.op)}, 예상: ${amount(cons.op)})`,
  opm: ({ cur, yoy, cons }) => `조정 영업이익률: ${pct(opMargin(cur))} (전년 동기: ${pct(opMargin(yoy))}, 예상: ${pct(opMargin(cons))})`,
  opex: ({ cur, yoy, cons }) => `조정 영업비용: ${amount(cur.opex)} (전년 대비 ${signedInt(change(cur.opex, yoy.opex))}, 예상: ${amount(cons.opex)})`,
  ocf: ({ cur, yoy, cons }) => `영업현금흐름: ${amount(cur.ocf)} (전년 동기: ${amount(yoy.ocf)}, 예상: ${amount(cons.ocf)})`,
  fcf: ({ cur, yoy, cons }) => `잉여현금흐름: ${amount(fcf(cur))} (전년 동기: ${amount(fcf(yoy))}, 예상: ${amount(fcf(cons))})`,
  capex: ({ cur, yoy, cons }) => `설비투자: ${amount(cur.capex)} (전년 동기: ${amount(yoy.capex)}, 예상: ${amount(cons.capex)})`,
};
export const fcf = (f: EarnFig) => r1(f.ocf - f.capex);
const opOf = (t: string, eps: number) => r1(((eps * sharesOf(COMPANIES[TICKER_INDEX[t]])) / 1e8) * (eps >= 0 ? 1 / NET_OF_OP : 0.95));
/** 가이던스 영업이익 범위 */
export const guideOp = (r: EarnReport): [number, number] => [opOf(r.t, r.guide.eps[0]), opOf(r.t, r.guide.eps[1])];
/** 가이던스 핵심 지표 범위 (첫 번째 지표) */
export function guideKpi(r: EarnReport): [number, number] {
  const m = r.guide.k[0] * (1 + (change((r.guide.rev[0] + r.guide.rev[1]) / 2, r.guide.consRev) * 0.7) / 100);
  return [Math.round(m * 0.98), Math.round(m * 1.02)];
}

function guideLines(rep: EarnReport): string[] {
  const { guide: g, t } = rep;
  const st = EARN_STYLE[t];
  const rev = `조정 매출: ${range(g.rev)} (예상: ${amount(g.consRev)})`;
  switch (st.guide) {
    case 'full':
      return [`조정 EPS: ${nf(g.eps[0], 2)}~${epsText(g.eps[1])} (예상: ${epsText(g.consEps)})`, rev, `조정 매출총이익률: 약 ${pct(g.gm)} (예상: ${pct(g.consGm)})`];
    case 'op': {
      const op = guideOp(rep);
      return [rev, `조정 ${op[0] < 0 ? '영업손익' : '영업이익'}: ${range(op)} (예상: ${amount(opOf(t, g.consEps))})`];
    }
    case 'kpi': {
      const k = st.kpis[0];
      const [a, b] = guideKpi(rep);
      return [`${k.name}: ${nf(a)}~${kpiText(k, b)} (예상: ${kpiText(k, g.k[0])})`, rev];
    }
    case 'rev':
      return [rev];
    default:
      return [];
  }
}

function returnLines(rep: EarnReport): string[] {
  const out: string[] = [];
  const st = EARN_STYLE[rep.t];
  const [every, last] = rep.half ? ['반기 배당', '직전 반기'] : ['분기 배당', '직전 분기'];
  if (rep.dps && rep.half !== 'skip') out.push(rep.dps[0] > rep.dps[1] ? `${every}을 주당 ${epsText(rep.dps[1])}에서 ${epsText(rep.dps[0])}로 인상` : `${every} 주당 ${epsText(rep.dps[0])} (${last}와 동일)`);
  if (rep.special) out.push(`특별배당 주당 ${epsText(rep.special)} (1회성)`);
  if (rep.buyback) out.push(`기존 자사주 매입 프로그램 규모를 ${amount(rep.buyback)} 추가 확대`);
  if (rep.bought) out.push(`이번 분기 자사주 ${amount(rep.bought)} 매입${st.ret === 'offset' ? ' (직원 주식 보상으로 늘어난 주식 상쇄)' : ''}`);
  else if (st.ret === 'flex' || st.ret === 'lumpy') out.push('이번 분기 자사주 매입 없음');
  return out;
}

function cashLines(rep: EarnReport): string[] {
  const c = rep.cash;
  if (!c) return [];
  const out = [`현금 및 현금성 자산: ${amount(c.have)}`];
  if (c.raised) out.push(`이번 분기 장기 차입으로 ${amount(c.raised)} 조달`);
  out.push(c.months ? `지금 속도로 약 ${c.months}개월 운영할 수 있는 규모` : '이번 분기 잉여현금흐름 흑자');
  return out;
}

/**
 * 실적 발표 기사 본문. 줄 모양은 사용자가 준 사진을 따르고,
 * 어떤 묶음을 어떤 순서로 싣는지는 회사 성격(data/earningsStyle.ts)이 정한다. 내용이 없는 묶음은 빠진다
 */
export function reportSections(rep: EarnReport): ReportSection[] {
  const st = EARN_STYLE[rep.t];
  const growth = st.stage === 'growth' || st.stage === 'loss';
  const make: Record<(typeof st.blocks)[number], () => ReportSection> = {
    guide: () => ({ title: `${quarterKo(rep.guide.q)} 가이던스`, lines: guideLines(rep) }),
    result: () => ({ title: `${quarterKo(rep.q)} 실적`, lines: st.items.map((i) => ITEM[i](rep, growth)) }),
    kpi: () => ({ title: '핵심 지표', lines: st.kpis.map((k, n) => `${k.name}: ${kpiText(k, rep.cur.k[n])} (전년 동기: ${kpiText(k, rep.yoy.k[n])}, 예상: ${kpiText(k, rep.cons.k[n])})`) }),
    segs: () => ({ title: '부문별 매출', lines: rep.segs.map((s) => `${s.name}: ${amount(s.rev)} (전년 동기: ${amount(s.yoy)}, 예상: ${amount(s.cons)})`) }),
    return: () => ({ title: '주주환원', lines: returnLines(rep) }),
    invest: () => ({ title: '투자', lines: [`설비투자: ${amount(rep.cur.capex)} (전년 동기: ${amount(rep.yoy.capex)})`] }),
    cash: () => ({ title: '현금', lines: cashLines(rep) }),
  };
  return st.blocks.map((b) => make[b]()).filter((s) => s.lines.length > 0);
}

export function reportHeadline(rep: EarnReport): string {
  const c = COMPANIES[TICKER_INDEX[rep.t]];
  return `${shortName(rep.t, c.name)} - ${quarterKo(rep.q)} 실적발표`;
}

/** 목록에 보이는 한 줄 요약 */
export function reportSummary(rep: EarnReport, zHead: number): string {
  return `${headLabel(zHead)}. 조정 EPS ${epsText(rep.cur.eps)} (예상 ${epsText(rep.cons.eps)}), 조정 매출 ${amount(rep.cur.rev)} (예상 ${amount(rep.cons.rev)}).${EARN_STYLE[rep.t].guide === 'none' ? '' : ` ${quarterKo(rep.guide.q)} 매출 가이던스 ${range(rep.guide.rev)} (예상 ${amount(rep.guide.consRev)}).`}`;
}
