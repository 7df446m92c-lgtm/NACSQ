// 한 바(5분) 시뮬레이션. 실시간이든 따라잡기든 같은 함수가 돌기 때문에
// 같은 시각의 시장은 앱을 켜 두었든 꺼 두었든 같다 (플레이어 주문은 가격을 움직이지 않음).
//
// 순서: 세션 전환 → 레짐 → 뉴스·아크 → 충격 커널 → 원자재 → 종목 가격 → 초 단위 틱(LULD·서킷브레이커)
//       → 지수·당일 통계 → 시황 뉴스 → NUX Space 글

import { shortName } from './data/nicknames';
import { ALL_COMPANIES, COMPANIES, N } from './data/companies';
import {
  BAR_MS,
  COMMODITY_BARS_PER_YEAR,
  MIN,
  OPEN_BARS_PER_YEAR,
  SESSION_BARS,
  SESSION_LABEL,
  TICKS_PER_BAR,
  barStart,
  barVarFraction,
  etWall,
  isCommodityOpen,
  parseYmd,
  sessionAt,
  type Session,
} from './calendar';
import { stepPandora } from './arcs';
import { stepSideArcs } from './sideArcs';
import { generatePosts } from './community';
import { rebalanceIndex } from './indexCalc';
import { REGIMES, SECTOR_KEYS, SECTOR_VOL, luldBand, nextRegime, type StaticCtx } from './model';
import { noteIssues } from './ledger';
import { COMMODITY_EPS, UNO_TARGET, VIB_TARGET, emit, generateBarNews, type NewsContext } from './news';
import { stepReadings } from './reading';
import { closeRecords, recordFlow, stepRecords, watchRecords, type PastCloses } from './records';
import { stepFilings } from './filingNews';
import { stepEtf } from './etfNews';
import { stepEgm } from './egm';
import type { CloseAt } from './filings';
import { Rng, STREAM, strKey } from './rng';
import { cmMarketVolMul, cmSectorVolMul, cmStressLevel, decayCmStress } from './commodityShock';
import { CM_BY_TARGET, CM_KEYS, Y_BY_TARGET, cmExposure, cmMoveSinceOpen, ensureOpexPlan, futValues, indexWeighted, opexEffect, rateSens, stepFutures, unoCurve, yMoveSinceOpen, type CmKey, type FutKey, type YKey } from './futures';
import { joinIndex, stepIpo, stepOutside, syncListings } from './ipo';
import { ensureOptions, gammaVolMul, settleOptions, stepOptions } from './options';
import type { Bar, CommodityState, DailyBar, Impulse, MarketState, NewsItem, Post } from './types';

export interface HaltEvent {
  stock: number; // -1 = 시장 전체
  from: number;
  until: number;
  reason: string;
}

export interface BarResult {
  bar: number;
  start: number;
  session: Session;
  tradingDay: string | null;
  light: boolean;
  /** 종목별 초당 화면 가격 (300개). 장이 닫혔거나 가벼운 모드면 null */
  ticks: Float32Array[] | null;
  indexTicks: Float32Array | null;
  halted: Uint8Array[] | null;
  ohlc: Bar[];
  indexBar: Bar;
  /** 이 바가 시작될 때의 당일 거래량·거래대금·고가·저가 (틱 보간용) */
  dayVolStart: Float64Array;
  dayValStart: Float64Array;
  dayHighStart: Float64Array;
  dayLowStart: Float64Array;
  /** 바 시작 가격 (직전 화면 가격) */
  openStart: Float64Array;
  indexStart: number;
  /** 바 시작 시점의 지수 당일 고가·저가 */
  indexHighStart: number;
  indexLowStart: number;
  vib: number;
  uno: number;
  /** 바 끝 선물 시세 */
  fut: Record<FutKey, number> | null;
  /** 선물이 열려 있던 바인가 */
  futOpen: boolean;
  news: NewsItem[];
  posts: Post[];
  halts: HaltEvent[];
  dailyClose: { day: string; stocks: DailyBar[]; index: DailyBar; vib: number; uno: number; fut: Record<FutKey, number> | null } | null;
  /** 이 바에서 주식이 움직였나 */
  stocksOpen: boolean;
}

export interface SimOptions {
  light?: boolean;
  community?: boolean;
  /** 최근 뉴스 (커뮤니티 반응용) */
  recentNews?: NewsItem[];
  tenYearReturn?: () => number | null;
  /** 종목의 지난 정규장 종가 전부. 없으면 신고가 규칙을 쓰지 않는다 */
  past?: (i: number) => PastCloses;
  /** 분기 말 종가표. 없으면 13F 기사를 내지 않는다 */
  filings?: () => CloseAt;
  /** 평소 시장의 하루 거래대금 (etfPlan.ts usualValue). 없으면 유동주식과 회전율로 어림한다 */
  usual?: () => number;
}

const COMMODITY_PARAMS = {
  vib: { vol: 0.3, halfLife: 4.5 / 12, eps: COMMODITY_EPS.VIB, gD: 0.025, target: VIB_TARGET },
  uno: { vol: 0.47, halfLife: 2 / 12, eps: COMMODITY_EPS.UNO, gD: 0.03, target: UNO_TARGET },
};

export function commodityLn(c: CommodityState, eps: number): number {
  return c.lnRef + (c.lnD - c.lnS) / eps + c.x;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

const CM_EXPO = ALL_COMPANIES.map((_, i) => cmExposure(i));
const RATE_SENS = ALL_COMPANIES.map((_, i) => rateSens(i));
void CM_KEYS;

function isThirdFridayRebalance(day: string): boolean {
  const { y, m, d } = parseYmd(day);
  if (m % 3 !== 0) return false;
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const third = 1 + ((5 - first + 7) % 7) + 14;
  return d === third;
}

function pct(x: number): string {
  const v = Math.round(x * 10000) / 100;
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
}

const decayCache = new Map<number, number>();
function decayOf(tau: number): number {
  let v = decayCache.get(tau);
  if (v === undefined) {
    v = Math.exp(-BAR_MS / tau);
    decayCache.set(tau, v);
  }
  return v;
}

function addPending(pending: Record<string, number>, target: number, tau: number, amount: number) {
  if (Math.abs(amount) < 1e-9) return;
  const key = `${target}|${Math.round(tau)}`;
  pending[key] = (pending[key] ?? 0) + amount;
}

/** 고유 변동성 중 뉴스가 아닌 잡음 몫 (나머지는 뉴스·실적이 채운다) */
const IDIO_NOISE = 0.65;

/**
 * 정규장 시간대별 거래량 배수 (평균 1). 개장 직후가 가장 많고 점심 무렵 가장 적다가 마감 전에 다시 늘고,
 * 마지막 5분(종가 단일가)에 하루 거래량의 약 15%가 몰린다 (미국 시장 마감 경매 비중 참고).
 */
const volShapeCache = new Map<number, Float64Array>();
/** 정규장 시간대별 분산 배수 (평균 1). 개장 직후 약 3.5배 → 1시간 뒤 1배 → 점심 0.8배 → 마감 전 소폭 상승 */
export function intradayVolShape(minute: number, sessionMin: number): number {
  const bars = Math.max(1, Math.round(sessionMin / 5));
  let w = volShapeCache.get(bars);
  if (!w) {
    w = new Float64Array(bars);
    for (let k = 0; k < bars; k++) {
      const m = k * 5 + 2.5;
      w[k] = 0.75 + 3.6 * Math.exp(-m / 22) + 0.9 * Math.exp(-(sessionMin - m) / 25);
    }
    const mean = w.reduce((a, b) => a + b, 0) / bars;
    for (let k = 0; k < bars; k++) w[k] /= mean;
    volShapeCache.set(bars, w);
  }
  return w[Math.min(bars - 1, Math.max(0, Math.floor(minute / 5)))];
}

const shapeCache = new Map<number, Float64Array>();
export function intradayShape(minute: number, sessionMin: number): number {
  const bars = Math.max(1, Math.round(sessionMin / 5));
  let w = shapeCache.get(bars);
  if (!w) {
    w = new Float64Array(bars);
    for (let k = 0; k < bars; k++) {
      const m = k * 5;
      w[k] = 0.55 + 2.4 * Math.exp(-m / 22) + 1.1 * Math.exp(-(sessionMin - 5 - m) / 35);
    }
    let rest = 0;
    for (let k = 0; k < bars - 1; k++) rest += w[k];
    // 마지막 바를 전체의 15%로
    w[bars - 1] = (0.15 / 0.85) * rest;
    const mean = (rest + w[bars - 1]) / bars;
    for (let k = 0; k < bars; k++) w[k] /= mean;
    shapeCache.set(bars, w);
  }
  return w[Math.min(bars - 1, Math.max(0, Math.floor(minute / 5)))];
}

/** 급등락 기사 본문: 같은 방향의 회사 소식이 하루 안에 있었으면 그 소식, 경쟁사 소식의 여파면 그 해석, 지수도 함께 움직였으면 시장 전반, 아니면 재료 없음 */
function moveBody(s: MarketState['stocks'][number], chg: number, idxChg: number, now: number): string {
  const dir = chg > 0 ? 1 : -1;
  if (s.lastCause && s.lastCause.dir === dir && now - s.lastCause.time < 24 * 60 * MIN) return `앞서 "${s.lastCause.headline.replace('[루머] ', '')}" ${s.lastCause.headline.startsWith('[루머]') ? '소문이 돌았다' : '소식이 나왔다'}.`;
  if (s.echo && s.echo.dir === dir && now - s.echo.time < 24 * 60 * MIN) return s.echo.text;
  if (idxChg * dir > 0.012) return `NACSQ Composite도 ${pct(idxChg)} 움직이며 시장 전반이 같은 방향으로 흘렀다.`;
  return '뚜렷한 재료 없이 수급으로 움직였다.';
}

export function simulateBar(state: MarketState, ctx: StaticCtx, bar: number, opts: SimOptions = {}): BarResult {
  if (bar !== state.bar) throw new Error(`bar mismatch: state at ${state.bar}, asked ${bar}`);
  const seed = state.seed;
  const t0 = barStart(bar);
  const t1 = t0 + BAR_MS;
  const si = sessionAt(t0);
  const rawSession = si.session;
  const items: NewsItem[] = [];
  const nctx: NewsContext = { state, bar, t0, session: rawSession, items, past: opts.past };
  let dailyClose: BarResult['dailyClose'] = null;
  const halts: HaltEvent[] = [];
  const light = !!opts.light;

  // ── 신규 상장: 첫 거래 시각이 된 종목을 넣는다 ──
  syncListings(state, ctx, t0);

  // ── A. 세션 전환 ──
  if (state.lastSession === 'regular' && rawSession !== 'regular') {
    dailyClose = finalizeRegular(state, ctx, t0, nctx);
    stepOutside(state, dailyClose!.day, t0);
    if (opts.past) closeRecords(state, t0, dailyClose!.day, opts.past);
  }
  if (rawSession !== 'closed' && si.tradingDay !== state.tradingDay) {
    startTradingDay(state, si.tradingDay!);
    settleOptions(state, ctx, t0);
  }
  const cbClosed = rawSession === 'regular' && state.cb.closedForDay && state.cb.day === si.tradingDay;
  const session: Session = cbClosed ? 'closed' : rawSession;
  if (rawSession !== 'closed' && rawSession !== state.lastSession && !cbClosed) {
    const chg = state.index.prevClose > 0 ? state.index.level / state.index.prevClose - 1 : 0;
    emit(nctx, {
      time: t0,
      category: 'market',
      source: 'NACSQ 시황',
      headline: `${SESSION_LABEL[rawSession]} 개장 · NACSQ Composite ${state.index.level.toFixed(2)} (${pct(chg)})`,
      body: rawSession === 'regular' ? '정규장이 열렸다. 장외 뉴스가 시가에 반영된다.' : rawSession === 'day' ? '데이마켓은 지정가 주문만 받는다. 호가가 얇다.' : '프리마켓은 지정가만 받고, LULD 밴드 밖 주문은 거부된다.',
      certainty: '공식',
    });
  }

  // ── B. 레짐 ──
  if (bar >= state.regime.endBar) state.regime = nextRegime(seed, bar, state.regime.kind);
  const reg = REGIMES[state.regime.kind];

  // ── C. 뉴스·아크 ──
  decayCmStress(state, bar);
  generateBarNews(nctx);
  stepPandora(nctx, opts.tenYearReturn ?? (() => null));
  stepSideArcs(nctx);
  stepIpo(nctx, ctx);
  stepRecords(nctx, opts.past);
  stepFilings(nctx, opts.filings);
  stepEtf(nctx, ctx, si, dailyClose, opts.usual?.());
  stepEgm(nctx);
  noteIssues(state, items, t0);

  // ── D. 충격 커널 ──
  // N(t) = A[J + (1−J)(1−e^{−Δ/τ}) − R(1−e^{−Δ/τR})]
  // 즉시분(J)은 나온 바에 넣고, 남은 지수 감쇠분은 시상수별 칸(pending)에 합쳐 바마다 풀어 준다.
  const dN = new Float64Array(N);
  const jumpAt = new Int16Array(N).fill(-1);
  let dVibX = 0;
  let dUnoX = 0;
  const dCm: Record<CmKey, number> = { CL: 0 };
  const dY: Record<YKey, number> = { US2Y: 0, US10Y: 0 };
  const deliver = (target: number, d: number) => {
    if (target >= 0) dN[target] += d;
    else if (target === VIB_TARGET) dVibX += d;
    else if (target === UNO_TARGET) dUnoX += d;
    else if (CM_BY_TARGET[target]) dCm[CM_BY_TARGET[target]] += d;
    else if (Y_BY_TARGET[target]) dY[Y_BY_TARGET[target]] += d;
  };
  // 1) 이전 바에서 넘어온 몫
  for (const key in state.pending) {
    const P = state.pending[key];
    const bar_ = key.indexOf('|');
    const target = Number(key.slice(0, bar_));
    const tau = Number(key.slice(bar_ + 1));
    const keepFrac = decayOf(tau);
    deliver(target, P * (1 - keepFrac));
    const rest = P * keepFrac;
    if (Math.abs(rest) < 1e-7) delete state.pending[key];
    else state.pending[key] = rest;
  }
  // 2) 이번 바에 나온 충격
  const later: Impulse[] = [];
  for (const p of state.impulses) {
    if (p.t0 >= t1) {
      later.push(p);
      continue;
    }
    const dt = t1 - p.t0;
    const eF = Math.exp(-dt / p.tau);
    const eR = p.R ? Math.exp(-dt / p.tauR) : 1;
    deliver(p.target, p.A * (p.J + (1 - p.J) * (1 - eF) - p.R * (1 - eR)));
    addPending(state.pending, p.target, p.tau, p.A * (1 - p.J) * eF);
    if (p.R) addPending(state.pending, p.target, p.tauR, -p.A * p.R * eR);
    if (p.target >= 0 && p.t0 >= t0 && Math.abs(p.A) > 0.004) {
      const s = Math.floor((p.t0 - t0) / 1000);
      if (jumpAt[p.target] < 0 || s < jumpAt[p.target]) jumpAt[p.target] = s;
    }
  }
  state.impulses = later;
  for (let i = 0; i < N; i++) state.stocks[i].newsFresh += dN[i];

  // ── E. 원자재 ──
  const cOpen = isCommodityOpen(t0);
  const crng = Rng.of(seed, STREAM.commodity, bar);
  stepCommodity(state.vib, COMMODITY_PARAMS.vib, cOpen, dVibX, crng, t0);
  stepCommodity(state.uno, COMMODITY_PARAMS.uno, cOpen, dUnoX, crng, t0);
  const stocksOpenNow = session !== 'closed';
  if (state.futures)
    stepFutures(state, t0, {
      stocksOpen: stocksOpenNow,
      dX: dCm,
      dY,
      overnightNews: stocksOpenNow ? 0 : indexWeighted(state, ctx.floatShares, dN),
      crisis: state.regime.kind === 'crisis' ? 1 : state.regime.kind === 'correction' ? 0.3 : 0,
      rng: Rng.of(seed, strKey('futures'), bar),
    });

  // ── F. 종목 가격 ──
  const stocksOpen = session !== 'closed';
  const lnOpen = new Float64Array(N);
  const rNews = new Float64Array(N);
  const rBar = new Float64Array(N);
  for (let i = 0; i < N; i++) lnOpen[i] = state.stocks[i].lnP;
  // 정규장 안에서도 개장 후 1시간이 가장 출렁이고 점심 무렵 잠잠하다 (하루 전체 분산은 그대로)
  // 옵션 만기: 만기 주·만기일·다음 월요일의 분산과 거래량 배수
  const opexPlan = ensureOpexPlan(state, t0);
  const opex = opexEffect(opexPlan, t0, si);
  const options = ensureOptions(state, ctx, t0);
  const varfrac = barVarFraction(session) * (session === 'regular' ? intradayVolShape((t0 - si.start) / MIN, (si.end - si.start) / MIN) : 1) * opex.v;
  if (stocksOpen) {
    const dt = 1 / OPEN_BARS_PER_YEAR;
    const mrng = Rng.of(seed, STREAM.market, bar);
    const eM = mrng.t4();
    // 원자재 스트레스(큰 원유·비브라늄·언옵테늄 충격, 유가가 평소에서 크게 벗어난 상태)는 시장 전체와 노출 업종의 출렁임을 키운다
    const cmS = cmStressLevel(state);
    const M = reg.mu * dt + reg.vol * state.marketVol * cmMarketVolMul(cmS) * Math.sqrt(varfrac) * eM;
    state.marketVol = Math.min(2.5, Math.max(0.7, Math.sqrt(0.985 * state.marketVol ** 2 + 0.015 * eM * eM)));
    const eS = SECTOR_KEYS.map((k) => SECTOR_VOL * cmSectorVolMul(cmS, k) * Math.sqrt(varfrac) * mrng.t4());
    const lnVib = commodityLn(state.vib, COMMODITY_PARAMS.vib.eps);
    const lnUno = commodityLn(state.uno, COMMODITY_PARAMS.uno.eps);
    const cVib = lnVib - state.lastOpenLnVib;
    const cUno = lnUno - state.lastOpenLnUno;
    state.lastOpenLnVib = lnVib;
    state.lastOpenLnUno = lnUno;
    const cCm = state.futures ? cmMoveSinceOpen(state) : null;
    const cY = state.futures ? yMoveSinceOpen(state) : null;
    const phi = session === 'regular' ? 1 : 0.5;
    const irng = Rng.of(seed, STREAM.idio, bar);
    for (let i = 0; i < N; i++) {
      const s = state.stocks[i];
      const target = s.newsSettled + phi * s.newsFresh;
      const rN = target - s.newsApplied;
      s.newsApplied = target;
      let sec = 0;
      for (const [k, g] of ctx.sectorLoads[i]) sec += g * eS[k];
      let comm = ctx.vibE[i] * cVib + ctx.unoE[i] * cUno;
      if (COMPANIES[i].ticker === 'BRAY' && cUno > 0.01) comm += 0.15 * cUno;
      if (cCm) for (const [k, e] of Object.entries(CM_EXPO[i]) as [CmKey, number][]) comm += e * cCm[k];
      // 국채 금리: 10년물이 오르면 할인율이 올라 성장주부터 빠진다. 금융은 장단기 차이가 벌어지면 웃는다
      if (cY) comm += RATE_SENS[i].d10 * cY.US10Y + RATE_SENS[i].curve * (cY.US10Y - cY.US2Y);
      const thin = session === 'regular' ? 1 : 1.15;
      // 옵션 딜러의 헤지 재조정: 숏 감마면 움직임이 커지고 롱 감마면 작아진다
      const gm = session === 'regular' ? gammaVolMul(options.s[i], opex.v !== 1) : 1;
      // 최고가 바로 아래에서는 잠잠하고, 넘어서면 며칠 동안 출렁이며 조금 더 간다
      const rec = recordFlow(state, i);
      const r =
        gm * (rec.beta * ctx.beta[i] * M + sec + rec.idio * ctx.idio[i] * IDIO_NOISE * (1 + (s.earnVol ?? 0)) * thin * Math.sqrt(varfrac) * irng.t4()) +
        comm +
        rN +
        (session === 'regular' ? rec.drift : 0) +
        ctx.kappa[i] * (s.lnV - s.lnP) * dt;
      s.lnV += (ctx.growth[i] + reg.eps) * dt;
      s.lnP += r;
      rNews[i] = rN;
      rBar[i] = r;
    }
  }

  // ── F2. 개별 종목 옵션 (정규장만). 딜러 헤지가 만드는 주가 충격은 다음 바부터 들어간다
  if (session === 'regular') stepOptions(nctx, ctx, si, rBar, rNews, opex.v !== 1 ? opexPlan : null);

  // ── G. 틱 ──
  const dayVolStart = new Float64Array(N);
  const dayValStart = new Float64Array(N);
  const dayHighStart = new Float64Array(N);
  const dayLowStart = new Float64Array(N);
  const openStart = new Float64Array(N);
  const indexStart = state.index.level;
  const indexHighStart = state.index.dayHigh;
  const indexLowStart = state.index.dayLow;
  for (let i = 0; i < N; i++) {
    const s = state.stocks[i];
    dayVolStart[i] = s.dayVolume;
    dayValStart[i] = s.dayValue;
    dayHighStart[i] = s.dayHigh;
    dayLowStart[i] = s.dayLow;
    openStart[i] = s.display;
  }
  const coef = new Float64Array(N);
  for (let i = 0; i < N; i++) coef[i] = (state.index.calc.factors[i] * ctx.floatShares[i]) / state.index.calc.divisor;

  let ticks: Float32Array[] | null = null;
  let indexTicks: Float32Array | null = null;
  let halted: Uint8Array[] | null = null;
  const ohlc: Bar[] = [];
  let indexBar: Bar;
  const vrng = Rng.of(seed, STREAM.volume, bar);
  const barVol = new Float64Array(N);
  const activity = new Float64Array(N).fill(1);
  if (stocksOpen) {
    // 바 거래량: 정규장은 개장 직후와 마감 직전(종가 단일가)에 몰리는 U자, 뉴스·실적 같은 사건이 있으면 열기만큼 늘어난다
    const minuteOfSession = (t0 - si.start) / MIN;
    const sessionMin = (si.end - si.start) / MIN;
    const uShape = session === 'regular' ? intradayShape(minuteOfSession, sessionMin) : 1;
    const share = session === 'regular' ? 0.75 : session === 'pre' ? 0.15 : 0.1;
    for (let i = 0; i < N; i++) {
      const daily = ctx.floatShares[i] * ctx.turnover[i];
      const act = 1 + 25 * Math.abs(rBar[i]) * Math.sqrt(SESSION_BARS[session]);
      const heat = state.stocks[i].volHeat ?? 0;
      activity[i] = act * (1 + heat);
      barVol[i] = Math.round(((daily * share) / SESSION_BARS[session]) * uShape * opex.vol * recordFlow(state, i).volume * act * (1 + heat) * Math.exp(0.3 * vrng.normal()));
    }
  }
  // 열기는 장이 열려 있을 때 빨리(약 1시간), 닫혀 있을 때는 천천히 식는다 (밤사이 실적은 다음 날 개장까지 뜨겁다)
  // 실적 뒤 커진 변동성은 정규장 하루 반이 지나면 절반으로 준다
  const calm = session === 'regular' ? Math.pow(0.5, 1 / (1.5 * 78)) : 1;
  const cool = Math.exp(-BAR_MS / (stocksOpen ? (session === 'regular' ? 70 : 120) * MIN : 14 * 60 * MIN));
  for (let i = 0; i < N; i++) {
    const s = state.stocks[i];
    if (s.volHeat) s.volHeat = s.volHeat * cool < 0.01 ? 0 : s.volHeat * cool;
    if (s.earnVol) s.earnVol = s.earnVol * calm < 0.02 ? 0 : s.earnVol * calm;
  }

  if (stocksOpen && !light) {
    ticks = [];
    halted = [];
    indexTicks = new Float32Array(TICKS_PER_BAR);
    const paths: Float64Array[] = [];
    const trng = Rng.of(seed, STREAM.tick, bar);
    for (let i = 0; i < N; i++) {
      const sigTick = (ctx.totalVol[i] * Math.sqrt(varfrac)) / Math.sqrt(TICKS_PER_BAR) * 0.9;
      const w = new Float64Array(TICKS_PER_BAR + 1);
      for (let k = 1; k <= TICKS_PER_BAR; k++) w[k] = w[k - 1] + sigTick * trng.normal();
      const total = state.stocks[i].lnP - lnOpen[i];
      const jump = jumpAt[i] >= 0 ? rNews[i] : 0;
      const ja = jumpAt[i];
      const path = new Float64Array(TICKS_PER_BAR);
      for (let k = 1; k <= TICKS_PER_BAR; k++) {
        const f = k / TICKS_PER_BAR;
        path[k - 1] = lnOpen[i] + (total - jump) * f + (ja >= 0 && k - 1 >= ja ? jump : 0) + (w[k] - f * w[TICKS_PER_BAR]);
      }
      paths.push(path);
      ticks.push(new Float32Array(TICKS_PER_BAR));
      halted.push(new Uint8Array(TICKS_PER_BAR));
    }
    const luldOn = session === 'day' || session === 'regular';
    const sumDisp = new Float64Array(N);
    const cntDisp = new Int32Array(N);
    let cbHaltUntil = state.cb.haltUntil;
    let closedNow = false;
    let levelEnd = 0;
    for (let k = 0; k < TICKS_PER_BAR; k++) {
      const tt = t0 + (k + 1) * 1000;
      let level = 0;
      for (let i = 0; i < N; i++) {
        const s = state.stocks[i];
        const frozen = closedNow || s.haltUntil > tt || cbHaltUntil > tt;
        let disp = s.display;
        if (frozen) {
          halted[i][k] = 1;
        } else {
          if (s.haltUntil > 0 && s.haltUntil <= tt) {
            s.haltUntil = 0;
            s.haltReason = '';
            s.refAvg = round2(Math.exp(paths[i][k]));
          }
          disp = Math.max(0.01, round2(Math.exp(paths[i][k])));
          if (luldOn && s.refAvg > 0) {
            const band = luldBand(ctx, i, s.refAvg);
            if (Math.abs(disp / s.refAvg - 1) > band) {
              s.luldOut++;
              if (s.luldOut > 15) {
                s.haltUntil = tt + 5 * MIN;
                s.haltReason = 'LULD';
                s.luldOut = 0;
                halts.push({ stock: i, from: tt, until: s.haltUntil, reason: 'LULD' });
              }
            } else s.luldOut = 0;
          }
          sumDisp[i] += disp;
          cntDisp[i]++;
        }
        s.display = disp;
        ticks[i][k] = disp;
        level += coef[i] * disp;
      }
      indexTicks[k] = level;
      levelEnd = level;
      // 서킷브레이커 (정규장, 전일 지수 종가 대비)
      if (session === 'regular' && !closedNow && state.index.prevClose > 0) {
        const drop = level / state.index.prevClose - 1;
        const late = si.end - tt <= 35 * MIN;
        let fired = 0;
        if (drop <= -0.2 && state.cb.level < 3) fired = 3;
        else if (drop <= -0.13 && state.cb.level < 2 && !late) fired = 2;
        else if (drop <= -0.07 && state.cb.level < 1 && !late) fired = 1;
        if (fired) {
          state.cb.level = fired;
          state.cb.day = si.tradingDay;
          if (fired === 3) {
            state.cb.closedForDay = true;
            closedNow = true;
            halts.push({ stock: -1, from: tt, until: si.end, reason: '서킷브레이커 3단계' });
          } else {
            cbHaltUntil = tt + 15 * MIN;
            state.cb.haltUntil = cbHaltUntil;
            halts.push({ stock: -1, from: tt, until: cbHaltUntil, reason: `서킷브레이커 ${fired}단계` });
          }
        }
      }
    }
    for (let i = 0; i < N; i++) {
      const s = state.stocks[i];
      if (cntDisp[i] > 0) s.refAvg = sumDisp[i] / cntDisp[i];
      const tk = ticks[i];
      let h = -Infinity;
      let l = Infinity;
      for (let k = 0; k < TICKS_PER_BAR; k++) {
        if (tk[k] > h) h = tk[k];
        if (tk[k] < l) l = tk[k];
      }
      ohlc.push({ t: t0, o: tk[0], h, l, c: tk[TICKS_PER_BAR - 1], v: barVol[i] });
    }
    let ih = -Infinity;
    let il = Infinity;
    for (let k = 0; k < TICKS_PER_BAR; k++) {
      ih = Math.max(ih, indexTicks[k]);
      il = Math.min(il, indexTicks[k]);
    }
    indexBar = { t: t0, o: indexTicks[0], h: ih, l: il, c: levelEnd, v: 0 }; // indexTicks는 32비트라 끝값을 그대로 쓰면 가벼운 모드와 조금씩 어긋난다
  } else if (stocksOpen) {
    // 가벼운 모드 (7일보다 오래된 부재 구간): 틱 없이 종가만, 고가·저가는 근사
    const lrng = Rng.of(seed, STREAM.tick, bar, 1);
    let lo = 0;
    let lc = 0;
    for (let i = 0; i < N; i++) {
      const s = state.stocks[i];
      const o = s.display;
      const c = s.haltUntil > t1 ? o : Math.max(0.01, round2(Math.exp(s.lnP)));
      const sd = ctx.totalVol[i] * Math.sqrt(varfrac) * 0.5;
      const h = round2(Math.max(o, c) * Math.exp(Math.abs(lrng.normal()) * sd));
      const l = round2(Math.min(o, c) * Math.exp(-Math.abs(lrng.normal()) * sd));
      s.display = c;
      s.refAvg = (o + c) / 2;
      lo += coef[i] * o;
      lc += coef[i] * c;
      ohlc.push({ t: t0, o, h, l, c, v: barVol[i] });
    }
    indexBar = { t: t0, o: lo, h: Math.max(lo, lc), l: Math.min(lo, lc), c: lc, v: 0 };
  } else {
    let lv = 0;
    for (let i = 0; i < N; i++) {
      const p = state.stocks[i].display;
      lv += coef[i] * p;
      ohlc.push({ t: t0, o: p, h: p, l: p, c: p, v: 0 });
    }
    indexBar = { t: t0, o: lv, h: lv, l: lv, c: lv, v: 0 };
  }

  // ── H. 당일 통계·지수 ──
  if (stocksOpen) {
    for (let i = 0; i < N; i++) {
      const s = state.stocks[i];
      const b = ohlc[i];
      if (s.dayVolume === 0 && s.dayOpen <= 0) s.dayOpen = b.o;
      s.dayHigh = Math.max(s.dayHigh, b.h);
      s.dayLow = Math.min(s.dayLow, b.l);
      s.dayVolume += b.v;
      s.dayValue += b.v * (b.o + b.c) * 0.5;
    }
    state.index.level = indexBar.c;
    state.index.dayHigh = Math.max(state.index.dayHigh, indexBar.h);
    state.index.dayLow = Math.min(state.index.dayLow, indexBar.l);
  }

  // ── I. 시황 뉴스 ──
  if (stocksOpen) {
    for (const h of halts) {
      const name = h.stock >= 0 ? COMPANIES[h.stock].name : '전 종목';
      emit(nctx, {
        time: h.from,
        category: 'market',
        source: 'NACSQ 시황',
        headline: h.stock >= 0 ? `${name} 변동성 완화 장치(LULD) 발동, 5분간 거래 정지` : `${h.reason} 발동 · ${h.reason.endsWith('3단계') ? '오늘 정규장 거래 종료' : '15분간 전 종목 거래 정지'}`,
        body: h.stock >= 0 ? '직전 5분 평균가 대비 밴드를 15초 넘게 벗어났다.' : 'NACSQ Composite가 전일 종가 대비 크게 떨어졌다.',
        certainty: '공식',
        importance: h.stock >= 0 ? 2 : 3,
      });
    }
    for (let i = 0; i < N; i++) {
      const s = state.stocks[i];
      const chg = s.prevClose > 0 ? s.display / s.prevClose - 1 : 0;
      const a = Math.abs(chg);
      const lvl = a >= 0.15 ? 3 : a >= 0.08 ? 2 : a >= 0.04 ? 1 : 0;
      const signed = chg >= 0 ? lvl : -lvl;
      if (lvl > 0 && (Math.abs(signed) > Math.abs(s.moveFlag) || Math.sign(signed) !== Math.sign(s.moveFlag))) {
        s.moveFlag = signed;
        const idxChg = state.index.prevClose > 0 ? state.index.level / state.index.prevClose - 1 : 0;
        const c = COMPANIES[i];
        emit(nctx, {
          time: t1 - 1000,
          category: 'market',
          source: 'NACSQ 시황',
          headline: `${shortName(c.ticker, c.name)}(${c.ticker}) ${pct(chg)} ${chg > 0 ? '급등' : '급락'}`,
          body: moveBody(s, chg, idxChg, t1),
          certainty: '공식',
          importance: lvl >= 2 ? 2 : 1,
        });
      }
    }
  }

  // ── 뉴스 해석 시황 ──
  if (stocksOpen) stepReadings(nctx);
  if (session === 'regular') watchRecords(nctx);

  // ── 선물 시세 (바 끝) ──
  let fut: Record<FutKey, number> | null = null;
  if (state.futures) {
    fut = futValues(state.futures, t1, state.index.level, state.vib.display, state.uno.display, state.schedule.policyRate ?? 4.25, unoCurve(state.pandora.stage));
    state.futures.last = fut;
  }

  state.lastSession = session === 'closed' && rawSession === 'regular' ? 'regular' : rawSession;
  if (cbClosed) state.lastSession = 'regular';
  state.bar = bar + 1;

  // ── J. NUX Space ──
  let posts: Post[] = [];
  if (opts.community) {
    // 최근 24시간 기사. 메인 화면 "실시간 이슈"와 같은 순위로 글감을 고른다
    const seenIds = new Set<string>();
    const recent = [...(opts.recentNews ?? []), ...items].filter((n) => !seenIds.has(n.id) && !!seenIds.add(n.id) && n.time > t0 - 24 * 60 * MIN);
    posts = generatePosts({ state, bar, t0, session, recentNews: recent, activity });
  }

  items.sort((a, b) => a.time - b.time);
  return {
    bar,
    start: t0,
    session,
    tradingDay: si.tradingDay,
    light,
    ticks,
    indexTicks,
    halted,
    ohlc,
    indexBar,
    dayVolStart,
    dayValStart,
    dayHighStart,
    dayLowStart,
    openStart,
    indexStart,
    indexHighStart,
    indexLowStart,
    vib: state.vib.display,
    uno: state.uno.display,
    fut,
    futOpen: cOpen,
    news: items,
    posts,
    halts,
    dailyClose,
    stocksOpen,
  };
}

function stepCommodity(
  c: CommodityState,
  p: { vol: number; halfLife: number; eps: number; gD: number },
  open: boolean,
  dx: number,
  rng: Rng,
  t0: number,
): void {
  const e = rng.t4();
  const wasOpen = isCommodityOpen(t0 - BAR_MS);
  if (!open) {
    c.x += dx;
    if (wasOpen) {
      c.priorClose = c.prevClose;
      c.prevClose = c.display;
    }
    return;
  }
  const dt = 1 / COMMODITY_BARS_PER_YEAR;
  const k = Math.LN2 / p.halfLife;
  c.x += -k * c.x * dt + p.vol * c.volMul * Math.sqrt(dt) * e + dx;
  c.volMul = Math.min(2.5, Math.max(0.6, Math.sqrt(0.99 * c.volMul * c.volMul + 0.01 * e * e)));
  c.lnD += p.gD * dt;
  const price = Math.round(Math.exp(c.lnRef + (c.lnD - c.lnS) / p.eps + c.x));
  if (!wasOpen) c.dayOpen = price;
  c.display = price;
}

function startTradingDay(state: MarketState, day: string): void {
  state.tradingDay = day;
  for (const s of state.stocks) {
    s.dayOpen = 0;
    s.dayHigh = s.display;
    s.dayLow = s.display;
    s.dayVolume = 0;
    s.dayValue = 0;
    s.moveFlag = 0;
  }
  state.index.dayOpen = state.index.level;
  state.index.dayHigh = state.index.level;
  state.index.dayLow = state.index.level;
  state.cb = { day, level: 0, haltUntil: 0, closedForDay: false };
}

function finalizeRegular(state: MarketState, ctx: StaticCtx, t0: number, nctx: NewsContext): BarResult['dailyClose'] {
  const day = state.tradingDay ?? '';
  const stocks: DailyBar[] = [];
  const chgs = state.stocks.map((s) => (s.prevClose > 0 ? s.display / s.prevClose - 1 : 0));
  let up = 0;
  let down = 0;
  let best = 0;
  let worst = 0;
  for (let i = 0; i < N; i++) {
    const s = state.stocks[i];
    const chg = chgs[i];
    if (chg > 0) up++;
    else if (chg < 0) down++;
    if (chg > chgs[best]) best = i;
    if (chg < chgs[worst]) worst = i;
    stocks.push({ day, t: t0, o: s.dayOpen || s.prevClose, h: s.dayHigh, l: s.dayLow, c: s.display, v: s.dayVolume });
    s.prevClose = s.display;
    s.lnAvg = (s.lnAvg ?? s.lnP) + (s.lnP - (s.lnAvg ?? s.lnP)) / 10;
    s.newsSettled += s.newsFresh;
    s.newsFresh = 0;
    s.haltUntil = 0;
    s.luldOut = 0;
  }
  const idxChg = state.index.prevClose > 0 ? state.index.level / state.index.prevClose - 1 : 0;
  const index: DailyBar = { day, t: t0, o: state.index.dayOpen, h: state.index.dayHigh, l: state.index.dayLow, c: state.index.level, v: 0 };
  const bc = COMPANIES[best];
  const wc = COMPANIES[worst];
  emit(nctx, {
    time: t0,
    category: 'market',
    source: 'NACSQ 시황',
    headline: `정규장 마감 · NACSQ Composite ${state.index.level.toFixed(2)} (${pct(idxChg)})`,
    body: `상승 ${up} · 하락 ${down}. 강세 ${shortName(bc.ticker, bc.name)} ${pct(chgs[best])}, 약세 ${shortName(wc.ticker, wc.name)} ${pct(chgs[worst])}.`,
    certainty: '공식',
    importance: Math.abs(idxChg) > 0.02 ? 2 : 1,
  });
  joinIndex(state, ctx);
  state.index.prevClose = state.index.level;
  state.cb.haltUntil = 0;
  // 분기 정기변경 (3·6·9·12월 셋째 금요일 장 마감 뒤)
  if (day && isThirdFridayRebalance(day)) {
    const caps = state.stocks.map((s, i) => s.display * ctx.floatShares[i]);
    state.index.calc = rebalanceIndex(caps, state.index.level);
  }
  void etWall;
  // 선물 정산가: 정규장 마감 시점 값
  let fut: Record<FutKey, number> | null = null;
  if (state.futures) {
    fut = { ...state.futures.last };
    state.futures.prev = { ...fut };
    state.futures.dayChg = idxChg;
    const cl = (state.futures.closes ??= []);
    cl.push(state.index.level);
    if (cl.length > 30) cl.splice(0, cl.length - 30);
    // 분기 만기가 끝나면 역대 최대 기록을 갱신
    const op = state.futures.opex;
    if (op && op.day === day && op.quad) state.futures.opexMax = Math.max(state.futures.opexMax ?? 0, op.share);
  }
  return { day, stocks, index, vib: state.vib.display, uno: state.uno.display, fut };
}
