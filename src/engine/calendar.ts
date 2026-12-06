// 시간 모델: 세계 날짜 = 현실 날짜, RE년 = 서기 − 2000.
// 세션은 미국장 기준(뉴욕 시간)으로 계산하면 서머타임이 자동으로 맞는다.
// 23시간 거래(나스닥 23/5, 2026-12-06 도입 방식): 일 21:00 ~ 금 20:00, 월~목 20:00~21:00은 1시간 휴장.
//   나이트 세션  ET 21:00(전날) ~ 04:00 = KST 11:00 ~ 18:00 (서머타임 10:00 ~ 17:00)
//   ── 데이 세션 ──
//   프리마켓     ET 04:00 ~ 09:30       = KST 18:00 ~ 23:30
//   정규장       ET 09:30 ~ 16:00       = KST 23:30 ~ 06:00  (공식 종가는 16:00)
//   애프터마켓   ET 16:00 ~ 20:00       = KST 06:00 ~ 10:00
//   휴장         ET 20:00 ~ 21:00       = KST 10:00 ~ 11:00  (정산·점검)
// 21:00 ~ 자정 체결분은 나스닥처럼 다음 거래일 소속이다. 나이트 세션은 다음 날이 거래일일 때만 열린다.

export const SEC = 1000;
export const MIN = 60 * SEC;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const BAR_MS = 5 * MIN;
export const TICKS_PER_BAR = BAR_MS / SEC; // 300

export type Session = 'night' | 'pre' | 'regular' | 'post' | 'closed';

export const SESSION_LABEL: Record<Session, string> = {
  night: '나이트 세션',
  pre: '프리마켓',
  regular: '정규장',
  post: '애프터마켓',
  closed: '장 마감',
};

/** 나이트 세션인가, 데이 세션(프리·정규·애프터)인가 */
export function isDaySession(s: Session): boolean {
  return s === 'pre' || s === 'regular' || s === 'post';
}

export interface YMD {
  y: number;
  m: number; // 1-12
  d: number;
}

export function ymdKey({ y, m, d }: YMD): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseYmd(key: string): YMD {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m, d };
}

export function dow(ymd: YMD): number {
  return new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d)).getUTCDay();
}

export function addDays(ymd: YMD, n: number): YMD {
  const t = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d) + n * DAY);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

function nthWeekday(y: number, m: number, weekday: number, n: number): number {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}

function lastWeekday(y: number, m: number, weekday: number): number {
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastDow = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay();
  return lastDay - ((lastDow - weekday + 7) % 7);
}

// ── 미국 서머타임: 3월 둘째 일요일 02:00 ~ 11월 첫째 일요일 02:00 (현지) ──
const dstCache = new Map<number, [number, number]>();
function dstRange(y: number): [number, number] {
  let r = dstCache.get(y);
  if (!r) {
    const start = Date.UTC(y, 2, nthWeekday(y, 3, 0, 2), 7); // 02:00 EST = 07:00 UTC
    const end = Date.UTC(y, 10, nthWeekday(y, 11, 0, 1), 6); // 02:00 EDT = 06:00 UTC
    r = [start, end];
    dstCache.set(y, r);
  }
  return r;
}

export function isUsDst(utcMs: number): boolean {
  const y = new Date(utcMs).getUTCFullYear();
  const [s, e] = dstRange(y);
  return utcMs >= s && utcMs < e;
}

export function etOffsetMs(utcMs: number): number {
  return (isUsDst(utcMs) ? -4 : -5) * HOUR;
}

export interface WallTime extends YMD {
  hh: number;
  mm: number;
  ss: number;
  dow: number;
  minuteOfDay: number;
}

function wall(ms: number): WallTime {
  const t = new Date(ms);
  const hh = t.getUTCHours();
  const mm = t.getUTCMinutes();
  return {
    y: t.getUTCFullYear(),
    m: t.getUTCMonth() + 1,
    d: t.getUTCDate(),
    hh,
    mm,
    ss: t.getUTCSeconds(),
    dow: t.getUTCDay(),
    minuteOfDay: hh * 60 + mm,
  };
}

export function etWall(utcMs: number): WallTime {
  return wall(utcMs + etOffsetMs(utcMs));
}

export function kstWall(utcMs: number): WallTime {
  return wall(utcMs + 9 * HOUR);
}

/** 뉴욕 현지 시각(날짜, 분) → UTC ms */
export function etToUtc(ymd: YMD, minuteOfDay: number): number {
  const naive = Date.UTC(ymd.y, ymd.m - 1, ymd.d) + minuteOfDay * MIN;
  // 오프셋은 결과 시각 기준으로 한 번 보정한다.
  let utc = naive + 5 * HOUR;
  utc = naive - etOffsetMs(utc);
  return utc;
}

// ── NUCA 휴장일 (미국 휴장일 기반, 세계관 12장) ──
function easterSunday(y: number): YMD {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { y, m: month, d: day };
}

export interface Holiday {
  key: string;
  name: string;
}

const holidayCache = new Map<number, Map<string, string>>();

function observed(ymd: YMD, allowFridayShift = true): YMD | null {
  const w = dow(ymd);
  if (w === 6) return allowFridayShift ? addDays(ymd, -1) : null;
  if (w === 0) return addDays(ymd, 1);
  return ymd;
}

export function holidaysOf(y: number): Map<string, string> {
  let map = holidayCache.get(y);
  if (map) return map;
  map = new Map();
  const add = (ymd: YMD | null, name: string) => {
    if (ymd && ymd.y === y) map!.set(ymdKey(ymd), name);
  };
  add(observed({ y, m: 1, d: 1 }, false), '신년');
  add({ y, m: 1, d: nthWeekday(y, 1, 1, 3) }, '시민권의 날');
  add({ y, m: 2, d: nthWeekday(y, 2, 1, 3) }, '헌장의 날');
  add(addDays(easterSunday(y), -2), '성금요일');
  add({ y, m: 5, d: lastWeekday(y, 5, 1) }, '추모의 날');
  add(observed({ y, m: 6, d: 19 }), '해방의 날');
  add(observed({ y, m: 7, d: 4 }), '건국기념일');
  add({ y, m: 9, d: nthWeekday(y, 9, 1, 1) }, '노동절');
  add({ y, m: 11, d: nthWeekday(y, 11, 4, 4) }, '감사절');
  add(observed({ y, m: 12, d: 25 }), '성탄절');
  holidayCache.set(y, map);
  return map;
}

/** 역사 속 임시 휴장 (RE22 대정전 이틀) */
const SPECIAL_CLOSURES = new Map<string, string>([
  ['2022-02-14', '대정전 임시 휴장'],
  ['2022-02-15', '대정전 임시 휴장'],
]);

export function holidayName(ymd: YMD): string | null {
  const key = ymdKey(ymd);
  return SPECIAL_CLOSURES.get(key) ?? holidaysOf(ymd.y).get(key) ?? null;
}

export function isTradingDay(ymd: YMD): boolean {
  const w = dow(ymd);
  if (w === 0 || w === 6) return false;
  return holidayName(ymd) === null;
}

/** 조기 폐장: 감사절 다음 날, 12월 24일. 정규장이 3시간 일찍 끝나고 애프터마켓도 17:00에 끝난다. */
export function isEarlyClose(ymd: YMD): boolean {
  if (!isTradingDay(ymd)) return false;
  const thanks = nthWeekday(ymd.y, 11, 4, 4);
  if (ymd.m === 11 && ymd.d === thanks + 1) return true;
  if (ymd.m === 12 && ymd.d === 24) return true;
  return false;
}

export const NIGHT_OPEN_MIN = 21 * 60; // 전날 21:00
export const PRE_OPEN_MIN = 4 * 60;
export const REG_OPEN_MIN = 9 * 60 + 30;
export const REG_CLOSE_MIN = 16 * 60;
export const REG_CLOSE_EARLY_MIN = 13 * 60;
export const POST_CLOSE_MIN = 20 * 60;
export const POST_CLOSE_EARLY_MIN = 17 * 60;

export function regularCloseMin(ymd: YMD): number {
  return isEarlyClose(ymd) ? REG_CLOSE_EARLY_MIN : REG_CLOSE_MIN;
}

export function postCloseMin(ymd: YMD): number {
  return isEarlyClose(ymd) ? POST_CLOSE_EARLY_MIN : POST_CLOSE_MIN;
}

export interface SessionInfo {
  session: Session;
  /** 이 시각이 속한 거래일(뉴욕 날짜). 장 마감이면 null */
  tradingDay: string | null;
  /** 세션 시작·끝 (UTC ms) */
  start: number;
  end: number;
}

const sessionCache = new Map<number, SessionInfo>();

/** 시각 → 세션. 5분 경계에서 자주 부르므로 바 단위로 캐시한다. */
export function sessionAt(utcMs: number): SessionInfo {
  const key = Math.floor(utcMs / BAR_MS);
  if (utcMs % BAR_MS === 0) {
    const hit = sessionCache.get(key);
    if (hit) return hit;
  }
  const info = computeSession(utcMs);
  if (utcMs % BAR_MS === 0) {
    if (sessionCache.size > 50000) sessionCache.clear();
    sessionCache.set(key, info);
  }
  return info;
}

function computeSession(utcMs: number): SessionInfo {
  const et = etWall(utcMs);
  const today: YMD = { y: et.y, m: et.m, d: et.d };
  const mod = et.minuteOfDay;
  if (mod >= NIGHT_OPEN_MIN) {
    const next = addDays(today, 1);
    if (isTradingDay(next)) {
      return {
        session: 'night',
        tradingDay: ymdKey(next),
        start: etToUtc(today, NIGHT_OPEN_MIN),
        end: etToUtc(next, PRE_OPEN_MIN),
      };
    }
  } else if (isTradingDay(today)) {
    const close = regularCloseMin(today);
    const postClose = postCloseMin(today);
    if (mod < PRE_OPEN_MIN) {
      return {
        session: 'night',
        tradingDay: ymdKey(today),
        start: etToUtc(addDays(today, -1), NIGHT_OPEN_MIN),
        end: etToUtc(today, PRE_OPEN_MIN),
      };
    }
    if (mod < REG_OPEN_MIN) {
      return { session: 'pre', tradingDay: ymdKey(today), start: etToUtc(today, PRE_OPEN_MIN), end: etToUtc(today, REG_OPEN_MIN) };
    }
    if (mod < close) {
      return { session: 'regular', tradingDay: ymdKey(today), start: etToUtc(today, REG_OPEN_MIN), end: etToUtc(today, close) };
    }
    if (mod < postClose) {
      return { session: 'post', tradingDay: ymdKey(today), start: etToUtc(today, close), end: etToUtc(today, postClose) };
    }
  }
  return { session: 'closed', tradingDay: null, start: utcMs, end: nextOpen(utcMs) };
}

/** 다음 세션(나이트 세션)이 열리는 시각 */
export function nextOpen(utcMs: number): number {
  const et = etWall(utcMs);
  let day: YMD = { y: et.y, m: et.m, d: et.d };
  for (let i = 0; i < 15; i++) {
    const next = addDays(day, 1);
    if (isTradingDay(next)) {
      const t = etToUtc(day, NIGHT_OPEN_MIN);
      if (t > utcMs) return t;
    }
    day = next;
  }
  return utcMs + 7 * DAY;
}

export function barOf(ms: number): number {
  return Math.floor(ms / BAR_MS);
}

export function barStart(bar: number): number {
  return bar * BAR_MS;
}

/**
 * 세션별 분산 배분 (하루 분산 중 몫). 정규장에 가장 많이 몰린다.
 * 하루 전체 분산은 23시간 도입 전과 같게 두고 장외 몫(35%)만 세션별로 다시 나눴다.
 */
export const SESSION_VAR_SHARE: Record<Session, number> = { night: 0.12, pre: 0.13, regular: 0.65, post: 0.1, closed: 0 };
export const SESSION_BARS: Record<Session, number> = { night: 84, pre: 66, regular: 78, post: 48, closed: 1 };
/** 세션별 거래량 몫. 현실 나스닥처럼 나이트 세션 거래는 아주 적다. */
export const SESSION_VOLUME_SHARE: Record<Session, number> = { night: 0.03, pre: 0.08, regular: 0.82, post: 0.07, closed: 0 };
export const OPEN_BARS_PER_YEAR = 252 * (84 + 66 + 78 + 48);

/** 나이트 세션 고정 가격 밴드: 공식 종가 기준 ±20% (최소 3 NUD). 닿아도 정지는 없고 밖으로는 체결되지 않는다. */
export const NIGHT_BAND = 0.2;
export const NIGHT_BAND_MIN_NUD = 3;
export function nightBandPct(refClose: number): number {
  return refClose > 0 ? Math.max(NIGHT_BAND, NIGHT_BAND_MIN_NUD / refClose) : NIGHT_BAND;
}
/** 나이트 세션 지정가 허용 폭: 현재가 기준 ±10% 또는 0.50 NUD 중 큰 쪽 */
export function nightCollarPct(ref: number): number {
  return ref > 0 ? Math.max(0.1, 0.5 / ref) : 0.1;
}

/** 한 바가 연간 분산에서 차지하는 비율 */
export function barVarFraction(s: Session): number {
  if (s === 'closed') return 0;
  return SESSION_VAR_SHARE[s] / SESSION_BARS[s] / 252;
}

/** 정규장 마감 35분 전 이후인가 (서킷브레이커 1·2단계 미발동 구간) */
export function inLastMinutesOfRegular(utcMs: number, minutes: number): boolean {
  const s = sessionAt(utcMs);
  return s.session === 'regular' && s.end - utcMs <= minutes * MIN;
}

/** 원자재(CNCX) 거래 시간: ET 일 18:00 ~ 금 17:00, 매일 17:00~18:00 휴식 */
export function isCommodityOpen(utcMs: number): boolean {
  const et = etWall(utcMs);
  const mod = et.minuteOfDay;
  if (mod >= 17 * 60 && mod < 18 * 60) return false;
  if (et.dow === 6) return false;
  if (et.dow === 0) return mod >= 18 * 60;
  if (et.dow === 5) return mod < 17 * 60;
  return true;
}

export const COMMODITY_BARS_PER_YEAR = 52 * 5 * 23 * 12;

/** 거래일 목록 (from 포함, to 포함) */
export function tradingDaysBetween(from: YMD, to: YMD): YMD[] {
  const out: YMD[] = [];
  let d = from;
  const end = ymdKey(to);
  for (let guard = 0; guard < 20000; guard++) {
    if (isTradingDay(d)) out.push(d);
    if (ymdKey(d) >= end) break;
    d = addDays(d, 1);
  }
  return out;
}

export function reYear(y: number): number {
  return y - 2000;
}

const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];

/** "RE26.12.05 (토) 14:32:10" — 한국 시각 */
export function formatKst(utcMs: number, withSeconds = true): string {
  const k = kstWall(utcMs);
  const p = (n: number) => String(n).padStart(2, '0');
  const time = withSeconds ? `${p(k.hh)}:${p(k.mm)}:${p(k.ss)}` : `${p(k.hh)}:${p(k.mm)}`;
  return `RE${reYear(k.y)}.${p(k.m)}.${p(k.d)} (${DOW_KO[k.dow]}) ${time}`;
}

export function formatKstShort(utcMs: number): string {
  const k = kstWall(utcMs);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(k.m)}.${p(k.d)} ${p(k.hh)}:${p(k.mm)}`;
}

export function formatReDate(ymd: YMD): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `RE${reYear(ymd.y)}.${p(ymd.m)}.${p(ymd.d)}`;
}
