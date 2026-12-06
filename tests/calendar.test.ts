import { describe, expect, it } from 'vitest';
import { formatKst, holidayName, isEarlyClose, isTradingDay, sessionAt } from '../src/engine/calendar';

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
  it('감사절·성탄절 휴장, 다음 날·전날 조기 폐장', () => {
    expect(holidayName({ y: 2026, m: 11, d: 26 })).toBe('감사절');
    expect(isTradingDay({ y: 2026, m: 12, d: 25 })).toBe(false);
    expect(isEarlyClose({ y: 2026, m: 11, d: 27 })).toBe(true);
    expect(isEarlyClose({ y: 2026, m: 12, d: 24 })).toBe(true);
    // 조기 폐장일 정규장은 13:00 ET = 03:00 KST에 끝남
    expect(sessionAt(kst('2026-12-25T02:59:00')).session).toBe('regular');
    expect(sessionAt(kst('2026-12-25T03:00:00')).session).toBe('closed');
  });

  it('성금요일·헌장의 날', () => {
    expect(holidayName({ y: 2027, m: 3, d: 26 })).toBe('성금요일');
    expect(holidayName({ y: 2027, m: 2, d: 15 })).toBe('헌장의 날');
  });

  it('RE 날짜 표기', () => {
    expect(formatKst(kst('2026-12-05T14:32:10'))).toBe('RE26.12.05 (토) 14:32:10');
  });
});
