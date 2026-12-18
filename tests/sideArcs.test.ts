import { describe, expect, it } from 'vitest';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { barOf, DAY } from '../src/engine/calendar';
import { arcSchedule, sideDuration } from '../src/engine/sideArcs';

describe('클론 전쟁·와칸다 계승 아크', () => {
  it('매크로 탭 일정대로 엔진이 실제로 다음 단계에 들어가고 기사가 나온다', () => {
    const start = Date.parse('2026-12-14T21:00:00Z');
    const ctx = buildCtx();
    const state = createInitialState(11, start, ctx);
    const sched = {
      clone: arcSchedule(state.sideArcs!.clone, sideDuration(11, 'clone')),
      wakanda: arcSchedule(state.sideArcs!.wakanda, sideDuration(11, 'wakanda')),
    };
    expect(sched.clone[0].stage).toBe('발화');
    expect(sched.wakanda[0].stage).toBe('발화');
    const first = Math.min(sched.clone[0].at, sched.wakanda[0].at);
    const key = sched.clone[0].at === first ? 'clone' : 'wakanda';
    const target = sched[key][1].at + DAY; // 두 번째 단계(확산)까지
    const heads: string[] = [];
    for (let b = state.bar; b < barOf(target); b++) {
      const r = simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null });
      for (const n of r.news) if (n.category === 'arc' && n.arc !== '판도라 분쟁') heads.push(n.headline);
    }
    const arc = state.sideArcs![key];
    expect(arc.stage).toBe('확산');
    expect(Math.abs(arc.stageStart - sched[key][1].at)).toBeLessThan(10 * 60_000);
    expect(heads.length).toBeGreaterThan(3);
  }, 120_000);
});
