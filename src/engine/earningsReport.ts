// 실적 발표 숫자와 기사 본문. 줄 모양은 사용자 첨부 마이크론 실적 기사를 따르고, 싣는 항목과 순서는 회사마다 다르다(data/earningsStyle.ts).
// 발표한 숫자는 state.earnHist에 남겨 다음 해 같은 분기의 "전년 동기"가 그대로 이어지고, 이번 가이던스는 다음 분기 시장 예상의 바탕이 된다.

import { ALL_COMPANIES, ALL_INDEX, sharesOf, type SectorCode } from './data/companies';
import { EARN_INFO } from './data/earningsData';
import { EARN_STYLE, type GuideKind, lossMargin, quarterIndex, type EarnItem, type EarnStage, type Kpi } from './data/earningsStyle';
import { shortName } from './data/nicknames';
import { earnSigma, earningsPlan, headLabel } from './earningsCall';
import { epsConsensus, eventRng, revenueConsensus, type CalEvent } from './events';
import { closeLedger, earnIssues, shortHead, sizeIssues } from './ledger';
import { Rng, strKey } from './rng';
import type { EarnFig, EarnIssue, EarnReport, EarnSeg, MarketState } from './types';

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
  const s = state.stocks[ALL_INDEX[t]];
  const px = s ? s.prevClose || s.display : ALL_COMPANIES[ALL_INDEX[t]].price;
  const rev = revenueConsensus(t, px);
  const eps = epsConsensus(t, px);
  const m = lossMargin(t, q);
  const base = m === null ? eps : r2((rev * 1e8 * m) / sharesOf(ALL_COMPANIES[ALL_INDEX[t]]));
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
  const c = ALL_COMPANIES[ALL_INDEX[t]];
  const st = EARN_STYLE[t];
  const q = ev.quarter!;
  const { issues, tilt } = earnIssues(state, t, q, ev.time, earnSigma(ALL_INDEX[t]));
  const p = earningsPlan(state.seed, ev, tilt);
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
  const epsSurp = 3 + p.zNum * 9 + r.normal() * 2;
  const revSurp = 0.8 + p.zNum * 2.4 + r.normal() * 0.6;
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
  // 가이던스를 내는 방식도 결과에 따라 달라진다: 앞이 안 보이면 범위를 넓히거나 아예 내지 않는다
  const o = eventRng(state.seed, ev.id, 16);
  const last = state.earnLast?.[t];
  const gm0 = p.zGuide;
  const guideMode: NonNullable<EarnReport['guideMode']> =
    st.guide === 'none'
      ? p.zHead > 1.4 && o.chance(0.4)
        ? 'first'
        : 'keep'
      : (gm0 < -1.4 && p.annual <= 0 && o.chance(0.5)) || (last?.guideMode === 'withdraw' && p.annual <= 0 && gm0 < -0.3)
        ? 'withdraw'
        : gm0 < -0.7
          ? 'wide'
          : gm0 > 1.1 && st.guide === 'rev' && o.chance(0.5)
            ? 'extra'
            : gm0 > 1
              ? 'tight'
              : 'keep';
  const spread = guideMode === 'wide' ? 2 : guideMode === 'tight' ? 0.5 : 1;
  const pm = Math.max(1, Math.round(mid * 0.022 * spread));
  const pmEps = Math.max(0.01, r2(unit * 0.025 * spread));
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

  // ── 주주환원·투자·비용: 회사 방침(EARN_STYLE)이 출발점이고, 이번 결과에 따라 늘리거나 줄이거나 멈춘다 ──
  const H = p.zHead;
  const free = cur.ocf - cur.capex;
  const healthy = cur.eps > 0 && free > 0;
  sizeIssues(issues, t, q, rev);
  const rep: EarnReport = { q, t, at: ev.time, issues, tilt, cur, yoy, prev, cons: consFig, segs, guide, buyback: 0, bought: 0, guideMode };

  // 자사주 프로그램
  const was = last?.program ? last.program === 'on' || last.program === 'new' || last.program === 'resume' : st.buyback;
  if (was) rep.program = (H < -1.5 && o.chance(st.ret === 'offset' ? 0.25 : 0.5)) || (!st.buyback && H < -0.8 && o.chance(0.6)) ? 'stop' : 'on';
  else if (st.buyback) rep.program = H > 0 && healthy && o.chance(0.6) ? 'resume' : 'off';
  else if (healthy && H > 1.7 && o.chance(0.35)) rep.program = 'new';
  if (rep.program === 'on' || rep.program === 'resume' || rep.program === 'new') {
    // 성장주는 방식에 따라 다르다: flex는 투자가 계획보다 몰린 분기에 쉬고, lumpy는 사는 분기에 크게 산다
    const buys = rep.program !== 'on' ? rep.program === 'resume' : st.ret === 'flex' ? cur.capex <= consFig.capex * 1.03 : st.ret === 'lumpy' ? x.chance(H > 0 ? 0.75 : 0.45) : true;
    const [lo, hi] = st.ret === 'lumpy' ? [0.45, 0.9] : st.ret === 'offset' ? [0.06, 0.14] : [0.12, 0.3];
    // 결과가 좋을수록 많이 산다
    const pace = Math.max(0.35, Math.min(2.2, 1 + 0.35 * H));
    if (buys) rep.bought = Math.max(1, Math.round(cur.ocf * x.range(lo, hi) * pace));
    // 한도 확대: 좋은 분기에, 또는 크게 부진한 분기에 주주를 달래려고
    const add = st.ret !== 'offset' && rep.bought > 0 && ((H > 0.3 && o.chance(0.3 + 0.12 * H)) || (H < -1.2 && o.chance(0.25)));
    if (rep.program === 'new' || add) rep.buyback = Math.max(10, Math.round((cur.ocf * x.range(0.8, 1.6) * Math.max(1, pace)) / 10) * 10);
  }

  const s = state.stocks[ALL_INDEX[t]];
  const px = s ? s.prevClose || s.display : ALL_COMPANIES[ALL_INDEX[t]].price;
  if (st.dividend) {
    const usual = Math.max(0.01, r2((px * st.dividend) / (st.ret === 'semi' ? 2 : 4)));
    const before = last?.dps?.[0] ?? usual;
    if (st.ret === 'semi') rep.half = /[24]Q$/.test(q) ? 'pay' : 'skip';
    let next = before;
    const income = st.stage === 'income';
    if (rep.half === 'skip') next = before;
    else if (before > 0 && H < -2.4 && o.chance(income ? 0.3 : 0.5)) next = 0;
    else if (before > 0.01 && H < -1.6 && o.chance(income ? 0.25 : 0.45)) next = Math.min(before - 0.01, r2(before * o.range(0.5, 0.75)));
    else if (before < usual * 0.6 && H > 0.3) next = Math.max(before + 0.01, r2(usual * 0.6));
    else if (before > 0 && q.endsWith('4Q') && H > -0.5) next = before + Math.max(0.01, r2(before * (0.02 + c.growth * 0.5 + Math.max(0, H) * 0.03)));
    else if (before > 0 && H > 1.6 && o.chance(0.4)) next = before + Math.max(0.01, r2(before * o.range(0.05, 0.12)));
    rep.dps = [r2(next), before];
    rep.div = next === before ? (before === 0 ? 'off' : 'keep') : next === 0 ? 'stop' : next < before ? 'cut' : before === 0 ? 'resume' : 'up';
  }
  const extraPay = st.ret === 'special' ? q.endsWith('4Q') && H > 0 && o.chance(0.6) : healthy && (st.dividend > 0 || st.buyback) && H > 1.9 && o.chance(0.25);
  if (extraPay) rep.special = Math.max(0.01, r2(Math.min(px * o.range(0.008, 0.018), cur.eps * 1.5)));

  // 콜에서 연간 전망을 올리는 분기에는 감축·축소를 하지 않고, 내리는 분기에는 투자를 늘리지 않는다
  if (p.annual <= 0 && ((H < -1.5 && o.chance(0.45)) || (loss && H < -0.7 && o.chance(0.4)))) {
    if (rep.program !== 'new') rep.buyback = 0;
    const cut = o.int(4, 12);
    rep.restructure = { cut, save: Math.max(1, Math.round(cur.opex * 4 * (cut / 100) * 0.6)) };
  }
  // 투자 계획: 좋으면 늘리고 나쁘면 줄인다. 현금이 급한 적자 회사는 늘리지 않는다
  if (H > 1.2 && p.annual >= 0 && !loss && o.chance(0.4)) rep.capexPlan = o.int(8, 25);
  else if (H < -1.1 && p.annual <= 0 && o.chance(0.5)) rep.capexPlan = -o.int(8, 25);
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
  closeLedger(state, rep.t);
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
const opOf = (t: string, eps: number) => r1(((eps * sharesOf(ALL_COMPANIES[ALL_INDEX[t]])) / 1e8) * (eps >= 0 ? 1 / NET_OF_OP : 0.95));
/** 가이던스 영업이익 범위 */
export const guideOp = (r: EarnReport): [number, number] => [opOf(r.t, r.guide.eps[0]), opOf(r.t, r.guide.eps[1])];
/** 가이던스 핵심 지표 범위 (첫 번째 지표) */
export function guideKpi(r: EarnReport): [number, number] {
  const m = r.guide.k[0] * (1 + (change((r.guide.rev[0] + r.guide.rev[1]) / 2, r.guide.consRev) * 0.7) / 100);
  return [Math.round(m * 0.98), Math.round(m * 1.02)];
}

/** 이번에 실제로 낸 가이던스 종류 */
export function guideKind(rep: EarnReport): GuideKind {
  const base = EARN_STYLE[rep.t].guide;
  return rep.guideMode === 'withdraw' ? 'none' : rep.guideMode === 'first' ? 'rev' : rep.guideMode === 'extra' ? 'op' : base;
}

/** 평소와 달라진 결정만 짧게 (목록 요약, 종목정보 실적 탭) */
export function outcomeTags(rep: EarnReport): string[] {
  const out: string[] = [];
  if (rep.guideMode === 'withdraw') out.push('분기 가이던스 미제시');
  if (rep.guideMode === 'first') out.push('분기 가이던스 첫 제시');
  if (rep.guideMode === 'wide') out.push('가이던스 범위 확대');
  const d = { up: '배당 인상', cut: '배당 삭감', stop: '배당 중단', resume: '배당 재개', off: '', keep: '' }[rep.div ?? 'keep'];
  if (d) out.push(d);
  if (rep.special) out.push('특별배당');
  if (rep.program === 'new') out.push('첫 자사주 매입 계획');
  if (rep.program === 'stop') out.push('자사주 매입 중단');
  if (rep.program === 'resume') out.push('자사주 매입 재개');
  if (rep.program === 'on' && rep.buyback) out.push('자사주 매입 한도 확대');
  if (rep.restructure) out.push(`인력 ${rep.restructure.cut}% 감축`);
  if (rep.capexPlan) out.push(`설비투자 계획 ${Math.abs(rep.capexPlan)}% ${rep.capexPlan > 0 ? '확대' : '축소'}`);
  return out;
}

export function guideLines(rep: EarnReport): string[] {
  const { guide: g, t } = rep;
  if (rep.guideMode === 'withdraw') return ['이번 발표에서는 분기 가이던스를 제시하지 않음 (수요와 원가를 예측하기 어렵다고 설명)'];
  const st = EARN_STYLE[t];
  const rev = `조정 매출: ${range(g.rev)} (예상: ${amount(g.consRev)})`;
  switch (guideKind(rep)) {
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

export function returnLines(rep: EarnReport): string[] {
  const out: string[] = [];
  const st = EARN_STYLE[rep.t];
  const [every, last] = rep.half ? ['반기 배당', '직전 반기'] : ['분기 배당', '직전 분기'];
  if (rep.div === 'stop') out.push(`${every} 지급 중단 (${last} 주당 ${epsText(rep.dps![1])})`);
  else if (rep.div === 'off') out.push(`${every} 없음 (중단 상태 유지)`);
  else if (rep.div === 'cut') out.push(`${every}을 주당 ${epsText(rep.dps![1])}에서 ${epsText(rep.dps![0])}로 삭감`);
  else if (rep.div === 'resume') out.push(`${every} 재개, 주당 ${epsText(rep.dps![0])}`);
  else if (rep.dps && rep.half !== 'skip') out.push(rep.dps[0] > rep.dps[1] ? `${every}을 주당 ${epsText(rep.dps[1])}에서 ${epsText(rep.dps[0])}로 인상` : `${every} 주당 ${epsText(rep.dps[0])} (${last}와 동일)`);
  if (rep.special) out.push(`특별배당 주당 ${epsText(rep.special)} (1회성)`);
  if (rep.program === 'new') out.push(`첫 자사주 매입 프로그램 승인, 한도 ${amount(rep.buyback)}`);
  else if (rep.buyback) out.push(`기존 자사주 매입 프로그램 규모를 ${amount(rep.buyback)} 추가 확대`);
  if (rep.bought) out.push(`이번 분기 자사주 ${amount(rep.bought)} 매입${st.ret === 'offset' ? ' (직원 주식 보상으로 늘어난 주식 상쇄)' : ''}`);
  if (rep.program === 'stop') out.push('자사주 매입 프로그램 중단');
  else if (rep.program === 'off') out.push('자사주 매입 중단 상태 유지');
  else if (rep.program === 'on' && !rep.bought) out.push('이번 분기 자사주 매입 없음');
  return out;
}

/** 일회성 비용을 다 뺀 뒤의 주당순이익. 조정 실적에는 넣지 않은 몫이다 */
export function netEps(rep: EarnReport): number | undefined {
  const cost = (rep.issues ?? []).reduce((a, x) => a + (x.eff === 'cost' ? (x.amt ?? 0) : 0), 0);
  return cost ? r2(rep.cur.eps - (cost * 1e8 * (rep.cur.eps > 0 ? NET_OF_OP : 1)) / sharesOf(ALL_COMPANIES[ALL_INDEX[rep.t]])) : undefined;
}

/** 이슈 하나가 실적에 남긴 몫 */
export function issueEffect(x: EarnIssue): string {
  switch (x.eff) {
    case 'cost':
      return `${x.fine ? '과징금 등 ' : ''}일회성 비용 ${amount(x.amt!)} (조정 실적에서 제외)`;
    case 'gain':
      return `매출 ${amount(x.amt!)} 반영`;
    case 'loss':
      return `매출 ${amount(x.amt!)} 감소`;
    case 'next':
      return '분기가 끝난 뒤의 일이라 다음 분기부터 반영';
    default:
      return '';
  }
}

export function issueLines(rep: EarnReport): string[] {
  const out = (rep.issues ?? []).filter((x) => x.eff).map((x) => `${shortHead(x.h, rep.t)}: ${issueEffect(x)}`);
  const eps = netEps(rep);
  if (eps !== undefined) out.push(`일회성 비용을 포함한 EPS: ${epsText(eps)}`);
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
    invest: () => ({ title: '투자', lines: [`설비투자: ${amount(rep.cur.capex)} (전년 동기: ${amount(rep.yoy.capex)})`, ...(rep.capexPlan ? [`연간 설비투자 계획을 기존보다 ${Math.abs(rep.capexPlan)}% ${rep.capexPlan > 0 ? '확대' : '축소'}`] : [])] }),
    cash: () => ({ title: '현금', lines: cashLines(rep) }),
  };
  // 평소에 없던 결정이 나오면 그 묶음을 싣고, 큰 변화는 맨 앞에 둔다
  const extra = [...(rep.guideMode === 'first' ? ['guide' as const] : []), 'return' as const, ...(rep.capexPlan ? ['invest' as const] : [])];
  const blocks = [...st.blocks, ...extra.filter((b) => !st.blocks.includes(b))];
  const top = blocks.filter((b) => (b === 'guide' && (rep.guideMode === 'withdraw' || rep.guideMode === 'first')) || (b === 'return' && (rep.div === 'stop' || rep.div === 'cut' || rep.program === 'new' || !!rep.special)));
  const out = [...top, ...blocks.filter((b) => !top.includes(b))].map((b) => make[b]()).filter((s) => s.lines.length > 0);
  const news = issueLines(rep);
  if (news.length) out.push({ title: '주요 이슈 반영', lines: news });
  if (rep.restructure) out.push({ title: '비용 절감', lines: [`전체 인력의 ${rep.restructure.cut}% 감축`, `연간 비용 ${amount(rep.restructure.save)} 절감 목표`] });
  return out;
}

export function reportHeadline(rep: EarnReport): string {
  const c = ALL_COMPANIES[ALL_INDEX[rep.t]];
  return `${shortName(rep.t, c.name)} - ${quarterKo(rep.q)} 실적발표`;
}

/** 목록에 보이는 한 줄 요약 */
export function reportSummary(rep: EarnReport, zNum: number): string {
  const tags = outcomeTags(rep);
  return `${headLabel(zNum)}. 조정 EPS ${epsText(rep.cur.eps)} (예상 ${epsText(rep.cons.eps)}), 조정 매출 ${amount(rep.cur.rev)} (예상 ${amount(rep.cons.rev)}).${guideKind(rep) === 'none' ? '' : ` ${quarterKo(rep.guide.q)} 매출 가이던스 ${range(rep.guide.rev)} (예상 ${amount(rep.guide.consRev)}).`}${tags.length ? ` ${tags.join(', ')}.` : ''}`;
}
