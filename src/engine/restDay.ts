// 장이 쉬는 날. 뉴스는 뉴욕 달력으로 거래가 없는 날(주말·휴장일)을, 커뮤니티는 마지막 장이 끝난 뒤부터 다시 열릴 때까지를 쉬는 때로 본다.
import { DAY_OPEN_MIN, HOUR, addDays, dow, etToUtc, etWall, holidayName, isTradingDay, kstWall, nextOpen, sessionAt, type YMD } from './calendar';

/**
 * 쉬는 날 뉴스 규칙을 쓰기 시작하는 때 (뉴욕 2026-12-26 0시). 그 전 뉴스와 시세는 예전 규칙 그대로라 바뀌지 않는다.
 * 이 뒤를 예전 규칙으로 이미 계산한 기기는 engine.ts가 계좌를 남기고 시장만 다시 계산한다.
 */
export const REST_FROM = etToUtc({ y: 2026, m: 12, d: 26 }, 0);

/** 신고가를 뒤돌아보는 분석 기사를 평일에 내지 않고 쉬는 날까지 모으기 시작하는 때 (뉴욕 2026-12-28 0시, records.ts) */
export const DEEP_FROM = etToUtc({ y: 2026, m: 12, d: 28 }, 0);

export interface RestDay {
  day: YMD;
  /** 휴장일 이름. 주말이면 null */
  holiday: string | null;
}

/** 뉴스: 이 시각이 거래 없는 날이고 장도 닫혀 있으면 그 날. 일요일 밤 데이마켓이 열리면 평일과 같다 */
export function restDayAt(t: number): RestDay | null {
  if (t < REST_FROM) return null;
  const w = etWall(t);
  const day = { y: w.y, m: w.m, d: w.d };
  if (isTradingDay(day) || sessionAt(t).session !== 'closed') return null;
  return { day, holiday: holidayName(day) };
}

export interface Break {
  /** 다시 열리는 시각 */
  opens: number;
  /** 남은 시간 (시간) */
  left: number;
  /** 이번에 쉬는 동안 낀 휴장일 */
  holiday: string | null;
  /** 오늘 장이 휴장일 때문에 닫혀 있다 */
  today: boolean;
  /** 쉬는 동안 토·일요일이 들어 있다 */
  weekend: boolean;
  /** 거래 없는 날 수 */
  days: number;
}

/** 커뮤니티: 평일 저녁 네 시간 쉬는 때가 아니라 하루 넘게 장이 닫혀 있으면 그 쉬는 때 */
export function breakAt(t: number): Break | null {
  if (sessionAt(t).session !== 'closed') return null;
  const w = etWall(t);
  // 지금부터 거꾸로 가며 마지막 거래일을 찾는다. 저녁 8시가 지났으면 다음 날 장이 열릴 차례다
  const next = addDays({ y: w.y, m: w.m, d: w.d }, w.minuteOfDay >= DAY_OPEN_MIN ? 1 : 0);
  let last = next;
  for (let k = 0; k < 10 && !isTradingDay(last); k++) last = addDays(last, -1);
  let holiday: string | null = null;
  let days = 0;
  let weekend = false;
  for (let d = addDays(last, 1); !isTradingDay(d) && days < 10; d = addDays(d, 1)) {
    days++;
    if (dow(d) % 6 === 0) weekend = true;
    holiday ??= holidayName(d);
  }
  if (!days) return null;
  const opens = nextOpen(t);
  return { opens, left: Math.max(1, Math.round((opens - t) / HOUR)), holiday, today: holidayName(next) !== null, weekend, days };
}

const DOW = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
/** 한국 시각 요일과 시: "월요일 오전 10시" */
export function kstDayHour(t: number): { dow: string; hour: string } {
  const k = kstWall(t);
  return { dow: DOW[k.dow], hour: `${k.hh < 12 ? '오전' : '오후'} ${k.hh % 12 || 12}시` };
}
