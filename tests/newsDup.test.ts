import { describe, expect, it } from 'vitest';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { barOf, DAY } from '../src/engine/calendar';
import type { NewsItem } from '../src/engine/types';

const kst = (s: string) => Date.parse(s + '+09:00');

describe('뉴스 중복', () => {
  it('일상 기사(종목·업종·거시·원자재)는 같은 제목이 이틀 안에 다시 나오지 않는다', () => {
    const ctx = buildCtx();
    const start = kst('2026-12-15T06:00:00');
    const state = createInitialState(20261215, start, ctx);
    const end = barOf(start + 60 * DAY);
    const last = new Map<string, number>();
    const dups: string[] = [];
    for (let b = state.bar; b < end; b++) {
      const r = simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null });
      for (const n of r.news as NewsItem[]) {
        if (!['company', 'sector', 'macro'].includes(n.category)) continue;
        const prev = last.get(n.headline);
        if (prev != null && n.time - prev < 2 * DAY) dups.push(n.headline);
        last.set(n.headline, n.time);
      }
    }
    expect(dups).toEqual([]);
  });
});
