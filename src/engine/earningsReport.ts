// 실적 발표 숫자. 다음 분기 가이던스 → 분기 실적(전년 동기·예상) → 부문별 매출 → 주주환원 순서로 발표한다 (사용자 첨부 마이크론 실적 기사 형식).
// 발표한 숫자는 state.earnHist에 남겨 다음 해 같은 분기의 "전년 동기"가 그대로 이어지고, 이번 가이던스는 다음 분기 시장 예상의 바탕이 된다.

import { COMPANIES, TICKER_INDEX, sharesOf, type SectorCode } from './data/companies';
import { EARN_INFO } from './data/earningsData';
import { shortName } from './data/nicknames';
import { earningsPlan, headLabel } from './earningsCall';
import { epsConsensus, eventRng, revenueConsensus, type CalEvent } from './events';
import { Rng, strKey } from './rng';
import type { EarnFig, EarnReport, EarnSeg, MarketState } from './types';

/** 영업비용(판매관리·연구개발) / 매출 */
const OPEX: Record<SectorCode, number> = { SPC: 0.14, RES: 0.1, NRG: 0.11, DEF: 0.13, FIN: 0.16, TEC: 0.23, CIV: 0.12, BIO: 0.25, LAB: 0.26 };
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
/** 'RE26 4Q' → 'RE26 4분기' */
export const quarterKo = (q: string) => q.replace('Q', '분기');

/** 다음 발표의 시장 예상 (매출 억 NUD, EPS NUD). 직전 가이던스가 있으면 그쪽을 더 무겁게 본다 */
export function consensusFor(state: MarketState, t: string): { rev: number; eps: number } {
  const fixed = state.earnCons?.[t];
  if (fixed) return fixed;
  const s = state.stocks[TICKER_INDEX[t]];
  const px = s.prevClose || s.display;
  const rev = revenueConsensus(t, px);
  const eps = epsConsensus(t, px);
  const g = state.earnGuide?.[t];
  if (!g) return { rev, eps };
  return { rev: Math.round(Math.pow(g.rev, 0.8) * Math.pow(rev, 0.2)), eps: Math.max(0.01, r2(Math.pow(g.eps, 0.8) * Math.pow(eps, 0.2))) };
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

export function buildReport(state: MarketState, ev: CalEvent): EarnReport {
  const t = ev.tickers[0];
  const c = COMPANIES[TICKER_INDEX[t]];
  const q = ev.quarter!;
  const p = earningsPlan(state.seed, ev);
  const cons = consensusFor(state, t);
  const shares = sharesOf(c);
  const opexPct = OPEX[c.sector];

  const fig = (label: string, rev: number, eps: number, opexMul: number, cashMul: number): EarnFig => {
    const op = r1((eps * shares) / 1e8 / NET_OF_OP);
    const opex = r1(rev * opexPct * opexMul);
    return { q: label, rev, eps, op, opex, gm: r1(((op + opex) / rev) * 100), ocf: r1(op * cashMul) };
  };

  // 이번 분기. EPS는 대개 예상을 조금 넘고, 첫 반응(zHead)은 얼마나 넘었는지에 비례한다
  const r = eventRng(state.seed, ev.id, 11);
  const epsSurp = 3 + p.zHead * 9 + r.normal() * 2;
  const revSurp = 0.8 + p.zHead * 2.4 + r.normal() * 0.6;
  const x = eventRng(state.seed, ev.id, 14);
  const rev = Math.max(1, Math.round(cons.rev * (1 + revSurp / 100)));
  const eps = Math.max(0.01, r2(cons.eps * (1 + epsSurp / 100)));
  const cur = fig(q, rev, eps, (cons.rev / rev) * (1 + 0.03 * x.normal()), x.range(0.85, 1.1));
  const consFig = fig(q, cons.rev, cons.eps, 1, 0.95);

  // 전년 동기·직전 분기: 발표한 기록이 있으면 그 숫자, 없으면 성장률로 거꾸로 잡는다
  const hist = state.earnHist?.[t] ?? [];
  const past = (k: number): EarnFig => {
    const label = shiftQuarter(q, -k);
    const known = hist.find((h) => h.q === label);
    if (known) return known;
    const h = Rng.of(strKey('earn-past'), strKey(t), strKey(label));
    const back = Math.pow(1 + c.growth, -k / 4);
    const prevRev = Math.max(1, Math.round(cons.rev * back * (1 + 0.025 * h.normal())));
    return fig(label, prevRev, Math.max(0.01, r2(cons.eps * back * (1 + 0.06 * h.normal()))), 1 + 0.03 * h.normal(), h.range(0.85, 1.1));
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
  const segs: EarnSeg[] = EARN_INFO[t].segs.map(([name], k) => ({ name, rev: act[k], yoy: old[k], cons: exp[k] }));

  // 다음 분기 가이던스 (중간값이 시장 예상보다 guidePct% 높다)
  const step = Math.pow(1 + c.growth, 0.25);
  const nRev = Math.max(1, Math.round(cons.rev * step * (1 + revSurp / 300)));
  const nEps = Math.max(0.02, r2(cons.eps * step * (1 + epsSurp / 300)));
  const mid = nRev * (1 + p.guidePct / 100);
  const midEps = nEps * (1 + (p.guidePct * 1.5) / 100);
  const pm = Math.max(1, Math.round(mid * 0.022));
  const pmEps = Math.max(0.01, r2(midEps * 0.025));
  const consGm = r1((consFig.gm + cur.gm) / 2);
  const guide = {
    q: shiftQuarter(q, 1),
    rev: [Math.max(1, Math.round(mid - pm)), Math.round(mid + pm)] as [number, number],
    eps: [Math.max(0.01, r2(midEps - pmEps)), r2(midEps + pmEps)] as [number, number],
    gm: r1(consGm + p.guidePct * 0.15),
    consRev: nRev,
    consEps: nEps,
    consGm,
  };

  // 주주환원
  const buyback = p.zHead > -0.5 && x.chance(0.45) ? Math.max(1, Math.round((cur.ocf * x.range(0.8, 2.2)) / 10) * 10) : 0;
  const bought = Math.max(1, Math.round(cur.ocf * x.range(0.12, 0.3)));
  return { q, t, cur, yoy, prev, cons: consFig, segs, guide, buyback, bought, dividend: c.growth < 0.08 };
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

/** 실적 발표 기사 본문: 사진의 순서와 줄 모양 그대로 */
export function reportSections(rep: EarnReport): ReportSection[] {
  const { cur, yoy, cons, guide } = rep;
  const back: string[] = [];
  if (rep.buyback) back.push(`기존 자사주 매입 프로그램 규모를 ${amount(rep.buyback)} 추가 확대`);
  back.push(`이번 분기 자사주 ${amount(rep.bought)} 매입`);
  if (rep.dividend) back.push('분기 배당은 직전 분기와 같은 수준 유지');
  return [
    {
      title: `${quarterKo(guide.q)} 가이던스`,
      lines: [
        `조정 EPS: ${nf(guide.eps[0], 2)}~${epsText(guide.eps[1])} (예상: ${epsText(guide.consEps)})`,
        `조정 매출: ${range(guide.rev)} (예상: ${amount(guide.consRev)})`,
        `조정 매출총이익률: 약 ${pct(guide.gm)} (예상: ${pct(guide.consGm)})`,
      ],
    },
    {
      title: `${quarterKo(rep.q)} 실적`,
      lines: [
        `조정 EPS: ${epsText(cur.eps)} (전년 동기: ${epsText(yoy.eps)}, 예상: ${epsText(cons.eps)})`,
        `조정 매출: ${amount(cur.rev)} (전년 동기: ${amount(yoy.rev)}, 예상: ${amount(cons.rev)})`,
        `조정 매출총이익률: ${pct(cur.gm)} (전년 동기: ${pct(yoy.gm)}, 예상: ${pct(cons.gm)})`,
        `조정 영업이익: ${amount(cur.op)} (전년 동기: ${amount(yoy.op)}, 예상: ${amount(cons.op)})`,
        `조정 영업이익률: ${pct(opMargin(cur))} (전년 동기: ${pct(opMargin(yoy))}, 예상: ${pct(opMargin(cons))})`,
        `조정 영업비용: ${amount(cur.opex)} (전년 대비 ${signedInt(change(cur.opex, yoy.opex))}, 예상: ${amount(cons.opex)})`,
        `영업현금흐름: ${amount(cur.ocf)} (전년 동기: ${amount(yoy.ocf)}, 예상: ${amount(cons.ocf)})`,
      ],
    },
    { title: '부문별 매출', lines: rep.segs.map((s) => `${s.name}: ${amount(s.rev)} (전년 동기: ${amount(s.yoy)}, 예상: ${amount(s.cons)})`) },
    { title: '주주환원', lines: back },
  ];
}

export function reportHeadline(rep: EarnReport): string {
  const c = COMPANIES[TICKER_INDEX[rep.t]];
  return `${shortName(rep.t, c.name)} - ${quarterKo(rep.q)} 실적발표`;
}

/** 목록에 보이는 한 줄 요약 */
export function reportSummary(rep: EarnReport, zHead: number): string {
  return `${headLabel(zHead)}. 조정 EPS ${epsText(rep.cur.eps)} (예상 ${epsText(rep.cons.eps)}), 조정 매출 ${amount(rep.cur.rev)} (예상 ${amount(rep.cons.rev)}). ${quarterKo(rep.guide.q)} 매출 가이던스 ${range(rep.guide.rev)} (예상 ${amount(rep.guide.consRev)}).`;
}
