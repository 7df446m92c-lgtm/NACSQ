// 선물·원자재·옵션 만기.
//
// - NQ: NACSQ Composite 지수 선물 (분기물: 3·6·9·12월 셋째 금요일 만기, 만기 8일 전 목요일에 다음 분기물로 롤오버).
//   가격 = 지수 × e^{(금리 − 배당)·남은 기간} × e^{베이시스}. 주식장이 닫혀 있고 선물만 열려 있는 시간(일요일 저녁·매일 휴장 1시간)에는
//   선물이 혼자 움직이고(장외 뉴스를 먼저 반영), 주식이 다시 열리면 지수 쪽으로 수렴한다. MNQ는 같은 가격, 승수만 1/10.
// - 원자재 선물: 원유(CL)·금(GC)·천연가스(NG)·구리(HG)는 자체 시세, 비브라늄(VB)·언옵테늄(UN) 선물은 현물에 기간 구조(콘탱고/백워데이션)를 얹는다.
// - 기준금리 기록 (차트용).
// - 옵션 만기: 매달 셋째 금요일(월간), 3·6·9·12월은 지수 선물·지수 옵션·주식 옵션·주식 선물이 함께 끝나는 '세 마녀의 날'.
//   만기 규모와 딜러 감마(롱이면 가격이 행사가 근처에 묶이고, 숏이면 움직임을 키운다)를 만기마다 시드로 정한다.
//   현실 참고(2026-12-18 미국): 사상 최대 약 7.6조 달러(시가총액 대비로도 최대), 딜러 감마는 2010년 이후 가장 마이너스, 마지막 1시간 거래 집중.

import { COMPANIES, N } from './data/companies';
import { BAR_MS, DAY, HOUR, MIN, REG_OPEN_MIN, addDays, dow, etToUtc, etWall, isCommodityOpen, isTradingDay, parseYmd, regularCloseMin, ymdKey, type SessionInfo, type YMD } from './calendar';
import { Rng, strKey } from './rng';
import type { MarketState } from './types';

export type CmKey = 'CL' | 'GC' | 'NG' | 'HG';
export type FutKey = 'NQ' | CmKey | 'VB' | 'UN';
export const CM_KEYS: CmKey[] = ['CL', 'GC', 'NG', 'HG'];
export const FUT_KEYS: FutKey[] = ['NQ', 'CL', 'GC', 'NG', 'HG', 'VB', 'UN'];

export interface FutDef {
  key: FutKey;
  name: string;
  /** 짧은 설명 (화면) */
  desc: string;
  unit: string;
  digits: number;
}

export const FUT_DEFS: Record<FutKey, FutDef> = {
  NQ: { key: 'NQ', name: 'NACSQ 선물', desc: 'NACSQ Composite 지수 선물 · 분기물 (MNQ는 1/10 크기)', unit: 'pt', digits: 2 },
  CL: { key: 'CL', name: '원유', desc: '경질유 선물 · 배럴당 NUD', unit: 'NUD/bbl', digits: 2 },
  GC: { key: 'GC', name: '금', desc: '금 선물 · 온스당 NUD', unit: 'NUD/oz', digits: 1 },
  NG: { key: 'NG', name: '천연가스', desc: '천연가스 선물 · MMBtu당 NUD', unit: 'NUD/MMBtu', digits: 3 },
  HG: { key: 'HG', name: '구리', desc: '구리 선물 · 파운드당 NUD', unit: 'NUD/lb', digits: 3 },
  VB: { key: 'VB', name: '비브라늄 선물', desc: 'VIB 분기물 · 와칸다 수출 쿼터에 민감', unit: 'NUD/kg', digits: 0 },
  UN: { key: 'UN', name: '언옵테늄 선물', desc: 'UNO 분기물 · 판도라 분쟁 땐 백워데이션', unit: 'NUD/kg', digits: 0 },
};

/** 원자재 선물 계수: 시작가, 연 변동성, 평균 회귀 반감기(년), 연 추세 */
export const CM_PARAMS: Record<CmKey, { p0: number; vol: number; halfLife: number; drift: number }> = {
  CL: { p0: 68.4, vol: 0.32, halfLife: 1.2, drift: 0.0 },
  GC: { p0: 4285, vol: 0.16, halfLife: 3, drift: 0.04 },
  NG: { p0: 3.84, vol: 0.55, halfLife: 0.6, drift: 0.0 },
  HG: { p0: 5.12, vol: 0.24, halfLife: 1.5, drift: 0.02 },
};

/** 원자재 충격 대상 번호 (Impulse.target): -3 원유, -4 금, -5 천연가스, -6 구리 */
export const CM_TARGET: Record<CmKey, number> = { CL: -3, GC: -4, NG: -5, HG: -6 };
export const CM_BY_TARGET: Record<number, CmKey> = { [-3]: 'CL', [-4]: 'GC', [-5]: 'NG', [-6]: 'HG' };

export interface CmState {
  /** 추세 기준 로그가 */
  lnBase: number;
  /** 추세에서 벗어난 몫 (평균 회귀) */
  x: number;
  volMul: number;
  display: number;
}

export interface FutState {
  cm: Record<CmKey, CmState>;
  /** 주식이 마지막으로 열렸던 바의 원자재 로그가 (주식 반응용) */
  lastOpenLn: Record<CmKey, number>;
  /** NQ 베이시스 잡음 (로그, 평균 회귀) */
  nqBasis: number;
  /** 주식장이 닫힌 동안 선물만 움직인 몫 (로그) */
  nqOver: number;
  /** 바 끝 값 */
  last: Record<FutKey, number>;
  /** 전일 정산가 (정규장 마감 때) */
  prev: Record<FutKey, number>;
  /** 기준금리 기록 [시각, %] */
  rateHist: [number, number][];
  /** 직전 정규장 지수 등락률 (마감 기사용) */
  dayChg?: number;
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

export interface OpexPlan {
  day: string;
  quad: boolean;
  /** 만기 규모: 상장 시가총액 대비 비율 */
  share: number;
  /** 직전 2년(8번) 분기 만기보다 큰가 */
  record: boolean;
  gamma: 'long' | 'short';
  /** 감마 세기 0~1 */
  g: number;
  /** 장 마감 불균형 (로그, 부호 = 방향). 0이면 없음 */
  imbalance: number;
  /** 미결제약정이 몰린 행사가 (지수 대비 비율) */
  strikeGap: number;
}

const OPEX_STREAM = strKey('opex');
const planCache = new Map<string, OpexPlan>();

/** 만기 규모 비율 (옵션 시장이 해마다 커지는 추세 + 잡음) */
function shareOf(seed: number, day: YMD, quad: boolean): number {
  const r = Rng.of(seed, OPEX_STREAM, strKey(ymdKey(day)), 1);
  const years = day.y + (day.m - 1) / 12 - 2020;
  const base = quad ? 0.072 : 0.038;
  return base * (1 + 0.075 * years) * Math.exp(0.12 * r.normal()) * (quad && day.m === 12 ? 1.08 : 1);
}

export function opexPlan(seed: number, day: YMD): OpexPlan {
  const key = `${seed}|${ymdKey(day)}`;
  const hit = planCache.get(key);
  if (hit) return hit;
  const quad = isQuarterMonth(day.m);
  const r = Rng.of(seed, OPEX_STREAM, strKey(ymdKey(day)), 2);
  let share = shareOf(seed, day, quad);
  let record = false;
  if (quad) {
    record = true;
    let y = day.y;
    let m = day.m;
    for (let k = 0; k < 8; k++) {
      m -= 3;
      if (m <= 0) {
        m += 12;
        y--;
      }
      if (shareOf(seed, opexDayOf(y, m), true) >= share) {
        record = false;
        break;
      }
    }
  }
  // 숏 감마 확률: 분기 만기 40%, 월간 25%. 규모가 클수록 세다
  let gamma: 'long' | 'short' = r.chance(quad ? 0.4 : 0.25) ? 'short' : 'long';
  let g = Math.min(1, r.range(0.3, 0.85) * (record ? 1.2 : 1));
  let imbalance = (quad ? r.range(0.003, 0.009) : r.range(0.0015, 0.004)) * (gamma === 'short' ? 1 + g : 0.6) * (r.chance(0.55) ? -1 : 1);
  const strikeGap = r.range(0.03, 0.1) * (r.chance(0.7) ? 1 : -1);
  // 2026-12-18 (현실의 사상 최대 세 마녀의 날): 역대 최대 규모, 2010년 이후 가장 깊은 숏 감마
  if (ymdKey(day) === '2026-12-18') {
    share = Math.max(share, 0.118);
    record = true;
    gamma = 'short';
    g = 0.95;
    imbalance = Math.sign(imbalance || -1) * 0.011;
  }
  if (!quad && share < 0.04) imbalance = r.chance(0.5) ? imbalance : 0;
  const plan: OpexPlan = { day: ymdKey(day), quad, share, record, gamma, g, imbalance, strikeGap };
  planCache.set(key, plan);
  if (planCache.size > 200) planCache.delete(planCache.keys().next().value!);
  return plan;
}

/** t가 속한 주의 옵션 만기 (월~만기일 사이면) 또는 직전 만기 다음 거래일이면 그 정보 */
function opexNear(t: number): { day: YMD; rel: number } | null {
  const et = etWall(t);
  const today = { y: et.y, m: et.m, d: et.d };
  const od = opexDayOf(et.y, et.m);
  const diff = Math.round((Date.UTC(od.y, od.m - 1, od.d) - Date.UTC(today.y, today.m - 1, today.d)) / DAY);
  if (diff >= 0 && diff <= 4) return { day: od, rel: -diff };
  if (diff < 0 && diff >= -4) return { day: od, rel: -diff };
  return null;
}

/**
 * 옵션 만기 때문에 바뀌는 분산·거래량 배수 (정규장 한정).
 * 롱 감마 주간에는 행사가 근처에 묶여 조용하다가 만기일 마지막 1시간에 풀리고,
 * 숏 감마면 딜러 헤지가 움직임을 키워 만기일 내내 크게 출렁인다. 분기 만기 다음 월요일은 '묶였던 변동성'이 풀린다.
 */
export function opexEffect(seed: number, t0: number, si: SessionInfo): { v: number; vol: number } {
  if (si.session !== 'regular' || !si.tradingDay) return { v: 1, vol: 1 };
  const near = opexNear(t0);
  if (!near) return { v: 1, vol: 1 };
  const p = opexPlan(seed, near.day);
  const minLeft = (si.end - t0) / MIN;
  const minIn = (t0 - si.start) / MIN;
  if (near.rel < 0) {
    // 만기 주 월~목
    return p.gamma === 'long' ? { v: 1 - 0.18 * p.g, vol: 1 } : { v: 1 + 0.25 * p.g, vol: 1.05 };
  }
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
  // 만기 다음 거래일 (주말 지나 월요일)
  if (near.rel <= 3 && p.quad && minIn < 240) return { v: 1 + 0.35 * (p.gamma === 'long' ? p.g : 0.5 * p.g), vol: 1.1 };
  return { v: 1, vol: 1 };
}

// ── 기준금리 기록 ──
/** 세계 시작 전 금리 결정 기록 (가공). 마지막 값 4.25% */
const RATE_PAST: [string, number][] = [
  ['2019-01-30', 2.5],
  ['2019-08-01', 2.25],
  ['2019-10-30', 1.75],
  ['2020-03-15', 0.25],
  ['2022-03-16', 0.5],
  ['2022-05-04', 1.0],
  ['2022-06-15', 1.75],
  ['2022-07-27', 2.5],
  ['2022-09-21', 3.25],
  ['2022-11-02', 4.0],
  ['2022-12-14', 4.5],
  ['2023-02-01', 4.75],
  ['2023-03-22', 5.0],
  ['2023-05-03', 5.25],
  ['2023-07-26', 5.5],
  ['2024-09-18', 5.0],
  ['2024-11-07', 4.75],
  ['2024-12-18', 4.5],
  ['2025-09-17', 4.25],
];

export function initialRateHist(): [number, number][] {
  return RATE_PAST.map(([d, r]) => [etToUtc(parseYmd(d), 14 * 60), r]);
}

// ── 상태 ──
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
  const f: FutState = {
    cm,
    lastOpenLn,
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
    CL: r2(f.cm.CL.display, 2),
    GC: r2(f.cm.GC.display, 1),
    NG: r2(f.cm.NG.display, 3),
    HG: r2(f.cm.HG.display, 3),
    VB: Math.round(vib * Math.exp((rate / 100 - 0.01) * T)),
    UN: Math.round(uno * Math.exp((rate / 100 + arcCurve) * T)),
  };
}

export const unoCurve = (stage: string) => UNO_CURVE[stage] ?? 0;

/** 원자재가 주식에 주는 영향 (원자재 로그수익 → 종목 로그수익) */
export function cmExposure(i: number): Partial<Record<CmKey, number>> {
  const c = COMPANIES[i];
  const out: Partial<Record<CmKey, number>> = {};
  if (c.sector === 'NRG') out.CL = 0.22;
  else if (c.sector2 === 'NRG') out.CL = 0.1;
  if (c.sector === 'RES' || c.sector === 'CIV') out.HG = 0.12;
  if (c.sector === 'SPC' || c.sector === 'LAB') out.CL = (out.CL ?? 0) - 0.04;
  return out;
}

const COMMODITY_BARS_PER_YEAR = 52 * 5 * 23 * 12;

/**
 * 한 바 진행. 원자재 선물은 선물 시간(일 18:00 ~ 금 17:00, 매일 17~18시 휴장)에만 움직인다.
 * dX: 이번 바에 들어온 원자재 충격, overnightNews: 주식장이 닫혀 있을 때 나온 지수 가중 뉴스 충격.
 */
export function stepFutures(
  state: MarketState,
  t0: number,
  opts: { stocksOpen: boolean; dX: Record<CmKey, number>; overnightNews: number; crisis: number; rng: Rng },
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
    // 위기 레짐: 금은 오르고 원유·구리는 내린다
    const crisisDrift = k === 'GC' ? 0.25 * opts.crisis : k === 'NG' ? 0 : -0.3 * opts.crisis;
    c.x += -kap * c.x * dt + p.vol * c.volMul * Math.sqrt(dt) * e + opts.dX[k] + crisisDrift * dt;
    c.volMul = Math.min(2.5, Math.max(0.6, Math.sqrt(0.99 * c.volMul * c.volMul + 0.01 * e * e)));
    c.lnBase += p.drift * dt;
    c.display = Math.exp(cmLn(c));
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
export function opexToday(seed: number, t: number): OpexPlan | null {
  const et = etWall(t);
  const od = opexDayOf(et.y, et.m);
  return od.d === et.d ? opexPlan(seed, od) : null;
}

/** 만기일 정규장 마감 시각 */
export function opexCloseTime(day: YMD): number {
  return etToUtc(day, regularCloseMin(day));
}

export const fmtShareT = (share: number, capNud: number) => `${(Math.round((share * capNud) / 1e11) / 10).toLocaleString('ko-KR')}조`;

export { HOUR };

// ── 과거 일봉 (세계 시작 전, 화면 차트용) ──
const CM_KEYFRAMES: Record<CmKey, [string, number][]> = {
  CL: [['2005-01-03', 43], ['2008-07-11', 145], ['2009-02-12', 34], ['2011-04-29', 113], ['2014-06-20', 107], ['2016-02-11', 26], ['2018-10-03', 76], ['2020-04-21', 12], ['2022-03-08', 124], ['2023-05-04', 64], ['2024-04-05', 87], ['2025-05-05', 57]],
  GC: [['2005-01-03', 425], ['2008-10-24', 720], ['2011-09-06', 1900], ['2015-12-17', 1050], ['2020-08-06', 2060], ['2022-09-28', 1630], ['2024-10-30', 2790], ['2025-10-20', 4350]],
  NG: [['2005-01-03', 6.2], ['2005-12-13', 15.4], ['2008-07-03', 13.6], ['2012-04-19', 1.9], ['2014-02-24', 6.1], ['2016-03-03', 1.6], ['2020-06-25', 1.5], ['2022-08-22', 9.7], ['2024-02-20', 1.6], ['2025-03-10', 4.7]],
  HG: [['2005-01-03', 1.45], ['2006-05-11', 4.0], ['2008-12-24', 1.3], ['2011-02-14', 4.6], ['2016-01-15', 1.95], ['2020-03-19', 2.1], ['2021-05-10', 4.8], ['2022-07-15', 3.2], ['2024-05-20', 5.2], ['2025-07-08', 5.6]],
};
const CM_DAILY_VOL: Record<CmKey, number> = { CL: 0.022, GC: 0.01, NG: 0.034, HG: 0.015 };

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
  for (let d = 0; d < n; d++) {
    const t = etToUtc(parseYmd(days[d]), 16 * 60);
    const T = Math.max(0, frontContract(t).expiry - t) / (365.25 * DAY);
    const r = rateAt(rateHist, t) / 100;
    nq[d] = index[d] * Math.exp((r - DIV_YIELD) * T);
    vb[d] = vib[d] > 0 ? vib[d] * Math.exp((r - 0.01) * T) : 0;
    un[d] = uno[d] > 0 ? uno[d] * Math.exp((r + 0.02) * T) : 0;
  }
  nq[n - 1] = start.NQ;
  out.NQ = nq;
  out.VB = vb;
  out.UN = un;
  return out;
}
