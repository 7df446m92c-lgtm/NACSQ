import { describe, expect, it } from 'vitest';
import { ALL_COMPANIES } from '../src/engine/data/companies';
import { TRAITS, fits } from '../src/engine/data/companyTraits';
import { COMPANY_SPECIFIC, GENERIC_COMPANY } from '../src/engine/data/newsTemplates';
import { HEARINGS, REVIEWS } from '../src/engine/data/calendarData';
import { eventsBetween } from '../src/engine/events';
import { KIND_LABEL } from '../src/ui/hud/NuxCalendar';

describe('기업에 맞는 기사', () => {
  it('모든 회사에 사업 성격표가 있고, 회사마다 원작 기사가 좋은 것·나쁜 것 각각 3개 이상이다', () => {
    for (const c of ALL_COMPANIES) {
      expect(TRAITS[c.ticker], c.ticker).toBeDefined();
      const own = COMPANY_SPECIFIC[c.ticker] ?? [];
      expect(own.filter((t) => t.sign > 0).length, c.ticker).toBeGreaterThanOrEqual(3);
      expect(own.filter((t) => t.sign < 0).length, c.ticker).toBeGreaterThanOrEqual(3);
      expect(HEARINGS[c.ticker], c.ticker).toBeDefined();
    }
  });
  it('보안·서비스 회사에는 리콜·공장 기사가 나오지 않는다', () => {
    const pool = (t: string) => GENERIC_COMPANY.filter((g) => fits(t, g.need, g.avoid)).map((g) => g.h);
    for (const t of ['HELX', 'TRAT', 'BRGS', 'ORCA']) expect(pool(t).some((h) => /리콜|회수/.test(h)), t).toBe(false);
    expect(pool('HELX').some((h) => /가동률/.test(h))).toBe(false);
    expect(pool('STRK').some((h) => /리콜/.test(h))).toBe(true);
    // 정부 지배 회사에는 행동주의 펀드 분할 요구가 없다
    expect(pool('BRGS').some((h) => /분할 상장/.test(h))).toBe(false);
  });
});

describe('늘어난 일정', () => {
  const from = Date.parse('2027-01-01T05:00:00Z');
  const year = eventsBetween(from, from + 365 * 86400_000);
  it('청문회는 8월(의회 휴회)을 빼고 달마다 열리고, 모든 회사가 한 해 한 번 주주총회를 연다', () => {
    const hear = year.filter((e) => e.kind === 'hearing');
    const months = new Set(hear.map((e) => new Date(e.time).getUTCMonth() + 1));
    expect(months.size).toBe(11);
    expect(months.has(8)).toBe(false);
    const agm = year.filter((e) => e.kind === 'agm');
    expect(new Set(agm.map((e) => e.tickers[0])).size).toBe(ALL_COMPANIES.length);
    expect(year.some((e) => e.title === '스타크 엑스포')).toBe(true);
  });
  it('정부·세계관 일정과 심사 결과가 있고, 모든 일정 종류에 이름표가 있다', () => {
    expect(year.filter((e) => e.kind === 'review').length).toBeGreaterThanOrEqual(12);
    for (const k of ['budget', 'testify', 'symposium', 'stress', 'ndaa', 'fiscal', 'omnic', 'rubicon', 'quarantine']) expect(year.some((e) => e.civic === k), k).toBe(true);
    for (const e of year) expect(KIND_LABEL[e.kind], e.kind).toBeTruthy();
    for (const e of year.filter((x) => x.kind === 'review')) expect(REVIEWS[e.tickers[0]]).toBeDefined();
    // 일정이 예전보다 훨씬 많다 (1년 400개 이상)
    expect(year.length).toBeGreaterThan(400);
  });
});
