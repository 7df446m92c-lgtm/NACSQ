import { describe, expect, it } from 'vitest';
import { formatKst, HOLIDAY_REASON, addDays, holidayName, holidayNow, holidaysOf, isEarlyClose, isTradingDay, marketNotice, sessionAt, ymdKey } from '../src/engine/calendar';

const kst = (s: string) => Date.parse(s + '+09:00');

describe('세션 시간 (한국 시각)', () => {
  it('겨울(서머타임 아님): 데이 10:00, 프리 18:00, 정규 23:30~06:00', () => {
    // 2026-12-07 월요일
    expect(sessionAt(kst('2026-12-07T09:59:00')).session).toBe('closed');
    expect(sessionAt(kst('2026-12-07T10:00:00')).session).toBe('day');
    expect(sessionAt(kst('2026-12-07T17:59:00')).session).toBe('day');
    expect(sessionAt(kst('2026-12-07T18:00:00')).session).toBe('pre');
    expect(sessionAt(kst('2026-12-07T23:29:00')).session).toBe('pre');
    expect(sessionAt(kst('2026-12-07T23:30:00')).session).toBe('regular');
    expect(sessionAt(kst('2026-12-08T05:59:00')).session).toBe('regular');
    expect(sessionAt(kst('2026-12-08T06:00:00')).session).toBe('closed');
    expect(sessionAt(kst('2026-12-07T23:30:00')).tradingDay).toBe('2026-12-07');
  });

  it('여름(서머타임): 세 세션 모두 1시간 앞당김', () => {
    // 2026-07-13 월요일
    expect(sessionAt(kst('2026-07-13T09:00:00')).session).toBe('day');
    expect(sessionAt(kst('2026-07-13T17:00:00')).session).toBe('pre');
    expect(sessionAt(kst('2026-07-13T22:30:00')).session).toBe('regular');
    expect(sessionAt(kst('2026-07-14T05:00:00')).session).toBe('closed');
  });

  it('주말은 닫힘, 월요일 데이마켓은 월요일 오전에 열림', () => {
    expect(sessionAt(kst('2026-12-05T12:00:00')).session).toBe('closed'); // 토
    expect(sessionAt(kst('2026-12-06T12:00:00')).session).toBe('closed'); // 일
    expect(sessionAt(kst('2026-12-07T10:05:00')).tradingDay).toBe('2026-12-07');
  });
});

describe('NUCA 휴장일', () => {
  it('추수감사절·성탄절 휴장, 다음 날·전날 조기 폐장', () => {
    expect(holidayName({ y: 2026, m: 11, d: 26 })).toBe('추수감사절');
    expect(isTradingDay({ y: 2026, m: 12, d: 25 })).toBe(false);
    expect(isEarlyClose({ y: 2026, m: 11, d: 27 })).toBe(true);
    expect(isEarlyClose({ y: 2026, m: 12, d: 24 })).toBe(true);
    // 조기 폐장일 정규장은 13:00 ET = 03:00 KST에 끝남
    expect(sessionAt(kst('2026-12-25T02:59:00')).session).toBe('regular');
    expect(sessionAt(kst('2026-12-25T03:00:00')).session).toBe('closed');
  });

  it('만조의 날·헌장의 날', () => {
    expect(holidayName({ y: 2027, m: 3, d: 26 })).toBe('만조의 날');
    expect(holidayName({ y: 2027, m: 2, d: 15 })).toBe('헌장의 날');
  });

  it('휴장·조기 폐장 날짜가 NYSE 공식 일정(2026~2028)과 같다', () => {
    const closed: Record<number, string[]> = {
      2026: ['01-01', '01-19', '02-16', '04-03', '05-25', '06-19', '07-03', '09-07', '11-26', '12-25'],
      2027: ['01-01', '01-18', '02-15', '03-26', '05-31', '06-18', '07-05', '09-06', '11-25', '12-24'],
      2028: ['01-17', '02-21', '04-14', '05-29', '06-19', '07-04', '09-04', '11-23', '12-25'],
    };
    const early: Record<number, string[]> = { 2026: ['11-27', '12-24'], 2027: ['11-26'], 2028: ['07-03', '11-24'] };
    for (const y of [2026, 2027, 2028]) {
      const c: string[] = [];
      const e: string[] = [];
      for (let d = { y, m: 1, d: 1 }; d.y === y; d = addDays(d, 1)) {
        const n = marketNotice(d);
        if (n) (n.type === 'closed' ? c : e).push(ymdKey(d).slice(5));
        expect(n?.type === 'early').toBe(isEarlyClose(d));
      }
      expect(c).toEqual(closed[y]);
      expect(e).toEqual(early[y]);
      for (const name of holidaysOf(y).values()) expect(HOLIDAY_REASON[name]).toBeTruthy();
    }
  });

  it('대체 휴장과 지금 휴장 중인지', () => {
    expect(marketNotice({ y: 2027, m: 7, d: 5 })).toMatchObject({ name: '연합의 날', moved: true });
    expect(marketNotice({ y: 2026, m: 12, d: 25 })).toMatchObject({ name: '성탄절', moved: false });
    expect(holidayNow(kst('2026-12-25T09:59:00'))).toBe(null); // 24일 조기 폐장 뒤
    expect(holidayNow(kst('2026-12-25T16:00:00'))).toBe('성탄절');
    expect(holidayNow(kst('2026-12-26T05:59:00'))).toBe('성탄절');
    expect(holidayNow(kst('2026-12-26T06:00:00'))).toBe(null);
  });

  it('RE 날짜 표기', () => {
    expect(formatKst(kst('2026-12-05T14:32:10'))).toBe('RE26.12.05 (토) 14:32:10');
  });
});
