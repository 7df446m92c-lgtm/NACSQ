// 13F 공시: 일정, 규모, 지분이 말이 되는지 본다.
import { beforeAll, describe, expect, it } from 'vitest';
import { ymdKey } from '../src/engine/calendar';
import { ALL_COMPANIES, ALL_INDEX, floatRatios, sharesOf } from '../src/engine/data/companies';
import { GOV_STAKE, INSTITUTIONS, PUT_TARGETS, institutionOf } from '../src/engine/data/institutions';
import { WORLD } from '../src/engine/engine';
import { closeFinder, deadline, filedAt, filingBoard, holdersOf, institutionView, latestFiled, quarterEnd, sharesAt, type CloseAt } from '../src/engine/filings';
import { generateHistory } from '../src/engine/history';

const Q4 = 2026 * 4 + 3;
const at = (s: string) => Date.parse(`${s}+09:00`);
const NOW = at('2026-12-26T04:00');
let closeAt: CloseAt;
beforeAll(() => {
  const h = generateHistory(WORLD.seed, { y: 2026, m: 12, d: 14 });
  closeAt = closeFinder(h.days, h.stocks, []);
});

describe('공시 일정', () => {
  it('45일 뒤, 쉬는 날이면 다음 거래일이 마감이다', () => {
    expect([Q4, Q4 + 1, Q4 + 2, Q4 + 3].map((q) => ymdKey(deadline(q)))).toEqual(['2027-02-16', '2027-05-17', '2027-08-16', '2027-11-15']);
  });
  it('분기가 끝난 뒤부터 마감 시각 사이에 낸다', () => {
    for (const x of INSTITUTIONS)
      for (let q = Q4 - 3; q < Q4 + 8; q++) {
        const t = filedAt(WORLD.seed, x, q);
        expect(t).toBeGreaterThan(Date.parse(`${ymdKey(quarterEnd(q))}T23:59:59-05:00`));
        expect(t).toBeLessThanOrEqual(Date.parse(`${ymdKey(deadline(q))}T17:30:00-04:00`) + 3600_000);
      }
  });
  it('내기 전에는 지난 분기가 보인다', () => {
    const x = institutionOf('grain')!;
    const t = filedAt(WORLD.seed, x, Q4);
    expect(latestFiled(WORLD.seed, x, t - 1)).toBe(Q4 - 1);
    expect(latestFiled(WORLD.seed, x, t)).toBe(Q4);
  });
});

describe('보유 내역', () => {
  it('자료의 종목이 모두 있고 상장사는 자기 주식을 적지 않는다', () => {
    for (const x of INSTITUTIONS) {
      for (const t of Object.keys({ ...x.picks, ...x.stakes, ...x.tilt?.names })) expect(t in ALL_INDEX, `${x.key} ${t}`).toBe(true);
      expect(x.stakes?.[x.key]).toBeUndefined();
    }
    for (const t of PUT_TARGETS) expect(t in ALL_INDEX).toBe(true);
    expect(new Set(INSTITUTIONS.map((x) => x.key)).size).toBe(INSTITUTIONS.length);
  });
  it('28곳이 모두 나오고 규모가 기획과 비슷하다', () => {
    const b = filingBoard(WORLD.seed, NOW, closeAt);
    expect(b.rows).toHaveLength(28);
    expect(b.quarter).toBe(Q4 - 1);
    expect(b.next).toMatchObject({ quarter: Q4, filed: 0, total: 28 });
    for (const r of b.rows) {
      const size = institutionOf(r.key)!.sizeT * 1e12;
      if (size) expect((r.value || r.optionValue) / size, r.key).toBeGreaterThan(0.55);
      if (size) expect((r.value || r.optionValue) / size, r.key).toBeLessThan(1.6);
    }
  });
  it('어느 분기에도 유통 주식보다 많이 갖지 않는다', () => {
    const fl = floatRatios();
    for (let q = Q4 - 12; q < Q4; q++) {
      const sum = ALL_COMPANIES.map(() => 0);
      for (const x of INSTITUTIONS) sharesAt(WORLD.seed, x, q, closeAt).forEach((n, i) => (sum[i] += n));
      ALL_COMPANIES.forEach((c, i) => {
        if (closeAt(q)[i]) expect(sum[i] / sharesOf(c), `${c.ticker} ${q}`).toBeLessThan(Math.min(fl[i], 1 - (GOV_STAKE[c.ticker] ?? 0)));
      });
    }
  });
  it('종목 화면과 기관 화면의 숫자가 같고 지분 합이 100%를 넘지 않는다', () => {
    for (const c of ALL_COMPANIES) {
      const v = holdersOf(WORLD.seed, c.ticker, NOW, closeAt)!;
      expect(v.total + v.gov, c.ticker).toBeLessThan(1);
      for (const h of v.holders) expect(institutionView(WORLD.seed, h.key, NOW, closeAt)!.holdings.find((x) => x.ticker === c.ticker)?.shares).toBe(h.shares);
    }
  });
  it('상장 전인 회사는 아무도 갖고 있지 않다', () => {
    expect(holdersOf(WORLD.seed, 'CYLF', NOW, closeAt)).toMatchObject({ holders: [], total: 0 });
  });
  it('기관 성격대로 바뀐다: 지수는 거의 그대로, 퀀트는 크게, 레드 라인은 풋만', () => {
    const drift = (key: string) => {
      const v = institutionView(WORLD.seed, key, NOW, closeAt)!;
      return v.holdings.filter((h) => h.prevShares).reduce((s, h) => s + Math.abs(Math.log(h.shares / h.prevShares)), 0) / v.holdings.length;
    };
    expect(drift('nova')).toBeLessThan(0.03);
    expect(drift('ncquant')).toBeGreaterThan(0.2);
    const red = institutionView(WORLD.seed, 'redline', NOW, closeAt)!;
    expect(red.holdings).toHaveLength(0);
    expect(red.options.map((o) => o.side)).toEqual(['put', 'put', 'put']);
  });
});
