// 가격 모델 계수와 초기 상태 (엔진 6장).
// r = β·M + γ·S + Σ e·c + σ·ε(t4) + N(뉴스) + κ(lnV − lnP)Δt

import { ALL_COMPANIES, COMPANIES, SECTOR_LIST, exposureCoefs, floatRatios, sectorLoadings, setListedCount, sharesOf, type SectorCode } from './data/companies';
import { DAY, barOf } from './calendar';
import { initPandora } from './arcs';
import { initSideArcs } from './sideArcs';
import { initFutures } from './futures';
import { initIpo, listedCountAt } from './ipo';
import { rebalanceIndex } from './indexCalc';
import { nextRdaGuidance, nextWakandaMeeting } from './news';
import { Rng, STREAM } from './rng';
import type { MarketState, RegimeKind } from './types';

export const STATE_VERSION = 2;

export const REGIMES: Record<RegimeKind, { mu: number; vol: number; dur: [number, number]; eps: number; label: string }> = {
  bull: { mu: 0.14, vol: 0.1, dur: [2, 4], eps: 0.03, label: '강세' },
  normal: { mu: 0.07, vol: 0.12, dur: [1, 3], eps: 0.0, label: '평시' },
  correction: { mu: -0.15, vol: 0.18, dur: [2 / 12, 6 / 12], eps: -0.06, label: '조정' },
  crisis: { mu: -0.5, vol: 0.3, dur: [1 / 12, 9 / 12], eps: -0.2, label: '위기' },
};

const TRANSITIONS: Record<RegimeKind, [RegimeKind[], number[]]> = {
  bull: [['normal', 'correction', 'crisis'], [0.55, 0.38, 0.07]],
  normal: [['bull', 'correction', 'crisis'], [0.42, 0.46, 0.12]],
  correction: [['normal', 'bull', 'crisis'], [0.55, 0.3, 0.15]],
  crisis: [['bull', 'normal'], [0.6, 0.4]],
};

const BARS_PER_CAL_YEAR = (365.25 * DAY) / (5 * 60_000);

export function nextRegime(seed: number, bar: number, cur: RegimeKind): { kind: RegimeKind; endBar: number } {
  const rng = Rng.of(seed, STREAM.regime, bar);
  const [opts, w] = TRANSITIONS[cur];
  const kind = rng.weighted(opts, w);
  const [lo, hi] = REGIMES[kind].dur;
  return { kind, endBar: bar + Math.round(rng.range(lo, hi) * BARS_PER_CAL_YEAR) };
}

/** 섹터 팩터 연 변동성 */
export const SECTOR_VOL = 0.08;
export const SECTOR_KEYS: SectorCode[] = [...SECTOR_LIST, 'FIN'];

export interface StaticCtx {
  beta: Float64Array;
  idio: Float64Array;
  growth: Float64Array;
  kappa: Float64Array;
  vibE: Float64Array;
  unoE: Float64Array;
  sectorLoads: [number, number][][];
  shares: Float64Array;
  floatShares: Float64Array;
  band: Float64Array;
  /** 정규장 기준 호가 스프레드 (bp) */
  spreadBps: Float64Array;
  /** 한 호가 잔량 기준 (주) */
  levelQty: Float64Array;
  /** 하루 회전율 */
  turnover: Float64Array;
  /** 총 변동성 근사 (틱 노이즈용) */
  totalVol: Float64Array;
}

/** 앞으로 상장할 회사까지 모두 (ALL_COMPANIES 순서). 신규 상장사의 유동주식·회전율은 ipo.ts syncListings가 바마다 맞춘다 */
export function buildCtx(): StaticCtx {
  const N = ALL_COMPANIES.length;
  const fr = floatRatios();
  const ctx: StaticCtx = {
    beta: new Float64Array(N),
    idio: new Float64Array(N),
    growth: new Float64Array(N),
    kappa: new Float64Array(N),
    vibE: new Float64Array(N),
    unoE: new Float64Array(N),
    sectorLoads: [],
    shares: new Float64Array(N),
    floatShares: new Float64Array(N),
    band: new Float64Array(N),
    spreadBps: new Float64Array(N),
    levelQty: new Float64Array(N),
    turnover: new Float64Array(N),
    totalVol: new Float64Array(N),
  };
  ALL_COMPANIES.forEach((c, i) => {
    ctx.beta[i] = c.beta;
    ctx.idio[i] = c.idio;
    ctx.growth[i] = c.growth;
    ctx.kappa[i] = Math.LN2 / c.halfLife;
    const e = exposureCoefs(c);
    ctx.vibE[i] = e.vib;
    ctx.unoE[i] = e.uno;
    ctx.sectorLoads.push(Object.entries(sectorLoadings(c)).map(([s, g]) => [SECTOR_KEYS.indexOf(s as SectorCode), g ?? 0]));
    ctx.shares[i] = sharesOf(c);
    ctx.floatShares[i] = ctx.shares[i] * fr[i];
    const large = c.capT >= 2.0;
    ctx.band[i] = large ? 0.05 : 0.1;
    ctx.spreadBps[i] = c.capT >= 5 ? 2 : c.capT >= 1.5 ? 5 : 10;
    ctx.levelQty[i] = ctx.floatShares[i] * 0.00002;
    ctx.turnover[i] = c.capT >= 5 ? 0.0035 : c.capT >= 1.5 ? 0.005 : 0.008;
    ctx.totalVol[i] = Math.sqrt(c.beta * c.beta * 0.15 * 0.15 + SECTOR_VOL * SECTOR_VOL + c.idio * c.idio);
  });
  return ctx;
}

/** LULD 밴드: 3 NUD 이하 ±20% */
export function luldBand(ctx: StaticCtx, i: number, price: number): number {
  return price <= 3 ? 0.2 : ctx.band[i];
}

/**
 * 시뮬레이션 첫 상태. 과거 차트 마지막 종가(= V5 기준가)에서 출발한다.
 * startTime: 마지막 정규장 마감 시각.
 */
export function createInitialState(seed: number, startTime: number, ctx: StaticCtx): MarketState {
  setListedCount(listedCountAt(startTime));
  const rng = Rng.of(seed, STREAM.init);
  const stocks = COMPANIES.map((c) => {
    const lnP = Math.log(c.price);
    return {
      lnP,
      lnV: lnP + Math.max(-0.15, Math.min(0.15, 0.07 * rng.normal())),
      newsSettled: 0,
      newsFresh: 0,
      newsApplied: 0,
      display: c.price,
      prevClose: c.price,
      dayOpen: c.price,
      dayHigh: c.price,
      dayLow: c.price,
      dayVolume: 0,
      dayValue: 0,
      refAvg: c.price,
      haltUntil: 0,
      haltReason: '',
      luldOut: 0,
      moveFlag: 0,
      lastHeadline: '',
    };
  });
  const floatCaps = COMPANIES.map((c, i) => c.price * ctx.floatShares[i]);
  const level = 4960;
  const calc = rebalanceIndex(floatCaps, level);
  const startBar = barOf(startTime);
  const firstRegime = rng.weighted<RegimeKind>(['normal', 'bull'], [0.7, 0.3]);
  const vib = { lnRef: Math.log(9000), lnD: 0, lnS: 0, x: 0, volMul: 1, display: 9000, prevClose: 9000, dayOpen: 9000 };
  const uno = { lnRef: Math.log(20000), lnD: 0, lnS: 0, x: 0, volMul: 1, display: 20000, prevClose: 20000, dayOpen: 20000 };
  const state: MarketState = {
    version: STATE_VERSION,
    seed,
    bar: startBar,
    regime: { kind: firstRegime, endBar: startBar + Math.round(rng.range(0.4, 1.8) * BARS_PER_CAL_YEAR) },
    marketVol: 1,
    stocks,
    vib,
    uno,
    lastOpenLnVib: Math.log(9000),
    lastOpenLnUno: Math.log(20000),
    impulses: [],
    pending: {},
    index: { calc, level, prevClose: level, dayOpen: level, dayHigh: level, dayLow: level },
    cb: { day: null, level: 0, haltUntil: 0, closedForDay: false },
    tradingDay: null,
    lastSession: 'closed',
    pandora: initPandora(seed, startTime),
    sideArcs: initSideArcs(seed, startTime),
    schedule: {
      nextCargo: startTime + rng.range(5, 35) * DAY,
      cargoSeq: 412,
      wakandaAt: nextWakandaMeeting(startTime),
      wakandaConsensus: null,
      wakandaRumors: 0,
      wakandaPrePriced: 0,
      rdaGuidanceAt: nextRdaGuidance(startTime),
      followUps: [],
    },
    futures: initFutures(seed, startTime, level, 9000, 20000),
    newsSeq: 1,
    postSeq: 1,
  };
  initIpo(state, startTime);
  return state;
}

export { SECTOR_LIST };
