import { describe, expect, it } from 'vitest';
import { generateHistory } from '../src/engine/history';
import { COMPANIES } from '../src/engine/data/companies';

const LAST = { y: 2026, m: 12, d: 4 };

describe('과거 차트 생성', () => {
  const h = generateHistory(20261205, LAST);
  const last = h.days.length - 1;

  it('RE5 개장부터 첫 실행 직전 거래일까지 일봉이 있다', () => {
    expect(h.days[0]).toBe('2005-01-03');
    expect(h.days[last]).toBe('2026-12-04');
    expect(h.days.length).toBeGreaterThan(5400);
  });

  it('마지막 종가가 V5 기준가와 같다', () => {
    COMPANIES.forEach((c, i) => {
      expect(h.stocks[i].close[last]).toBeCloseTo(c.price, 2);
    });
  });

  it('지수가 1,000에서 출발해 RE25 말 4,600을 지난다', () => {
    expect(h.index.close[0]).toBeCloseTo(1000, 0);
    const re25 = h.days.indexOf('2025-12-31');
    expect(h.index.close[re25]).toBeCloseTo(4600, -1);
    const re15low = h.days.indexOf('2015-11-18');
    expect(h.index.close[re15low]).toBeCloseTo(1560, -1);
    const re22low = h.days.indexOf('2022-03-25');
    expect(h.index.close[re22low]).toBeCloseTo(2240, -1);
  });

  it('상장 전에는 값이 없고, 모든 가격이 양수다', () => {
    COMPANIES.forEach((c, i) => {
      const s = h.stocks[i];
      expect(h.days[s.first] >= c.listed).toBe(true);
      for (let d = s.first; d <= last; d++) {
        expect(s.close[d]).toBeGreaterThan(0);
        expect(s.high[d]).toBeGreaterThanOrEqual(s.low[d]);
      }
    });
  });

  it('공통 보정 폭이 지나치지 않다', () => {
    const [lo, hi] = h.correctionRange;
    expect(hi - lo).toBeLessThan(0.9);
  });

  it('같은 시드면 같은 역사', () => {
    const h2 = generateHistory(20261205, LAST);
    expect(Array.from(h2.stocks[3].close.slice(0, 50))).toEqual(Array.from(h.stocks[3].close.slice(0, 50)));
  });

  it('출발가 요약 (참고 출력)', () => {
    const rows = COMPANIES.map((c, i) => {
      const s = h.stocks[i];
      return `${c.ticker} ${h.days[s.first]} ${s.close[s.first].toFixed(2)} → ${s.close[last].toFixed(2)}`;
    });
    console.log(rows.join('\n'), '\ncorrection', h.correctionRange);
    expect(rows.length).toBe(30);
  });
});
