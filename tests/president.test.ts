import { describe, expect, it } from 'vitest';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { barOf, DAY } from '../src/engine/calendar';
import type { NewsItem } from '../src/engine/types';

function run(seed: number, days: number): NewsItem[] {
  const ctx = buildCtx();
  const start = Date.parse('2026-12-15T06:00:00+09:00');
  const state = createInitialState(seed, start, ctx);
  const end = barOf(start + days * DAY);
  const out: NewsItem[] = [];
  for (let b = state.bar; b < end; b++) {
    const r = simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null });
    for (const n of r.news) if (n.category === 'politics') out.push(n);
  }
  return out;
}

describe('NUCA 대통령 렉스 홀컴', () => {
  it('리버티 피드 글이 꾸준히 나오고, 같은 시드면 같은 글이다', () => {
    const a = run(7, 120);
    const b = run(7, 120);
    expect(a.length).toBeGreaterThan(80);
    expect(a.map((n) => n.headline)).toEqual(b.map((n) => n.headline));
    expect(a.every((n) => !!n.post)).toBe(true);
    // 시장을 움직이는 글(관세·의장·기업)이 섞여 있다
    expect(a.some((n) => Object.keys(n.impact).length > 20)).toBe(true);
    expect(a.some((n) => n.tickers.length === 1)).toBe(true);
  });
});
