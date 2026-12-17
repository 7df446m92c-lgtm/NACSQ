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

describe('NUCA 대통령 브리짓 스트랜드', () => {
  it('성명·정상회의 소식이 나오고, 같은 시드면 같은 결과다', () => {
    const a = run(7, 200);
    const b = run(7, 200);
    expect(a.length).toBeGreaterThan(40);
    expect(a.map((n) => n.headline)).toEqual(b.map((n) => n.headline));
    // 정책 발표(업종)와 정상회의 결과가 섞여 있다
    expect(a.some((n) => /^\[(G20|G7|APEC|방위조약|공화국 원로원|비브라늄 협정|재연결 서밋|평화회담|.+ 정상회담)\]/.test(n.headline))).toBe(true);
    expect(a.some((n) => n.eventPhase === 'result' && !!n.eventId?.startsWith('summit-'))).toBe(true);
    expect(a.some((n) => Object.keys(n.impact).length >= 3)).toBe(true);
    // 성명은 스트랜드 대통령 이름으로 나온다
    expect(a.some((n) => n.body.includes('스트랜드 대통령'))).toBe(true);
  });

  it('정상회의 일정: RE26 G20은 캐피털 노트 시티 12/14~15, RE27은 맨체스터 11/27~28', async () => {
    const { eventsBetween } = await import('../src/engine/events');
    const g = (from: string, to: string) => eventsBetween(Date.parse(from), Date.parse(to)).filter((e) => e.summit === 'g20');
    const e26 = g('2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z');
    expect(e26.map((e) => e.phase)).toEqual(['open', 'close']);
    expect(e26[0].detail).toContain('캐피털 노트 시티');
    const e27 = g('2027-11-01T00:00:00Z', '2027-12-31T00:00:00Z');
    expect(e27[0].detail).toContain('맨체스터');
  });
});
