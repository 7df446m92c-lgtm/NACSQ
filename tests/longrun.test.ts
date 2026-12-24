import { describe, expect, it } from 'vitest';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { barOf, DAY } from '../src/engine/calendar';
import { COMPANIES } from '../src/engine/data/companies';

// 1년 가벼운 모드 점검. 긴 보정은 npm run calibrate (scripts/calibrate.ts).
const kst = (s: string) => Date.parse(s + '+09:00');

describe('1년 장기 점검', () => {
  it('가격·원자재가 터무니없이 튀지 않는다', () => {
    const ctx = buildCtx();
    const start = kst('2026-12-05T06:00:00');
    const state = createInitialState(4242, start, ctx);
    const end = barOf(start + 365 * DAY);
    let days = 0;
    for (let b = state.bar; b < end; b++) {
      const r = simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null });
      if (r.dailyClose) days++;
    }
    expect(days).toBeGreaterThan(245);
    expect(days).toBeLessThan(255);
    state.stocks.forEach((s, i) => {
      const g = Math.exp(s.lnP) / COMPANIES[i].price;
      // 한 종목은 시드에 따라 1년에 0.27~4.8배까지 벌어진다 (시드 5개로 잰 값). 그 밖이면 이상
      expect(g, COMPANIES[i].ticker).toBeGreaterThan(0.2);
      expect(g, COMPANIES[i].ticker).toBeLessThan(5.5);
    });
    expect(state.index.level).toBeGreaterThan(4960 * 0.6);
    expect(state.index.level).toBeLessThan(4960 * 1.6);
    expect(state.vib.display / 9000).toBeLessThan(2.5);
    expect(state.uno.display / 20000).toBeLessThan(3);
    expect(Object.keys(state.pending).length).toBeLessThan(400);
  }, 300_000);
});
