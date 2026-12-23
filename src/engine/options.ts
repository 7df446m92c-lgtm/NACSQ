// 개별 종목 옵션 시장 (보기 전용, 플레이어 거래 없음).
//
// 정규장 5분마다 종목별 옵션 거래가 나오고, 그 거래를 받아 준 딜러가 주식으로 헤지하면서 주가를 움직인다.
//   옵션 거래 → 딜러 델타 헤지 → 다음 바의 주가 → 다시 옵션 거래 (추격 매수)
//
// 현실 연구를 옮긴 부분
// - 거래 시간대: 옵션 거래는 개장 직후가 가장 많고 마감 직전이 그다음이다 (Da·Filippou 외, Intraday Option Return Predictability).
// - 콜 쏠림과 주가: 특정 콜에 매수가 몰리면 콜을 판 딜러가 주식을 사서 헤지해 주가가 오른다 (Flynn 2025).
//   새 포지션을 여는 매수 가운데 일부는 정보가 있어 며칠 더 이어진다 (Pan·Poteshman 2004: 다음 날 약 0.4%, 일주일 1% 이상).
//   늘 그런 것은 아니다. SEC는 2021년 게임스톱에서 감마 스퀴즈 증거를 찾지 못했다. 그래서 정보 없는 쏠림은 며칠에 걸쳐 되돌린다.
// - 딜러 감마: 하루 움직임의 약 12%가 헤지 재조정에서 나온다 (Ni·Pearson·Poteshman·White 2021). 숏 감마면 커지고 롱 감마면 작아진다.
// - 마지막 30분: 숏 감마면 그날 방향으로 더 가고 다음 날 되돌린다 (Baltussen 외 2021).
// - 만기일: 롱 감마면 미결제약정이 몰린 행사가 쪽으로 끌린다 (Ni·Pearson·Poteshman 2005).
//
// 미결제약정은 현실처럼 하루에 한 번(다음 거래일이 시작될 때) 갱신한다. 장중에는 거래량만 쌓인다.
// 난수는 따로 떼어 둔다. 상태는 저장 파일(JSON)에 들어가므로 평범한 배열만 쓴다.

import { shortName } from './data/nicknames';
import { COMPANIES, N } from './data/companies';
import { BAR_MS, DAY, MIN, addDays, dow, etToUtc, etWall, isTradingDay, regularCloseMin, ymdKey, type SessionInfo, type YMD } from './calendar';
import { upcomingFor } from './events';
import { opexDayOf, type OpexPlan } from './futures';
import { optionsReady } from './ipo';
import { REGIMES, type StaticCtx } from './model';
import { addHeat, emit, type NewsContext } from './news';
import { Rng, strKey } from './rng';
import type { MarketState } from './types';

/** 한 만기. 배열은 행사가 순서 (행사가 = (k0 + j) × step) */
export interface OptChain {
  /** 만기일 (뉴욕 날짜) */
  d: string;
  /** 만기 시각 (정규장 마감) */
  t: number;
  /** 월물인가 (셋째 금요일) */
  m: boolean;
  step: number;
  k0: number;
  /** 콜·풋 미결제약정 (계약) */
  co: number[];
  po: number[];
  /** 고객 순매수 (계약). 딜러는 반대편을 들고 있다 */
  cn: number[];
  pn: number[];
  /** 오늘 거래량 */
  cv: number[];
  pv: number[];
  /** 직전 갱신에서 바뀐 미결제약정 */
  cd: number[];
  pd: number[];
}

/** 눈에 띄는 큰 거래 */
export interface OptPrint {
  t: number;
  d: string;
  k: number;
  call: boolean;
  /** 계약 수 */
  q: number;
  px: number;
  /** 매수호가 쪽 체결이면 매수 우위 */
  buy: boolean;
  kind: 'sweep' | 'block';
  oi: number;
  iv: number;
}

/** 한 계약에 거래가 몰리는 구간 */
export interface OptBurst {
  from: number;
  until: number;
  mult: number;
  call: boolean;
  d: string;
  k: number;
  /** 정보가 있는 거래인가 (며칠 더 이어진다) */
  inf: boolean;
  q: number;
  /** 지금까지 만든 주가 충격 합 */
  A: number;
  told: boolean;
}

export interface OptDay {
  d: string;
  cv: number;
  pv: number;
  coi: number;
  poi: number;
  iv: number;
  /** 순프리미엄 (매수 − 매도, NUD) */
  cp: number;
  pp: number;
}

export interface OptStock {
  chains: OptChain[];
  /** 투자자 심리 −1(풋) ~ 1(콜) */
  sent: number;
  /** 수요 때문에 오르내린 내재변동성 몫 (로그) */
  ivx: number;
  /** 딜러 감마: 1% 움직일 때 헤지할 주식 수 ÷ 하루 거래량. 플러스 = 롱 감마 */
  g: number;
  burst: OptBurst | null;
  /** 거래량·시간대 기록이 속한 거래일 */
  day: string;
  /** 5분마다: 콜·풋 거래량, 콜·풋 순프리미엄 */
  tape: { cv: number[]; pv: number[]; cp: number[]; pp: number[] };
  prints: OptPrint[];
  hist: OptDay[];
  /** 다음 실적 발표 시각 (없으면 0) */
  earn: number;
}

export interface OptState {
  /** 종목 번호 순서. 막 상장한 종목은 며칠 뒤에 생기므로 종목 수보다 짧을 수 있다 */
  s: OptStock[];
  /** 미결제약정을 마지막으로 갱신한 거래일 */
  settled: string;
}

const STREAM_OPT = strKey('stock-options');
export const OPT_RATE = 0.04;
const YEAR = 365 * DAY;
const PRINTS_KEEP = 40;
const HIST_KEEP = 60;
/** 딜러 감마의 보통 크기 (표준편차). scripts/optionStats.ts로 잰 값 */
export const G_SCALE = 0.02;
/** 헤지 주식이 하루 거래량만큼일 때 주가 충격 (하루 변동성의 배수) */
const IMPACT = 4;

// ── 가격 ──
/** 표준정규 누적분포 (Abramowitz-Stegun 26.2.17) */
export function cdf(x: number): number {
  const a = Math.abs(x);
  const t = 1 / (1 + 0.2316419 * a);
  const p = 0.3989422804 * Math.exp(-0.5 * a * a) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}

export function optionPrice(call: boolean, S: number, K: number, T: number, iv: number): { px: number; delta: number } {
  const sq = iv * Math.sqrt(T);
  const d1 = (Math.log(S / K) + (OPT_RATE + 0.5 * iv * iv) * T) / sq;
  const df = K * Math.exp(-OPT_RATE * T);
  const n1 = cdf(d1);
  const c = Math.max(0, S * n1 - df * cdf(d1 - sq));
  return call ? { px: c, delta: n1 } : { px: Math.max(0, c - S + df), delta: n1 - 1 };
}

export function optionGamma(S: number, K: number, T: number, iv: number): number {
  const sq = iv * Math.sqrt(T);
  const d1 = (Math.log(S / K) + (OPT_RATE + 0.5 * iv * iv) * T) / sq;
  return (0.3989422804 * Math.exp(-0.5 * d1 * d1)) / (S * sq);
}

/** 만기까지 남은 햇수 (만기 직전에도 두 시간은 남은 것으로 본다) */
export const yearsLeft = (c: { t: number }, now: number) => Math.max(c.t - now, 120 * MIN) / YEAR;

/** 실적 발표 하루에 시장이 예상하는 움직임 */
export const earnMove = (i: number) => 0.075 * Math.pow(COMPANIES[i].idio / 0.25, 0.6);

/** 실적을 뺀 평소 내재변동성 (연) */
export function baseIv(state: MarketState, ctx: StaticCtx, i: number, ivx: number): number {
  const reg = Math.pow(REGIMES[state.regime.kind].vol / 0.12, 0.4);
  return ctx.totalVol[i] * 1.05 * reg * Math.pow(state.marketVol, 0.3) * (1 + 0.25 * (state.stocks[i].earnVol ?? 0)) * Math.exp(ivx);
}

/** 만기별 등가격 내재변동성: 만기 전에 실적이 끼면 그만큼 높아지고, 발표가 끝나면 바로 빠진다 */
export function atmIv(base: number, i: number, earn: number, exp: number, now: number): number {
  const T = Math.max(exp - now, 120 * MIN) / YEAR;
  const e = earn > now && earn < exp ? earnMove(i) : 0;
  return Math.sqrt((base * base * T + e * e) / T);
}

/** 행사가별 내재변동성: 낮은 행사가(풋 수요)가 조금 비싼 비대칭 모양 */
export function strikeIv(atm: number, S: number, K: number, T: number): number {
  const x = Math.max(-3, Math.min(3, Math.log(K / S) / (atm * Math.sqrt(Math.max(T, 4 / 365)))));
  return atm * (1 - 0.06 * x + 0.02 * x * x);
}

// ── 만기·행사가 ──
/** 그 주 금요일 만기 (휴장이면 전 거래일) */
function weekExpiry(friday: YMD): YMD {
  let d = friday;
  for (let k = 0; k < 4 && !isTradingDay(d); k++) d = addDays(d, -1);
  return d;
}

/** 큰 종목은 주간 옵션 4개와 월물, 작은 종목은 월물만 */
export function listedExpiries(i: number, now: number): { d: YMD; m: boolean }[] {
  const et = etWall(now);
  const today: YMD = { y: et.y, m: et.m, d: et.d };
  const out = new Map<string, { d: YMD; m: boolean }>();
  const closeOf = (d: YMD) => etToUtc(d, regularCloseMin(d));
  if (COMPANIES[i].capT >= 2) {
    let f = addDays(today, (5 - dow(today) + 7) % 7);
    for (let n = 0; n < 4; f = addDays(f, 7)) {
      const d = weekExpiry(f);
      if (closeOf(d) <= now) continue;
      out.set(ymdKey(d), { d, m: false });
      n++;
    }
  }
  let y = et.y;
  let m = et.m;
  for (let n = 0; n < 3; ) {
    const d = opexDayOf(y, m);
    if (closeOf(d) > now) {
      out.set(ymdKey(d), { d, m: true });
      n++;
    }
    if (++m > 12) (m = 1), y++;
  }
  return [...out.values()].sort((a, b) => ymdKey(a.d).localeCompare(ymdKey(b.d)));
}

const STEPS = [0.5, 1, 2.5, 5, 10, 25, 50, 100, 250];

export const strikeOf = (c: OptChain, j: number) => (c.k0 + j) * c.step;

/** 어림수 행사가일수록 거래가 몰린다 */
function roundness(n: number): number {
  return n % 10 === 0 ? 2.6 : n % 5 === 0 ? 1.7 : n % 2 === 0 ? 1 : 0.75;
}

/** 하루 평균 옵션 거래량 (계약) */
export function dailyContracts(ctx: StaticCtx, i: number): number {
  const c = COMPANIES[i];
  const pop = 0.35 + 1.1 * Math.min(1, Math.max(0, (c.idio - 0.13) / 0.4)) + (c.capT >= 5 ? 0.35 : 0);
  return (ctx.floatShares[i] * ctx.turnover[i] * pop) / 100;
}

/** 만기별 거래 몫 (가까운 만기에 몰린다) */
function chainWeight(c: OptChain, now: number): number {
  return (c.m ? 1.4 : 1) / (1 + Math.max(0, c.t - now) / (12 * DAY));
}

const zeros = (n: number) => new Array<number>(n).fill(0);

/** 새 만기를 상장한다. age: 이미 쌓여 있는 미결제약정 비율 0~1 */
function newChain(ctx: StaticCtx, i: number, S: number, iv: number, d: YMD, m: boolean, now: number, age: number, share: (c: OptChain) => number, rng: Rng): OptChain {
  const t = etToUtc(d, regularCloseMin(d));
  const T = Math.max(t - now, 6 * DAY) / YEAR;
  const sd = iv * Math.sqrt(T);
  const half = Math.min(0.45, Math.max(0.07, 2.2 * sd)) * S;
  const step = STEPS.find((s) => half / s <= 14) ?? STEPS[STEPS.length - 1];
  const n = Math.ceil(half / step);
  const k0 = Math.max(1, Math.round(S / step) - n);
  const len = Math.round(S / step) + n - k0 + 1;
  const c: OptChain = { d: ymdKey(d), t, m, step, k0, co: zeros(len), po: zeros(len), cn: zeros(len), pn: zeros(len), cv: zeros(len), pv: zeros(len), cd: zeros(len), pd: zeros(len) };
  const total = dailyContracts(ctx, i) * share(c) * 7.5 * age;
  const shape = (mu: number) => {
    const w = zeros(len).map((_, j) => {
      const x = Math.log(((k0 + j) * step) / S) / sd;
      return (Math.exp(-((x - mu) ** 2) / 1.6) + 0.05) * roundness(k0 + j) * Math.exp(0.45 * rng.normal());
    });
    const sum = w.reduce((a, b) => a + b, 0);
    return w.map((x) => x / sum);
  };
  const tilt = COMPANIES[i].idio >= 0.3 ? 0.12 : -0.12;
  const cw = shape(0.55);
  const pw = shape(-0.6);
  for (let j = 0; j < len; j++) {
    c.co[j] = Math.round(total * 0.58 * cw[j]);
    c.po[j] = Math.round(total * 0.42 * pw[j]);
    c.cn[j] = Math.round(c.co[j] * clamp(tilt + 0.25 * rng.normal(), -0.8, 0.8));
    c.pn[j] = Math.round(c.po[j] * clamp(0.04 + 0.25 * rng.normal(), -0.8, 0.8));
  }
  return c;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** 상장된 만기 전체에서 이 만기가 차지하는 거래 몫 */
function shareFn(list: { t: number; m: boolean }[], now: number): (c: OptChain) => number {
  const w = (c: { t: number; m: boolean }) => chainWeight(c as OptChain, now);
  const sum = list.reduce((a, c) => a + w(c), 0);
  return (c) => w(c) / sum;
}

/** 주가가 움직이면 행사가를 양쪽으로 늘린다 */
function extendChain(c: OptChain, S: number) {
  const keys = ['co', 'po', 'cn', 'pn', 'cv', 'pv', 'cd', 'pd'] as const;
  while (strikeOf(c, c.co.length - 5) < S) for (const k of keys) c[k].push(0);
  while (c.k0 > 1 && strikeOf(c, 4) > S) {
    c.k0--;
    for (const k of keys) c[k].unshift(0);
  }
}

const nextEarn = (i: number, now: number) => upcomingFor(COMPANIES[i].ticker, now).find((e) => e.kind === 'earnings')?.time ?? 0;

export function ensureOptions(state: MarketState, ctx: StaticCtx, now: number): OptState {
  if (state.options) return state.options;
  state.options = { s: [], settled: '' };
  listOptions(state, ctx, now);
  return state.options;
}

/** 아직 옵션이 없는 종목 가운데 때가 된 종목에 옵션을 연다 */
function listOptions(state: MarketState, ctx: StaticCtx, now: number): void {
  const s = state.options!.s;
  for (let i = s.length; i < N && optionsReady(i, now); i++) {
    const rng = Rng.of(state.seed, STREAM_OPT, 1, i);
    const S = state.stocks[i].display;
    const iv = baseIv(state, ctx, i, 0);
    const list = listedExpiries(i, now).map((x) => ({ ...x, t: etToUtc(x.d, regularCloseMin(x.d)) }));
    const share = shareFn(list, now);
    const chains = list.map((x) => newChain(ctx, i, S, iv, x.d, x.m, now, x.m ? 1 : clamp(1.1 - (x.t - now) / (30 * DAY), 0.15, 1), share, rng));
    const o: OptStock = { chains, sent: 0.2 * rng.normal(), ivx: 0, g: 0, burst: null, day: '', tape: { cv: [], pv: [], cp: [], pp: [] }, prints: [], hist: [], earn: nextEarn(i, now) };
    o.g = dealerGamma(o, S, iv, i, now, ctx);
    s.push(o);
  }
}

/** 딜러 감마 (주식 수 / 1% 움직임) ÷ 하루 거래량. */
export function dealerGamma(o: OptStock, S: number, base: number, i: number, now: number, ctx: StaticCtx): number {
  let g = 0;
  for (const c of o.chains) {
    if (c.t <= now) continue;
    const T = yearsLeft(c, now);
    const sq = atmIv(base, i, o.earn, c.t, now) * Math.sqrt(T);
    const drift = OPT_RATE * T + 0.5 * sq * sq;
    let sum = 0;
    for (let j = 0; j < c.cn.length; j++) {
      const net = c.cn[j] + c.pn[j];
      if (!net) continue;
      const d1 = (Math.log(S / strikeOf(c, j)) + drift) / sq;
      if (d1 < 4 && d1 > -4) sum += net * Math.exp(-0.5 * d1 * d1);
    }
    g -= (sum * 0.3989422804) / (S * sq);
  }
  return (g * 100 * S * 0.01) / (ctx.floatShares[i] * ctx.turnover[i]);
}

/** 하루에 한 번: 어제 거래를 미결제약정에 반영하고, 끝난 만기를 빼고, 새 만기를 상장한다 */
export function settleOptions(state: MarketState, ctx: StaticCtx, now: number): void {
  const op = ensureOptions(state, ctx, now);
  const day = state.tradingDay ?? '';
  if (op.settled === day) return;
  op.settled = day;
  listOptions(state, ctx, now);
  for (let i = 0; i < op.s.length; i++) {
    const o = op.s[i];
    const S = state.stocks[i].display;
    const rng = Rng.of(state.seed, STREAM_OPT, strKey(day), i);
    if (o.day) {
      for (const c of o.chains)
        for (const [oi, v, net, dd] of [
          [c.co, c.cv, c.cn, c.cd],
          [c.po, c.pv, c.pn, c.pd],
        ])
          for (let j = 0; j < oi.length; j++) {
            const next = Math.max(0, Math.round(oi[j] + 0.3 * v[j] * rng.range(0.4, 1.6) - 0.04 * oi[j] * rng.range(0.4, 1.6)));
            dd[j] = next - oi[j];
            oi[j] = next;
            net[j] = Math.round(clamp(net[j] * 0.96, -next, next));
          }
      const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
      if (o.hist[o.hist.length - 1]?.d !== o.day)
        o.hist.push({
          d: o.day,
          cv: sum(o.tape.cv),
          pv: sum(o.tape.pv),
          coi: o.chains.reduce((a, c) => a + sum(c.co), 0),
          poi: o.chains.reduce((a, c) => a + sum(c.po), 0),
          iv: atmIv(baseIv(state, ctx, i, o.ivx), i, o.earn, now + 30 * DAY, now),
          cp: Math.round(sum(o.tape.cp)),
          pp: Math.round(sum(o.tape.pp)),
        });
      if (o.hist.length > HIST_KEEP) o.hist.splice(0, o.hist.length - HIST_KEEP);
    }
    o.chains = o.chains.filter((c) => c.t > now);
    const iv = baseIv(state, ctx, i, o.ivx);
    const list = listedExpiries(i, now).map((x) => ({ ...x, t: etToUtc(x.d, regularCloseMin(x.d)) }));
    const share = shareFn(list, now);
    for (const x of list) if (!o.chains.some((c) => c.d === ymdKey(x.d))) o.chains.push(newChain(ctx, i, S, iv, x.d, x.m, now, 0.08, share, rng));
    o.chains.sort((a, b) => a.t - b.t);
    for (const c of o.chains) extendChain(c, S);
    o.burst = null;
    o.earn = nextEarn(i, now);
    o.g = dealerGamma(o, S, iv, i, now, ctx);
  }
}

/** 딜러 감마가 만드는 변동성 배수. 숏 감마면 커지고 롱 감마면 작아진다 (1 표준편차에 12%) */
export function gammaVolMul(o: OptStock | undefined, opexActive: boolean): number {
  if (!o) return 1;
  // 종목 옵션은 보통 조금 숏 감마다(평균 −0.4). 평균에서 배수가 1이 되게 맞춘다
  const k = clamp(1 - 0.12 * (o.g / G_SCALE + 0.4), 0.8, 1.35);
  // 옵션 만기 주간에는 시장 전체 만기 효과가 이미 들어가므로 절반만
  return opexActive ? 1 + (k - 1) * 0.5 : k;
}

/** 시장 전체 딜러 감마 (시가총액 가중, 표준편차 단위). 지수 옵션 만기 계획이 참고한다 */
export function marketGamma(state: MarketState): number {
  if (!state.options) return 0;
  let w = 0;
  let sum = 0;
  COMPANIES.forEach((c, i) => {
    if (!state.options!.s[i]) return;
    w += c.capT;
    sum += c.capT * clamp(state.options!.s[i].g / G_SCALE, -2.5, 2.5);
  });
  return sum / w;
}

/** 시간대별 옵션 거래 배수 (평균 1): 개장 직후 최다, 마감 직전이 그다음 */
const shapeCache = new Map<number, number[]>();
export function optionShape(bar: number, bars: number): number {
  let w = shapeCache.get(bars);
  if (!w) {
    w = Array.from({ length: bars }, (_, k) => 0.55 + 3.4 * Math.exp(-(k * 5 + 2.5) / 20) + 1.2 * Math.exp(-((bars - k) * 5 - 2.5) / 28));
    const mean = w.reduce((a, b) => a + b, 0) / bars;
    w = w.map((x) => x / mean);
    shapeCache.set(bars, w);
  }
  return w[clamp(bar, 0, bars - 1)];
}

/** 정규장 한 바의 옵션 거래. 주가 충격은 impulse로 쌓여 다음 바부터 들어간다 (옵션이 먼저, 주가가 뒤따른다) */
export function stepOptions(nctx: NewsContext, ctx: StaticCtx, si: SessionInfo, rBar: Float64Array, rNews: Float64Array, plan: OpexPlan | null): void {
  const { state, bar, t0 } = nctx;
  const op = ensureOptions(state, ctx, t0);
  const t1 = t0 + BAR_MS;
  const bars = Math.round((si.end - si.start) / BAR_MS);
  const k = Math.round((t0 - si.start) / BAR_MS);
  const u = optionShape(k, bars);
  for (let i = 0; i < op.s.length; i++) {
    const o = op.s[i];
    const st = state.stocks[i];
    if (o.day !== si.tradingDay) {
      o.day = si.tradingDay!;
      o.tape = { cv: [], pv: [], cp: [], pp: [] };
      for (const c of o.chains) c.cv.fill(0), c.pv.fill(0);
    }
    const tape = o.tape;
    while (tape.cv.length <= k) tape.cv.push(0), tape.pv.push(0), tape.cp.push(0), tape.pp.push(0);
    if (st.haltUntil >= t1) continue;
    const rng = Rng.of(state.seed, STREAM_OPT, bar, i);
    const S = Math.exp(st.lnP);
    const daily = dailyContracts(ctx, i);
    const adv = ctx.floatShares[i] * ctx.turnover[i];
    const sd = ctx.totalVol[i] / Math.sqrt(252);
    const dayRet = st.prevClose > 0 ? S / st.prevClose - 1 : 0;

    // 심리: 뉴스와 방금 움직임을 따라가고 약 한 시간이면 식는다
    o.sent = clamp(o.sent * 0.95 + 0.07 * rng.normal() + clamp(rNews[i] / sd, -1.5, 1.5) * 0.35 + clamp(rBar[i] / (sd * 0.15), -2, 2) * 0.03, -1, 1);
    const lottery = COMPANIES[i].idio >= 0.3;
    const soon = o.earn > t0 && o.earn - t0 < 7 * DAY;

    // 거래 쏠림: 개장 직후와 마감 전, 뉴스가 있거나 실적이 가까울 때 잘 생긴다
    if (o.burst && bar >= o.burst.until) {
      // 정보가 있던 거래는 며칠 동안 같은 방향으로 더 간다
      if (o.burst.inf && Math.abs(o.burst.A) > 1e-4) state.impulses.push({ target: i, A: o.burst.A * 0.6, J: 0, tau: 2 * DAY, R: 0, tauR: DAY, t0: t1 - 1 });
      o.burst = null;
    }
    const pBurst = ((lottery ? 0.11 : 0.055) / bars) * (0.5 + 0.5 * u) * (1 + Math.min(3, st.volHeat ?? 0)) * (soon ? 1.8 : 1);
    if (!o.burst && k < bars - 3 && rng.chance(pBurst)) {
      const call = rng.chance(clamp(0.62 + 0.3 * o.sent, 0.15, 0.92));
      const near = o.chains.filter((c) => c.t > t1).slice(0, 3);
      const c = rng.weighted(near, [0.5, 0.3, 0.2].slice(0, near.length));
      const T = yearsLeft(c, t0);
      const target = S * Math.exp((call ? 1 : -1) * rng.range(0.25, 1.1) * atmIv(baseIv(state, ctx, i, o.ivx), i, o.earn, c.t, t0) * Math.sqrt(Math.max(T, 3 / 365)));
      const j = clamp(Math.round(target / c.step) - c.k0, 0, c.co.length - 1);
      const mult = Math.min(16, 6 * Math.exp(0.55 * Math.abs(rng.normal())));
      // 콜·풋 쏠림 가운데 정보가 있는 건수가 비슷하도록 비율을 맞춘다 (한쪽으로 추세가 생기지 않게)
      o.burst = { from: bar, until: bar + rng.int(3, 12), mult, call, d: c.d, k: strikeOf(c, j), inf: rng.chance(call ? 0.2 : 0.33), q: 0, A: 0, told: false };
    }
    const b = o.burst;

    const base = baseIv(state, ctx, i, o.ivx);
    const live = o.chains.filter((c) => c.t > t0);
    const cw = live.map((c) => chainWeight(c, t0));
    const atm = live.map((c) => atmIv(base, i, o.earn, c.t, t0));
    const tau = live.map((c) => yearsLeft(c, t0));
    const volume = (daily / bars) * u * (1 + 0.6 * (st.volHeat ?? 0)) * (soon ? 1.4 : 1) * Math.exp(0.35 * rng.normal());
    const sizes = Array.from({ length: 5 }, () => Math.exp(0.8 * rng.normal()));
    const sz = sizes.reduce((a, c) => a + c, 0);
    const pCall = clamp(0.58 + 0.16 * o.sent, 0.3, 0.85);
    let hedge = 0;
    let crowd = 0;

    /** 한 묶음 체결. f = 순매수 비율 −1~1, 돌려주는 값은 딜러가 헤지로 사야 할 주식 수 */
    const trade = (e: number, j: number, call: boolean, qty: number, f: number, loud: boolean): number => {
      const q = Math.round(qty);
      if (q < 1) return 0;
      const c = live[e];
      const K = strikeOf(c, j);
      const iv = strikeIv(atm[e], S, K, tau[e]);
      const { px, delta } = optionPrice(call, S, K, tau[e], iv);
      const P = Math.max(0.01, Math.round(px * 100) / 100);
      (call ? c.cv : c.pv)[j] += q;
      (call ? c.cn : c.pn)[j] += Math.round(q * f);
      (call ? tape.cv : tape.pv)[k] += q;
      (call ? tape.cp : tape.pp)[k] += Math.round(q * f * P * 100);
      if (loud) {
        const share = rng.range(0.25, 0.7);
        o.prints.push({ t: t0 + rng.int(0, 299) * 1000, d: c.d, k: K, call, q: Math.max(1, Math.round(q * share)), px: P, buy: f >= 0, kind: rng.chance(b ? 0.75 : 0.4) ? 'sweep' : 'block', oi: (call ? c.co : c.po)[j], iv });
      }
      return q * f * 100 * delta;
    };

    for (const w of sizes) {
      const e = weightedIndex(cw, rng);
      const call = rng.chance(pCall);
      const c = live[e];
      const sdT = atm[e] * Math.sqrt(Math.max(tau[e], 3 / 365));
      let n = Math.round((S * Math.exp(sdT * ((call ? 0.4 : -0.4) + 0.85 * rng.normal()))) / c.step);
      if (rng.chance(0.4)) n = Math.round(n / 5) * 5;
      const j = clamp(n - c.k0, 0, c.co.length - 1);
      // 만기 주간: 숏 감마 계획이면 풋 매수가, 롱 감마 계획이면 콜 매도(커버드콜)가 늘어 지수 쪽 만기 계획과 방향이 같다
      const planTilt = !plan ? 0 : plan.gamma === 'short' ? (call ? 0 : 0.15 * plan.g) : call ? -0.15 * plan.g : 0;
      const f = clamp((call ? 0.2 : -0.2) * o.sent + 0.35 * rng.normal() + planTilt, -1, 1);
      const qty = (volume * w) / sz;
      hedge += trade(e, j, call, qty, f, qty > (daily / bars) * 1.6 && rng.chance(0.5));
      // 만기 계획과 종목 성향에서 오는 치우침은 천천히 쌓인 포지션이라 주가 충격에서는 뺀다
      if (planTilt) hedge -= qty * planTilt * 100 * (call ? 0.4 : -0.4);
    }
    if (b) {
      const e = live.findIndex((c) => c.d === b.d);
      if (e >= 0) {
        const c = live[e];
        const j0 = Math.round(b.k / c.step) - c.k0;
        const q = (daily / bars) * b.mult * Math.exp(0.4 * rng.normal());
        for (const [dj, w] of [
          [0, 0.7],
          [b.call ? 1 : -1, 0.3],
        ]) {
          const j = clamp(j0 + dj, 0, c.co.length - 1);
          crowd += trade(e, j, b.call, q * w, clamp(0.55 + 0.15 * rng.normal(), 0, 1), w > 0.5 || rng.chance(0.4));
        }
        b.q += Math.round(q);
        o.ivx += 0.0016 * b.mult * 0.4;
        addHeat(state, i, 0.12);
      }
    }
    o.ivx = clamp(o.ivx * 0.992, -0.3, 0.6);
    if (o.prints.length > PRINTS_KEEP) o.prints.splice(0, o.prints.length - PRINTS_KEEP);

    // ── 주가로 이어지는 길 ──
    const z = o.g / G_SCALE;
    let flow = IMPACT * sd * (hedge / adv);
    // 마지막 30분: 숏 감마면 그날 움직인 쪽으로 헤지가 몰린다
    const left = bars - k;
    if (z < 0 && left <= 7 && left > 1) flow += clamp(-z, 0, 2.5) * 0.012 * dayRet;
    // 만기일 마지막 두 시간: 롱 감마면 미결제약정이 가장 많은 행사가로 끌린다
    const exp = live.find((c) => c.d === si.tradingDay);
    if (exp && z > 0 && left <= 24) {
      const K = pinStrike(exp, S);
      if (K) flow += 0.03 * Math.min(1.5, z) * Math.log(K / S);
    }
    push(state, i, clamp(flow, -0.006, 0.006), 1, t1);
    if (b && crowd) {
      const A = clamp(IMPACT * sd * (crowd / adv), -0.012, 0.012);
      b.A += A;
      push(state, i, A, b.inf ? 0 : 1, t1);
    }
    // 전체 행사가를 훑는 계산이라 15분마다, 마지막 30분에는 5분마다 다시 잰다
    if (k % 3 === 0 || left <= 7) o.g = dealerGamma(o, S, base, i, t1, ctx);

    // 쏠림이 크면 시황 기사
    if (b && !b.told && bar - b.from >= 1 && b.mult >= 9) {
      b.told = true;
      crowdNews(nctx, o, b, i, S, daily, u, bars, k, rng);
    }
  }
}

function push(state: MarketState, i: number, A: number, R: number, t1: number) {
  // 헤지는 몇 분에 걸쳐 나오고, 정보가 없는 몫은 이틀쯤에 걸쳐 되돌아간다
  if (Math.abs(A) > 2e-5) state.impulses.push({ target: i, A, J: 0.35, tau: 6 * MIN, R, tauR: 2 * DAY, t0: t1 - 1 });
}

function weightedIndex(w: number[], rng: Rng): number {
  let x = rng.next() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) if ((x -= w[i]) <= 0) return i;
  return w.length - 1;
}

/** 지금 주가 2% 안에서 미결제약정이 가장 많은 행사가 */
export function pinStrike(c: OptChain, S: number): number | null {
  let best = 0;
  let K: number | null = null;
  for (let j = 0; j < c.co.length; j++) {
    const s = strikeOf(c, j);
    if (Math.abs(s / S - 1) > 0.02) continue;
    if (c.co[j] + c.po[j] > best) (best = c.co[j] + c.po[j]), (K = s);
  }
  return K;
}

export const strikeText = (k: number) => (Number.isInteger(k) ? k.toLocaleString('en-US') : k.toFixed(1));

function crowdNews(nctx: NewsContext, o: OptStock, b: OptBurst, i: number, S: number, daily: number, u: number, bars: number, k: number, rng: Rng) {
  const c = COMPANIES[i];
  const name = shortName(c.ticker, c.name);
  const side = b.call ? '콜옵션' : '풋옵션';
  const [, mm, dd] = b.d.split('-').map(Number);
  const v = b.call ? o.tape.cv : o.tape.pv;
  const recent = v.slice(b.from - nctx.bar - 1).reduce((x, y) => x + y, 0);
  const usual = (daily / bars) * u * (b.call ? 0.58 : 0.42) * (nctx.bar - b.from + 1);
  const x = Math.max(2, Math.round(recent / usual));
  const q = (Math.round(b.q / 100) * 100).toLocaleString('ko-KR');
  const K = strikeText(b.k);
  const chain = o.chains.find((h) => h.d === b.d);
  const oi = chain ? (b.call ? chain.co : chain.po)[Math.round(b.k / chain.step) - chain.k0] : 0;
  const h = rng.pick([`${name} ${K} ${side}에 매수 몰려… 평소의 ${x}배`, `${name} ${side} 거래 급증, ${mm}월 ${dd}일 만기 ${K}에 ${q}계약`, `${side} 큰손 움직였다… ${name} ${K} 행사가에 ${q}계약`]);
  void k;
  emit(nctx, {
    time: nctx.t0 + rng.int(200, 290) * 1000,
    category: 'market',
    source: 'NACSQ 파생 데스크',
    headline: h,
    body: `${mm}월 ${dd}일 만기 ${K} ${side}이 짧은 시간에 ${q}계약 거래됐다. 최근 같은 시간대의 ${x}배다. 이 행사가는 현재가보다 ${Math.abs((b.k / S - 1) * 100).toFixed(1)}% ${b.k >= S ? '위' : '아래'}에 있고, 전날까지 쌓인 미결제약정은 ${oi.toLocaleString('ko-KR')}계약이다. ${b.call ? '콜을 판 딜러는 헤지하려고 주식을 산다.' : '풋을 판 딜러는 헤지하려고 주식을 판다.'} 재료 없는 쏠림은 며칠 안에 되돌려지는 경우가 많다.`,
    certainty: '보도',
    importance: b.mult >= 15 ? 2 : 1,
    direct: { [c.ticker]: 0 },
    heat: { [c.ticker]: 0.4 },
  });
}
