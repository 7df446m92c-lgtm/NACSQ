// 선물·원자재·옵션 만기.
//
// - NQ: NACSQ Composite 지수 선물 (분기물: 3·6·9·12월 셋째 금요일 만기, 만기 8일 전 목요일에 다음 분기물로 롤오버).
//   가격 = 지수 × e^{(금리 − 배당)·남은 기간} × e^{베이시스}. 주식장이 닫혀 있고 선물만 열려 있는 시간(일요일 저녁·매일 휴장 1시간)에는
//   선물이 혼자 움직이고(장외 뉴스를 먼저 반영), 주식이 다시 열리면 지수 쪽으로 수렴한다. MNQ는 같은 가격, 승수만 1/10.
// - 원자재 선물: 원유(CL)·금(GC)·천연가스(NG)·구리(HG)는 자체 시세, 비브라늄(VB)·언옵테늄(UN) 선물은 현물에 기간 구조(콘탱고/백워데이션)를 얹는다.
// - 기준금리 기록 (차트용).
// - 옵션 만기: 매달 셋째 금요일(월간), 3·6·9·12월은 지수 선물도 함께 끝나는 '선물·옵션 동시 만기일' (현실의 'triple witching'은 시장 별칭이라 공식 문구에는 쓰지 않는다).
//   만기 규모와 딜러 감마(롱이면 가격이 행사가 근처에 묶이고, 숏이면 움직임을 키운다)를 만기마다 시드로 정한다.
//   현실 참고(2026-12-18 미국): 사상 최대 약 7.6조 달러(시가총액 대비로도 최대), 딜러 감마는 2010년 이후 가장 마이너스, 마지막 1시간 거래 집중.

import { listingOf } from './listings';
import { ALL_COMPANIES, N } from './data/companies';
import { BAR_MS, DAY, HOUR, MIN, REG_OPEN_MIN, addDays, dow, etToUtc, etWall, isCommodityOpen, isTradingDay, parseYmd, regularCloseMin, ymdKey, type SessionInfo, type YMD } from './calendar';
import { marketGamma } from './options';
import { Rng, strKey } from './rng';
import type { MarketState } from './types';

export type CmKey = 'CL';
export type YKey = 'US2Y' | 'US10Y';
export type FutKey = 'NQ' | YKey | CmKey | 'VB' | 'UN';
export const CM_KEYS: CmKey[] = ['CL'];
export const FUT_KEYS: FutKey[] = ['NQ', 'US2Y', 'US10Y', 'CL', 'VB', 'UN'];
export const isYield = (k: FutKey) => k === 'US2Y' || k === 'US10Y';

export interface FutDef {
  key: FutKey;
  name: string;
  /** 화면에 쓰는 짧은 기호 */
  sym: string;
  /** 짧은 설명 (화면) */
  desc: string;
  digits: number;
}

export const FUT_DEFS: Record<FutKey, FutDef> = {
  NQ: { key: 'NQ', name: 'NACSQ 선물', sym: 'NQ', desc: 'NACSQ Composite 지수 선물 · 분기물 (MNQ는 1/10 크기)', digits: 2 },
  US2Y: { key: 'US2Y', name: '국채 2년물', sym: '2Y', desc: '연합 국채 2년물 금리 · 연합준비은행 금리 경로를 따라간다', digits: 3 },
  US10Y: { key: 'US10Y', name: '국채 10년물', sym: '10Y', desc: '연합 국채 10년물 금리 · 성장·물가·재정을 반영하고 주식 할인율이 된다', digits: 3 },
  CL: { key: 'CL', name: '원유', sym: 'CL', desc: '경질유 선물 · 배럴당 NUD', digits: 2 },
  VB: { key: 'VB', name: '비브라늄 선물', sym: 'VB', desc: 'VIB 분기물 · 와칸다 수출 쿼터에 민감', digits: 0 },
  UN: { key: 'UN', name: '언옵테늄 선물', sym: 'UN', desc: 'UNO 분기물 · 판도라 분쟁 땐 백워데이션', digits: 0 },
};

/** 원유 선물 계수: 시작가, 연 변동성, 평균 회귀 반감기(년), 연 추세 */
export const CM_PARAMS: Record<CmKey, { p0: number; vol: number; halfLife: number; drift: number }> = {
  CL: { p0: 68.4, vol: 0.32, halfLife: 1.2, drift: 0.0 },
};

/** 충격 대상 번호 (Impulse.target): -3 원유, -7 국채 2년물, -8 국채 10년물 (금리는 %p, 0.1 = 10bp) */
export const CM_TARGET: Record<CmKey, number> = { CL: -3 };
export const Y_TARGET: Record<YKey, number> = { US2Y: -7, US10Y: -8 };
export const CM_BY_TARGET: Record<number, CmKey> = { [-3]: 'CL' };
export const Y_BY_TARGET: Record<number, YKey> = { [-7]: 'US2Y', [-8]: 'US10Y' };

export interface CmState {
  /** 추세 기준 로그가 */
  lnBase: number;
  /** 추세에서 벗어난 몫 (평균 회귀) */
  x: number;
  volMul: number;
  display: number;
}

/** 옵션 만기 계획. 만기 주에 그때 시장 상태(최근 한 달 흐름·변동성·국면)로 정한다 */
export interface OpexPlan {
  day: string;
  quad: boolean;
  /** 만기 규모: 상장 시가총액 대비 비율 */
  share: number;
  /** 세계 시작 이후 분기 만기 중 최대인가 */
  record: boolean;
  gamma: 'long' | 'short';
  /** 감마 세기 0~1 */
  g: number;
  /** 미결제약정이 가장 많이 몰린 지수 행사가 */
  strike: number;
  /** 감마가 그렇게 된 까닭 (기사용) */
  why: string;
}

export interface FutState {
  cm: Record<CmKey, CmState>;
  /** 주식이 마지막으로 열렸던 바의 원자재 로그가 (주식 반응용) */
  lastOpenLn: Record<CmKey, number>;
  /** 국채: 2년물 = 기준금리 + s2, 10년물 = 2년물 + tp (%p) */
  s2: number;
  tp: number;
  /** 주식이 마지막으로 열렸던 바의 국채 금리 (%) */
  lastOpenY: Record<YKey, number>;
  /** 10년물이 마지막으로 넘은 0.25%p 구간 (돌파 기사용) */
  y10Band?: number;
  /** NQ 베이시스 잡음 (로그, 평균 회귀) */
  nqBasis: number;
  /** 주식장이 닫힌 동안 선물만 움직인 몫 (로그) */
  nqOver: number;
  /** 바 끝 값 */
  last: Record<FutKey, number>;
  /** 전일 정산가 (정규장 마감 때) */
  prev: Record<FutKey, number>;
  /** 기준금리 기록 [시각, %] (국채 과거 차트용) */
  rateHist: [number, number][];
  /** 직전 정규장 지수 등락률 (마감 기사용) */
  dayChg?: number;
  /** 최근 정규장 지수 종가 (최대 30개) */
  closes?: number[];
  /** 이번 옵션 만기 계획 */
  opex?: OpexPlan;
  /** 지금까지 분기 만기 규모 최대 (시가총액 대비) */
  opexMax?: number;
}

// ── 만기 일정 ──
function thirdFriday(y: number, m: number): YMD {
  const first = dow({ y, m, d: 1 });
  return { y, m, d: 1 + ((5 - first + 7) % 7) + 14 };
}

/** y년 m월의 옵션 만기일 (셋째 금요일, 휴장이면 전 거래일) */
export function opexDayOf(y: number, m: number): YMD {
  let d = thirdFriday(y, m);
  for (let k = 0; k < 5 && !isTradingDay(d); k++) d = addDays(d, -1);
  return d;
}

export const isQuarterMonth = (m: number) => m % 3 === 0;

const MONTH_CODE = ['F', 'G', 'H', 'J', 'K', 'M', 'N', 'Q', 'U', 'V', 'X', 'Z'];

/** t 시각에 거래되는 NQ 근월물: 만기일, 이름 (예: NQH27 · 3월물) */
export function frontContract(t: number): { expiry: number; day: YMD; code: string; label: string } {
  const et = etWall(t);
  let y = et.y;
  let m = Math.ceil(et.m / 3) * 3;
  for (let k = 0; k < 3; k++) {
    const d = opexDayOf(y, m);
    const expiry = etToUtc(d, REG_OPEN_MIN);
    const roll = etToUtc(addDays(d, -8), 17 * 60);
    if (t < roll) return { expiry, day: d, code: `NQ${MONTH_CODE[m - 1]}${String(y).slice(2)}`, label: `${m}월물` };
    m += 3;
    if (m > 12) {
      m -= 12;
      y++;
    }
  }
  const d = opexDayOf(y, m);
  return { expiry: etToUtc(d, REG_OPEN_MIN), day: d, code: `NQ${MONTH_CODE[m - 1]}${String(y).slice(2)}`, label: `${m}월물` };
}

const OPEX_STREAM = strKey('opex');

/** 옵션 시장이 해마다 커지는 추세 (만기 규모의 기본값, 시가총액 대비) */
function shareTrend(day: YMD, quad: boolean): number {
  const years = day.y + (day.m - 1) / 12 - 2020;
  return (quad ? 0.072 : 0.038) * (1 + 0.075 * years) * (quad && day.m === 12 ? 1.06 : 1);
}

/** 이번 달 만기일까지 남은 날이 0~4일(만기 주)이거나 만기 다음 거래일 무렵이면 그 만기일 */
function opexNear(t: number): { day: YMD; rel: number } | null {
  const et = etWall(t);
  const od = opexDayOf(et.y, et.m);
  const diff = Math.round((Date.UTC(od.y, od.m - 1, od.d) - Date.UTC(et.y, et.m - 1, et.d)) / DAY);
  if (diff >= -4 && diff <= 4) return { day: od, rel: -diff };
  return null;
}

/**
 * 만기 계획을 지금 시장 상태로 정해 상태에 남긴다 (만기 주에 처음 필요할 때 한 번).
 * - 최근 한 달 지수가 밀렸거나 변동성이 크거나 조정·위기 국면이면 풋 매수가 몰려 딜러가 숏 감마가 되기 쉽다.
 * - 조용히 오르는 장이면 콜 매도(커버드콜)가 쌓여 딜러가 롱 감마 → 지수가 행사가 근처에 묶인다.
 * - 규모는 옵션 시장 성장 추세 × 변동성(헤지 수요). 세계 시작 이후 분기 만기 최대면 '역대 최대'.
 */
export function ensureOpexPlan(state: MarketState, t: number): OpexPlan | null {
  const f = state.futures;
  if (!f) return null;
  const near = opexNear(t);
  if (!near) return null;
  const key = ymdKey(near.day);
  if (f.opex?.day === key) return f.opex;
  const quad = isQuarterMonth(near.day.m);
  const r = Rng.of(state.seed, OPEX_STREAM, strKey(key));
  const closes = f.closes ?? [];
  const lv = state.index.level;
  const past = closes.length >= 15 ? closes[Math.max(0, closes.length - 20)] : lv;
  const ret = past > 0 ? lv / past - 1 : 0;
  const reg = state.regime.kind;
  const regAdj = reg === 'crisis' ? 0.5 : reg === 'correction' ? 0.3 : reg === 'bull' ? -0.05 : 0;
  // 개별 종목 옵션에서 딜러가 이미 숏 감마 쪽이면 만기도 숏 감마가 되기 쉽다
  const stockGamma = Math.max(-0.08, Math.min(0.08, -0.08 * marketGamma(state)));
  const pShort = Math.max(0.05, Math.min(0.9, 0.15 + regAdj + stockGamma + Math.max(0, Math.min(0.3, (state.marketVol - 1) * 0.4)) + Math.max(0, Math.min(0.3, -ret * 3))));
  const gamma: 'long' | 'short' = r.chance(pShort) ? 'short' : 'long';
  const stress = Math.max(0, -ret) * 4 + Math.max(0, state.marketVol - 1);
  const g = Math.min(1, r.range(0.3, 0.75) + (gamma === 'short' ? Math.min(0.25, stress * 0.5) : 0));
  const share = shareTrend(near.day, quad) * (1 + 0.5 * Math.max(-0.3, state.marketVol - 1)) * Math.exp(0.1 * r.normal());
  const record = quad && share > (f.opexMax ?? 0);
  const pct = Math.abs(ret * 100).toFixed(1);
  const why =
    gamma === 'short'
      ? ret < -0.03
        ? `최근 한 달 지수가 ${pct}% 밀리면서 하락 대비 풋 매수가 몰렸다`
        : reg === 'correction' || reg === 'crisis'
          ? '조정 국면에서 하락 헤지 수요가 쌓였다'
          : '변동성이 커지면서 풋 매수가 콜 매도를 앞질렀다'
      : ret > 0.02
        ? `지수가 한 달 새 ${pct}% 오르는 동안 콜 매도(커버드콜) 물량이 쌓였다`
        : '조용한 장에서 옵션 매도 전략이 쌓였다';
  const strike = Math.round((gamma === 'long' ? lv : lv * (1 + r.range(0.03, 0.06))) / 50) * 50;
  const plan: OpexPlan = { day: key, quad, share, record, gamma, g, strike, why };
  f.opex = plan;
  return plan;
}

/**
 * 옵션 만기 때문에 바뀌는 분산·거래량 배수 (정규장 한정).
 * 롱 감마 주간에는 행사가 근처에 묶여 조용하다가 만기일 마지막 1시간에 풀리고,
 * 숏 감마면 딜러 헤지가 움직임을 키워 만기일 내내 크게 출렁인다. 분기 만기 다음 월요일은 '묶였던 변동성'이 풀린다.
 */
export function opexEffect(p: OpexPlan | null, t0: number, si: SessionInfo): { v: number; vol: number } {
  if (!p || si.session !== 'regular' || !si.tradingDay) return { v: 1, vol: 1 };
  const near = opexNear(t0);
  if (!near || ymdKey(near.day) !== p.day) return { v: 1, vol: 1 };
  const minLeft = (si.end - t0) / MIN;
  const minIn = (t0 - si.start) / MIN;
  if (near.rel < 0) return p.gamma === 'long' ? { v: 1 - 0.18 * p.g, vol: 1 } : { v: 1 + 0.25 * p.g, vol: 1.05 };
  if (near.rel === 0) {
    const size = p.share / (p.quad ? 0.08 : 0.04);
    let v = p.quad ? 1.25 : 1.08;
    let vol = p.quad ? 1.6 + 0.5 * size : 1.15 + 0.2 * size;
    if (p.quad && minIn < 30) v *= 1.5; // 아침 정산(SOQ)
    if (p.gamma === 'short') {
      v *= 1 + (p.quad ? 1.5 : 0.6) * p.g;
      if (minLeft <= 60) v *= 1 + 1.4 * p.g;
    } else {
      v *= minLeft <= 60 ? 1.6 : 0.85;
    }
    if (minLeft <= 5) vol *= p.quad ? 2.4 : 1.6; // 종가 단일가로 몰린다
    return { v, vol };
  }
  if (near.rel <= 3 && p.quad && minIn < 240) return { v: 1 + 0.35 * (p.gamma === 'long' ? p.g : 0.5 * p.g), vol: 1.1 };
  return { v: 1, vol: 1 };
}

// ── 기준금리 기록 ──
/** 세계 시작 전 금리 결정 기록 (가공). 마지막 값 4.25% */
/** 세계 시작 전 금리 결정 기록. 세계관 사건과 맞춘다: 재건 호황 인상 → 아크레이 인하 → 언옵테늄 러시 인상 →
 * 나이트시티 신용경색 긴급 인하(0.25%) → 정상화 → 아이비스의 불 인하 → 대정전 긴급 인하 → 재건 물가로 급인상 →
 * 준비은행 긴축 조정(5.5%) → 완화 전환, 세계 시작 직전 12월 회의에서 4.25% */
const RATE_PAST: [string, number][] = [
  ['2005-01-03', 2.25],
  ['2005-09-21', 3.0],
  ['2006-06-28', 3.75],
  ['2007-06-27', 4.5],
  ['2009-10-28', 4.0],
  ['2011-08-10', 3.5],
  ['2013-03-20', 3.75],
  ['2013-09-18', 4.25],
  ['2015-03-11', 2.0],
  ['2015-04-03', 1.0],
  ['2015-07-29', 0.25],
  ['2017-06-14', 0.75],
  ['2018-03-21', 1.5],
  ['2018-12-19', 2.0],
  ['2019-09-18', 1.5],
  ['2021-06-16', 1.75],
  ['2022-02-20', 0.25],
  ['2022-09-21', 1.5],
  ['2022-12-14', 2.5],
  ['2023-03-22', 3.5],
  ['2023-07-26', 4.25],
  ['2023-12-13', 4.75],
  ['2024-06-12', 5.0],
  ['2025-04-30', 5.25],
  ['2025-06-18', 5.5],
  ['2025-10-29', 5.25],
  ['2026-01-28', 5.0],
  ['2026-06-17', 4.75],
  ['2026-09-16', 4.5],
  ['2026-12-09', 4.25],
];

export function initialRateHist(): [number, number][] {
  return RATE_PAST.map(([d, r]) => [etToUtc(parseYmd(d), 14 * 60), r]);
}

// ── 상태 ──
/** 세계 시작 때 국채 금리: 시장은 다음 인하를 조금 반영(2년물 < 기준금리), 장단기 차이는 완화 국면답게 플러스 */
const Y0 = { y2: 4.08, y10: 4.42 };

export function initFutures(seed: number, startTime: number, indexLevel: number, vib: number, uno: number): FutState {
  const r = Rng.of(seed, strKey('futures-init'));
  const cm = {} as Record<CmKey, CmState>;
  const lastOpenLn = {} as Record<CmKey, number>;
  for (const k of CM_KEYS) {
    const x = 0.04 * r.normal();
    const lnBase = Math.log(CM_PARAMS[k].p0) - x;
    cm[k] = { lnBase, x, volMul: 1, display: CM_PARAMS[k].p0 };
    lastOpenLn[k] = lnBase + x;
  }
  const s2 = Y0.y2 - 4.25;
  const tp = Y0.y10 - Y0.y2;
  const f: FutState = {
    cm,
    lastOpenLn,
    s2,
    tp,
    lastOpenY: { US2Y: Y0.y2, US10Y: Y0.y10 },
    y10Band: Math.floor(Y0.y10 / 0.25),
    opexMax: shareTrend({ y: 2026, m: 9, d: 18 }, true) * 1.04,
    closes: [],
    nqBasis: 0,
    nqOver: 0,
    last: {} as Record<FutKey, number>,
    prev: {} as Record<FutKey, number>,
    rateHist: initialRateHist(),
  };
  const v = futValues(f, startTime, indexLevel, vib, uno, 4.25, 0);
  f.last = v;
  f.prev = { ...v };
  return f;
}

const cmLn = (c: CmState) => c.lnBase + c.x;

const DIV_YIELD = 0.012;

/** 판도라 단계별 UNO 기간 구조 (연율, 음수 = 백워데이션) */
const UNO_CURVE: Record<string, number> = { 휴면: 0.03, 전조: 0.0, 발화: -0.08, 확산: -0.16, 정점: -0.22, 결말: -0.04 };

/** NQ 지수 대비 배수 (금리·배당·남은 기간·베이시스) */
export function nqFactor(f: FutState, t: number, rate: number): number {
  const T = Math.max(0, frontContract(t).expiry - t) / (365.25 * DAY);
  return Math.exp((rate / 100 - DIV_YIELD) * T + f.nqBasis + f.nqOver);
}

export function futValues(f: FutState, t: number, index: number, vib: number, uno: number, rate: number, arcCurve: number): Record<FutKey, number> {
  const T = Math.max(0, frontContract(t).expiry - t) / (365.25 * DAY);
  const r2 = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
  return {
    NQ: r2(index * nqFactor(f, t, rate), 2),
    US2Y: r2(rate + f.s2, 3),
    US10Y: r2(rate + f.s2 + f.tp, 3),
    CL: r2(f.cm.CL.display, 2),
    VB: Math.round(vib * Math.exp((rate / 100 - 0.01) * T)),
    UN: Math.round(uno * Math.exp((rate / 100 + arcCurve) * T)),
  };
}

export const unoCurve = (stage: string) => UNO_CURVE[stage] ?? 0;

/** 원자재가 주식에 주는 영향 (원자재 로그수익 → 종목 로그수익) */
export function cmExposure(i: number): Partial<Record<CmKey, number>> {
  const c = ALL_COMPANIES[i];
  // 원유 노출 (원유 로그 변화 1당 주가 로그 변화). 세계관: 도시 전력은 아크 원자로·마황로가 맡고,
  // 원유는 운송·궤도 발사·군 병참·석유화학에 쓰인다 (commodityShock.ts 머리말)
  const SECTOR_CL: Record<string, number> = { NRG: 0.18, RES: 0.04, SPC: -0.07, CIV: -0.05, DEF: -0.03, LAB: -0.04, TEC: -0.02, BIO: -0.02, FIN: 0 };
  let cl = SECTOR_CL[c.sector] ?? 0;
  if (c.sector2) cl = 0.7 * cl + 0.4 * (SECTOR_CL[c.sector2] ?? 0);
  // 대체 에너지: 유가가 오르면 아크 원자로·마황 전력·CHOOH2 연료 수요가 는다
  const SUBST: Record<string, number> = { STRK: 0.06, SHRA: 0.08, BIOT: 0.07 };
  cl += SUBST[c.ticker] ?? 0;
  // 연료를 많이 쓰는 곳: 궤도 엘리베이터·발사(오르카·루청), 물류망(브리지스)
  const FUEL: Record<string, number> = { ORCA: -0.03, LUCH: -0.03, BRGS: -0.03 };
  cl += FUEL[c.ticker] ?? 0;
  cl += listingOf(c.ticker)?.oil ?? 0;
  return cl ? { CL: cl } : {};
}

const COMMODITY_BARS_PER_YEAR = 52 * 5 * 23 * 12;

/**
 * 한 바 진행. 원자재 선물은 선물 시간(일 18:00 ~ 금 17:00, 매일 17~18시 휴장)에만 움직인다.
 * dX: 이번 바에 들어온 원자재 충격, overnightNews: 주식장이 닫혀 있을 때 나온 지수 가중 뉴스 충격.
 */
export function stepFutures(
  state: MarketState,
  t0: number,
  opts: { stocksOpen: boolean; dX: Record<CmKey, number>; dY: Record<YKey, number>; overnightNews: number; crisis: number; rng: Rng },
): void {
  const f = state.futures!;
  const open = isCommodityOpen(t0);
  const dt = 1 / COMMODITY_BARS_PER_YEAR;
  for (const k of CM_KEYS) {
    const c = f.cm[k];
    const p = CM_PARAMS[k];
    const e = opts.rng.t4();
    if (!open) {
      c.x += opts.dX[k];
      continue;
    }
    const kap = Math.LN2 / p.halfLife;
    // 위기 국면: 수요 걱정에 원유가 내린다
    const crisisDrift = -0.3 * opts.crisis;
    c.x += -kap * c.x * dt + p.vol * c.volMul * Math.sqrt(dt) * e + opts.dX[k] + crisisDrift * dt;
    c.volMul = Math.min(2.5, Math.max(0.6, Math.sqrt(0.99 * c.volMul * c.volMul + 0.01 * e * e)));
    c.lnBase += p.drift * dt;
    c.display = Math.exp(cmLn(c));
  }
  // 국채: 2년물은 앞으로의 기준금리 경로(국면이 나빠지면 인하를 미리 반영), 10년물은 거기에 기간 프리미엄.
  // 위기 땐 2년물이 크게 빠지고 10년물은 덜 빠져 장단기 차이가 벌어진다(불 스티프닝). 뉴스 충격은 dY로 들어온다.
  f.s2 += opts.dY.US2Y;
  f.tp += opts.dY.US10Y - opts.dY.US2Y;
  if (open) {
    const reg = state.regime.kind;
    const m2 = reg === 'crisis' ? -0.9 : reg === 'correction' ? -0.35 : reg === 'bull' ? 0.05 : -0.12;
    const mt = reg === 'crisis' ? 1.0 : reg === 'correction' ? 0.5 : reg === 'bull' ? 0.45 : 0.35;
    const e2 = opts.rng.t4();
    const et = opts.rng.t4();
    f.s2 += (Math.LN2 / 0.25) * (m2 - f.s2) * dt + 0.7 * Math.sqrt(dt) * e2;
    f.tp += (Math.LN2 / 0.6) * (mt - f.tp) * dt + 0.45 * Math.sqrt(dt) * et;
    // 금리가 0 밑으로 가지 않게
    const rate = state.schedule.policyRate ?? 4.25;
    if (rate + f.s2 < 0.05) f.s2 = 0.05 - rate;
    if (rate + f.s2 + f.tp < 0.15) f.tp = 0.15 - rate - f.s2;
  }
  // NQ 베이시스: 평균 회귀 잡음 (약 2~4bp)
  if (open) f.nqBasis += -0.05 * f.nqBasis + 0.00035 * opts.rng.normal();
  if (opts.stocksOpen) {
    // 주식이 열리면 장외에서 앞서간 몫이 20분쯤에 걸쳐 지수로 수렴
    f.nqOver *= Math.exp(-BAR_MS / (20 * MIN));
  } else if (open) {
    // 주식은 닫혔고 선물만 열림: 장외 뉴스 + 작은 무작위 움직임
    f.nqOver += 0.5 * opts.overnightNews + 0.0012 * opts.rng.t4();
    f.nqOver = Math.max(-0.08, Math.min(0.08, f.nqOver));
  }
}

/** 주식이 열린 바에서 원자재 변화 (주식 반응용) */
export function cmMoveSinceOpen(state: MarketState): Record<CmKey, number> {
  const f = state.futures!;
  const out = {} as Record<CmKey, number>;
  for (const k of CM_KEYS) {
    const ln = cmLn(f.cm[k]);
    out[k] = ln - f.lastOpenLn[k];
    f.lastOpenLn[k] = ln;
  }
  return out;
}

/** 주식이 열린 바에서 국채 금리 변화 (%p, 주식 반응용) */
export function yMoveSinceOpen(state: MarketState): Record<YKey, number> {
  const f = state.futures!;
  const rate = state.schedule.policyRate ?? 4.25;
  const y2 = rate + f.s2;
  const y10 = y2 + f.tp;
  const out = { US2Y: y2 - f.lastOpenY.US2Y, US10Y: y10 - f.lastOpenY.US10Y };
  f.lastOpenY = { US2Y: y2, US10Y: y10 };
  return out;
}

/** 금리 민감도: 10년물 1%p 오를 때 주가 로그 변화 (성장주일수록 크게 빠진다). 금융은 장단기 차이가 벌어지면 이익 */
export function rateSens(i: number): { d10: number; curve: number } {
  const c = ALL_COMPANIES[i];
  const d10 = -Math.max(1.5, Math.min(9, 4 + 50 * (c.growth - 0.06))) / 100;
  const curve = c.sector === 'FIN' || c.sector2 === 'FIN' ? 0.03 : 0;
  return { d10, curve };
}

/** 지수 가중 뉴스 충격 (이번 바에 종목별로 들어온 dN을 지수 비중으로 합친다) */
export function indexWeighted(state: MarketState, ctxFloat: Float64Array, dN: Float64Array): number {
  let cap = 0;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const w = state.stocks[i].display * ctxFloat[i];
    cap += w;
    sum += w * dN[i];
  }
  return cap > 0 ? sum / cap : 0;
}

/** 오늘(뉴욕 날짜)이 옵션 만기일이면 계획 */
export function opexToday(state: MarketState, t: number): OpexPlan | null {
  const et = etWall(t);
  const od = opexDayOf(et.y, et.m);
  const p = state.futures?.opex;
  return od.d === et.d && p?.day === ymdKey(od) ? p : null;
}

/** 만기일 정규장 마감 시각 */
export function opexCloseTime(day: YMD): number {
  return etToUtc(day, regularCloseMin(day));
}

export const fmtShareT = (share: number, capNud: number) => `${(Math.round((share * capNud) / 1e11) / 10).toLocaleString('ko-KR')}조`;

export { HOUR };

// ── 과거 일봉 (세계 시작 전, 화면 차트용) ──
// 세계관 사건에 맞춘 원유 흐름: 재건 호황 → 언옵테늄 러시 고점 → 신용경색 폭락 → 옴니움(시베리아) 공급 불안 →
// 아크 원자로 승인으로 장기 수요 걱정 → 대정전(마황망 차단, 비상 발전 수요) 급등 → 안정
const CM_KEYFRAMES: Record<CmKey, [string, number][]> = {
  CL: [['2005-01-03', 52], ['2008-06-30', 96], ['2011-08-24', 78], ['2013-11-29', 108], ['2015-02-06', 92], ['2015-11-18', 36], ['2017-03-15', 74], ['2019-09-10', 63], ['2021-06-04', 49], ['2022-03-08', 121], ['2023-06-30', 82], ['2024-12-31', 73], ['2025-12-31', 66]],
};
const CM_DAILY_VOL: Record<CmKey, number> = { CL: 0.022 };
/** 장단기 금리 차이(10년 − 2년, %p) 흐름: 인상기엔 좁아지거나 뒤집히고, 위기 인하기엔 크게 벌어진다 */
const TERM_KEYFRAMES: [string, number][] = [
  ['2005-01-03', 1.2], ['2007-06-29', -0.1], ['2009-12-31', 0.9], ['2011-08-24', 1.4], ['2013-11-29', 0.5], ['2015-07-29', 2.0], ['2017-12-29', 1.0],
  ['2019-01-31', 0.2], ['2019-09-30', 0.9], ['2021-06-30', 0.8], ['2022-03-25', 2.1], ['2023-03-31', 0.2], ['2023-12-29', -0.5], ['2025-06-30', -0.35], ['2026-06-30', 0.15],
];

function indexOfDay(days: string[], key: string): number {
  let lo = 0;
  let hi = days.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (days[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 기준금리 (t 시각) */
export function rateAt(hist: [number, number][], t: number): number {
  let r = hist.length ? hist[0][1] : 4.25;
  for (const [at, v] of hist) {
    if (at > t) break;
    r = v;
  }
  return r;
}

/**
 * 선물 과거 일봉 종가. 원자재는 키프레임 사이 브라운 다리(끝 = 세계 시작 값),
 * NQ는 지수 × 금리·배당 캐리, VB·UN은 현물 × 캐리.
 */
export function futuresHistory(
  seed: number,
  days: string[],
  index: Float32Array,
  vib: Float32Array,
  uno: Float32Array,
  start: Record<FutKey, number>,
  rateHist: [number, number][],
): Record<FutKey, Float32Array> {
  const n = days.length;
  const out = {} as Record<FutKey, Float32Array>;
  for (const k of CM_KEYS) {
    const frames: [number, number][] = [];
    for (const [d, v] of CM_KEYFRAMES[k]) {
      const i = indexOfDay(days, d);
      if (i < n - 1 && (!frames.length || frames[frames.length - 1][0] < i)) frames.push([i, Math.log(v)]);
    }
    frames.push([n - 1, Math.log(start[k])]);
    const rng = Rng.of(seed, strKey(`fut-hist-${k}`));
    const w = new Float64Array(n);
    for (let d = 1; d < n; d++) w[d] = w[d - 1] + CM_DAILY_VOL[k] * rng.t4();
    const arr = new Float32Array(n);
    for (let j = 0; j + 1 < frames.length; j++) {
      const [a, la] = frames[j];
      const [b, lb] = frames[j + 1];
      for (let d = a; d <= b; d++) {
        const f = b > a ? (d - a) / (b - a) : 1;
        arr[d] = Math.exp(la + (lb - la) * f + (w[d] - w[a]) - f * (w[b] - w[a]));
      }
    }
    for (let d = 0; d < (frames[0]?.[0] ?? 0); d++) arr[d] = arr[frames[0][0]];
    out[k] = arr;
  }
  const nq = new Float32Array(n);
  const vb = new Float32Array(n);
  const un = new Float32Array(n);
  const y2 = new Float32Array(n);
  const y10 = new Float32Array(n);
  // 국채: 2년물 = 지금 금리와 반년 뒤 금리의 가중 평균(시장이 미리 반영) + 잡음, 10년물 = 2년물 + 장단기 차이
  const tframes: [number, number][] = [];
  for (const [d, v] of TERM_KEYFRAMES) {
    const i = indexOfDay(days, d);
    if (i < n - 1 && (!tframes.length || tframes[tframes.length - 1][0] < i)) tframes.push([i, v]);
  }
  tframes.push([n - 1, start.US10Y - start.US2Y]);
  const ry = Rng.of(seed, strKey('fut-hist-yield'));
  const w2 = new Float64Array(n);
  const wt = new Float64Array(n);
  for (let d = 1; d < n; d++) {
    w2[d] = w2[d - 1] + 0.04 * ry.t4();
    wt[d] = wt[d - 1] + 0.03 * ry.t4();
  }
  const raw2 = new Float64Array(n);
  for (let d = 0; d < n; d++) {
    const t = etToUtc(parseYmd(days[d]), 16 * 60);
    raw2[d] = 0.55 * rateAt(rateHist, t) + 0.45 * rateAt(rateHist, t + 182 * DAY) - 0.1;
  }
  const end2 = start.US2Y - raw2[n - 1] - w2[n - 1];
  for (let j = 0; j + 1 < tframes.length; j++) {
    const [a0, va] = tframes[j];
    const [b0, vb0] = tframes[j + 1];
    for (let d = a0; d <= b0; d++) {
      const f = b0 > a0 ? (d - a0) / (b0 - a0) : 1;
      const tp = va + (vb0 - va) * f + (wt[d] - wt[a0]) - f * (wt[b0] - wt[a0]);
      // 2년물 잡음은 끝에서 지금 값에 맞춘다
      const v2 = Math.max(0.05, raw2[d] + w2[d] + end2 * (d / (n - 1)));
      y2[d] = v2;
      y10[d] = Math.max(0.15, v2 + tp);
    }
  }
  for (let d = 0; d < (tframes[0]?.[0] ?? 0); d++) {
    y2[d] = y2[tframes[0][0]];
    y10[d] = y10[tframes[0][0]];
  }
  for (let d = 0; d < n; d++) {
    const t = etToUtc(parseYmd(days[d]), 16 * 60);
    const T = Math.max(0, frontContract(t).expiry - t) / (365.25 * DAY);
    const r = rateAt(rateHist, t) / 100;
    nq[d] = index[d] * Math.exp((r - DIV_YIELD) * T);
    vb[d] = vib[d] > 0 ? vib[d] * Math.exp((r - 0.01) * T) : 0;
    un[d] = uno[d] > 0 ? uno[d] * Math.exp((r + 0.02) * T) : 0;
  }
  y2[n - 1] = start.US2Y;
  y10[n - 1] = start.US10Y;
  nq[n - 1] = start.NQ;
  out.NQ = nq;
  out.US2Y = y2;
  out.US10Y = y10;
  out.VB = vb;
  out.UN = un;
  return out;
}
