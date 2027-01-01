// 시간 모델: 세계 날짜 = 현실 날짜, RE년 = 서기 − 2000.
// 세션은 미국장 기준(뉴욕 시간)으로 계산하면 서머타임이 자동으로 맞는다.
//   데이마켓  ET 20:00(전날) ~ 04:00  = KST 10:00 ~ 18:00 (서머타임 09:00 ~ 17:00)
//   프리마켓  ET 04:00 ~ 09:30        = KST 18:00 ~ 23:30
//   정규장    ET 09:30 ~ 16:00        = KST 23:30 ~ 06:00
// 애프터마켓 없음.

export const SEC = 1000;
export const MIN = 60 * SEC;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const BAR_MS = 5 * MIN;
export const TICKS_PER_BAR = BAR_MS / SEC; // 300

export type Session = 'day' | 'pre' | 'regular' | 'closed';

export const SESSION_LABEL: Record<Session, string> = {
  day: '데이마켓',
  pre: '프리마켓',
  regular: '정규장',
  closed: '장 마감',
};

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

/** 휴장 사유 (캘린더에 보여 준다). 날짜는 NYSE 휴장일과 같고, 명절이 아닌 날은 이름과 사유를 세계관에 맞춘다. */
export const HOLIDAY_REASON: Record<string, string> = {
  신년: '새해 첫날이라 쉬어요',
  '시민권의 날': '구 미국이 무너진 뒤 모든 도시 주민이 똑같은 연합 시민권을 받은 것을 기념해요',
  '헌장의 날': 'RE0 캐피털 노트 시티에서 도시들이 헌장에 서명해 NUCA가 태어난 것을 기념해요',
  '만조의 날': '봄 첫 보름 무렵엔 카이랄 농도가 가장 높아져, 보이드아웃을 막으려고 도시들이 하루 이동과 거래를 멈춰요',
  '추모의 날': '보이드아웃과 옴닉 사태로 희생된 사람들을 추모해요',
  '도시 해방의 날': '1차 옴닉 사태가 끝나고 도시들이 옴닉에게서 풀려난 것을 기념해요',
  '연합의 날': 'RE7 카이랄 네트워크가 완공돼 모든 도시가 하나로 이어진 날을 기념해요',
  '재건의 날': '무너진 도시를 다시 세운 재건 노동자와 배달부들에게 감사하는 날이에요',
  추수감사절: '한 해를 감사하는 명절이라 쉬어요',
  성탄절: '성탄절이라 쉬어요',
  '대정전 임시 휴장': '블랙아웃 22로 전력망이 끊겨 거래소가 문을 닫았어요',
};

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
  add(addDays(easterSunday(y), -2), '만조의 날');
  add({ y, m: 5, d: lastWeekday(y, 5, 1) }, '추모의 날');
  add(observed({ y, m: 6, d: 19 }), '도시 해방의 날');
  add(observed({ y, m: 7, d: 4 }), '연합의 날');
  add({ y, m: 9, d: nthWeekday(y, 9, 1, 1) }, '재건의 날');
  add({ y, m: 11, d: nthWeekday(y, 11, 4, 4) }, '추수감사절');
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

/**
 * 조기 폐장 사유. 추수감사절 다음 날, 성탄절 전날(12/24), 연합의 날 전날(7/3). 그날이 휴장·주말이면 없다.
 * 정규장이 3시간 일찍 끝난다 (NYSE와 같은 규칙).
 */
export function earlyCloseName(ymd: YMD): string | null {
  if (!isTradingDay(ymd)) return null;
  if (ymd.m === 11 && ymd.d === nthWeekday(ymd.y, 11, 4, 4) + 1) return '추수감사절 다음 날';
  if (ymd.m === 12 && ymd.d === 24) return '성탄절 전날';
  if (ymd.m === 7 && ymd.d === 3) return '연합의 날 전날';
  return null;
}

export function isEarlyClose(ymd: YMD): boolean {
  return earlyCloseName(ymd) !== null;
}

const EARLY_REASON: Record<string, string> = {
  '추수감사절 다음 날': '추수감사절 연휴라 3시간 일찍 문을 닫아요',
  '성탄절 전날': '성탄절을 앞두고 3시간 일찍 문을 닫아요',
  '연합의 날 전날': '연합의 날을 앞두고 3시간 일찍 문을 닫아요',
};

/** 캘린더에 보여 줄 휴장·조기 폐장 */
export interface MarketNotice {
  /** 거래일(뉴욕 날짜) */
  day: YMD;
  type: 'closed' | 'early';
  name: string;
  reason: string;
  /** 원래 날짜가 주말이라 옮겨 쉬는 날 */
  moved: boolean;
}

/** 날짜가 고정된 휴장일 [월, 일]. 이 날짜가 아니면 대체 휴장이다 */
const FIXED_DATE: Record<string, [number, number]> = { 신년: [1, 1], '도시 해방의 날': [6, 19], '연합의 날': [7, 4], 성탄절: [12, 25] };

export function marketNotice(ymd: YMD): MarketNotice | null {
  const w = dow(ymd);
  if (w === 0 || w === 6) return null;
  const name = holidayName(ymd);
  if (name) {
    const f = FIXED_DATE[name];
    return { day: ymd, type: 'closed', name, reason: HOLIDAY_REASON[name], moved: !!f && (f[0] !== ymd.m || f[1] !== ymd.d) };
  }
  const early = earlyCloseName(ymd);
  return early ? { day: ymd, type: 'early', name: early, reason: EARLY_REASON[early], moved: false } : null;
}

/** from 날짜부터 n개의 휴장·조기 폐장 */
export function upcomingNotices(from: YMD, n: number): MarketNotice[] {
  const out: MarketNotice[] = [];
  for (let d = from, k = 0; k < 400 && out.length < n; k++, d = addDays(d, 1)) {
    const x = marketNotice(d);
    if (x) out.push(x);
  }
  return out;
}

/** 지금이 휴장일의 거래 시간대(전날 20:00 ~ 당일 16:00 ET)면 그 휴장일 이름 */
export function holidayNow(utcMs: number): string | null {
  const et = etWall(utcMs);
  const today: YMD = { y: et.y, m: et.m, d: et.d };
  const day = et.minuteOfDay >= DAY_OPEN_MIN ? addDays(today, 1) : today;
  if (et.minuteOfDay >= REG_CLOSE_MIN && et.minuteOfDay < DAY_OPEN_MIN) return null;
  return marketNotice(day)?.type === 'closed' ? holidayName(day) : null;
}

export const DAY_OPEN_MIN = 20 * 60; // 전날 20:00
export const PRE_OPEN_MIN = 4 * 60;
export const REG_OPEN_MIN = 9 * 60 + 30;
export const REG_CLOSE_MIN = 16 * 60;
export const REG_CLOSE_EARLY_MIN = 13 * 60;

export function regularCloseMin(ymd: YMD): number {
  return isEarlyClose(ymd) ? REG_CLOSE_EARLY_MIN : REG_CLOSE_MIN;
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
  if (mod >= DAY_OPEN_MIN) {
    const next = addDays(today, 1);
    if (isTradingDay(next)) {
      return {
        session: 'day',
        tradingDay: ymdKey(next),
        start: etToUtc(today, DAY_OPEN_MIN),
        end: etToUtc(next, PRE_OPEN_MIN),
      };
    }
  } else if (isTradingDay(today)) {
    const close = regularCloseMin(today);
    if (mod < PRE_OPEN_MIN) {
      return {
        session: 'day',
        tradingDay: ymdKey(today),
        start: etToUtc(addDays(today, -1), DAY_OPEN_MIN),
        end: etToUtc(today, PRE_OPEN_MIN),
      };
    }
    if (mod < REG_OPEN_MIN) {
      return { session: 'pre', tradingDay: ymdKey(today), start: etToUtc(today, PRE_OPEN_MIN), end: etToUtc(today, REG_OPEN_MIN) };
    }
    if (mod < close) {
      return { session: 'regular', tradingDay: ymdKey(today), start: etToUtc(today, REG_OPEN_MIN), end: etToUtc(today, close) };
    }
  }
  return { session: 'closed', tradingDay: null, start: utcMs, end: nextOpen(utcMs) };
}

/** 다음 세션(데이마켓)이 열리는 시각 */
export function nextOpen(utcMs: number): number {
  const et = etWall(utcMs);
  let day: YMD = { y: et.y, m: et.m, d: et.d };
  for (let i = 0; i < 15; i++) {
    const next = addDays(day, 1);
    if (isTradingDay(next)) {
      const t = etToUtc(day, DAY_OPEN_MIN);
      if (t > utcMs) return t;
    }
    day = next;
  }
  return utcMs + 7 * DAY;
}

/**
 * NUX Space 게시판 하루의 시작: 지금 시각이 속한 거래일의 데이마켓 개장(뉴욕 전날 20:00).
 * 주말·휴장일에는 마지막 거래일 게시판이 이어진다.
 */
export function boardStartOf(utcMs: number): number {
  const et = etWall(utcMs);
  let day: YMD = { y: et.y, m: et.m, d: et.d };
  for (let i = 0; i < 15; i++) {
    const t = etToUtc(day, DAY_OPEN_MIN);
    if (t <= utcMs && isTradingDay(addDays(day, 1))) return t;
    day = addDays(day, -1);
  }
  return utcMs - DAY;
}

export function barOf(ms: number): number {
  return Math.floor(ms / BAR_MS);
}

export function barStart(bar: number): number {
  return bar * BAR_MS;
}

/** 세션별 분산 배분 (하루 분산 중 몫). 정규장에 가장 많이 몰린다. */
export const SESSION_VAR_SHARE: Record<Session, number> = { day: 0.2, pre: 0.15, regular: 0.65, closed: 0 };
export const SESSION_BARS: Record<Session, number> = { day: 96, pre: 66, regular: 78, closed: 1 };
export const OPEN_BARS_PER_YEAR = 252 * (96 + 66 + 78);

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
