import { describe, expect, it } from 'vitest';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { barOf, DAY } from '../src/engine/calendar';
import { arcSchedule, sideArcsOf, sideDuration } from '../src/engine/sideArcs';
import { buildMacro } from '../src/engine/macro';
import { ALL_INDEX } from '../src/engine/data/companies';
import { KINDS } from '../src/engine/talk';
import { ARC_FROM, SCRIPTS, WORLD_ARCS } from '../src/engine/world';
import type { NewsItem } from '../src/engine/types';

const MARKET_TALK = /(?<![발수])주가|증시|수혜|강세|약세|호재|악재|매수세|매도세|투자 심리|투자자들|목표가|반등|급등세|급락세|주식이/;
const SEED = 20261215;
const START = Date.parse('2026-12-14T21:00:00Z');

describe('세계 사건 대본', () => {
  for (const a of WORLD_ARCS) {
    it(a.name, () => {
      const s = SCRIPTS[a.key];
      const endings = Object.values(s.endings);
      const all = [...Object.values(s.bundles).flatMap((x) => x ?? []), ...s.periodic.flatMap((p) => p.items), ...endings.flatMap((e) => e.articles)];
      expect(all.length).toBeGreaterThan(10);
      expect(endings.length).toBeGreaterThan(1);
      const talks = new Set<string>(['arc-end']);
      if (all.some((x) => !x.talk)) for (const t of a.talk ? [a.talk] : [`arc-${a.key}`, `arc-${a.key}-eve`]) talks.add(t);
      for (const x of all) {
        expect(`${x.h} ${x.b}`).not.toMatch(MARKET_TALK);
        expect(`${x.h} ${x.b}`).not.toMatch(/천연가스|구리 값|금값/);
        for (const t of Object.keys(x.direct)) expect(t in ALL_INDEX, t).toBe(true);
        for (const v of Object.values(x.direct)) expect(Number.isFinite(v)).toBe(true);
        if (x.talk) talks.add(x.talk);
      }
      for (const t of talks) expect(KINDS[t], t).toBeTruthy();
      for (const x of a.impacts) expect(x.t in ALL_INDEX, x.t).toBe(true);
      expect(new Set(all.map((x) => x.h)).size).toBe(all.length);
    });
  }
});

describe('공용 세계의 사건 진행', () => {
  it('클론 전쟁은 일정대로 터져 휴전까지 가고, 와칸다는 쉰다', () => {
    const ctx = buildCtx();
    const state = createInitialState(SEED, START, ctx);
    const plan = arcSchedule(sideArcsOf(state).clone, sideDuration(SEED, 'clone'));
    expect(plan[0]).toEqual({ stage: '발화', at: Date.parse('2027-02-27T06:15:00Z') });
    const news: NewsItem[] = [];
    const end = barOf(plan[1].at + 6 * DAY);
    for (let b = state.bar; b < end; b++) {
      const r = simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null });
      news.unshift(...r.news);
    }
    expect(state.arcsV).toBe(2);
    const arc = state.sideArcs!.clone;
    expect(arc.stage).toBe('확산');
    expect(Math.abs(arc.stageStart - plan[1].at)).toBeLessThan(10 * 60_000);
    expect(state.sideArcs!.wakanda.stage).toBe('휴면');

    const arcs = news.filter((n) => n.category === 'arc' && n.time >= ARC_FROM);
    expect(arcs.filter((n) => n.arc === '클론 전쟁').length).toBeGreaterThan(20);
    expect(arcs.some((n) => n.arc?.includes('와칸다'))).toBe(false);
    for (const n of arcs) expect(`${n.headline}${n.body}`).not.toMatch(/[{}]/);
    // 같은 기사를 되풀이하지 않는다
    const heads = arcs.filter((n) => n.arc === '클론 전쟁').map((n) => n.headline);
    expect(new Set(heads).size).toBe(heads.length);

    const v = buildMacro(state, news, (end - 1) * 300_000);
    const clone = v.arcs.find((a) => a.key === 'clone')!;
    expect(clone.acts.map((x) => x.name)).toEqual(['지오노시스 기습', '케셀 항로 봉쇄', '만달로어 2주 휴전', '회담 결렬과 이중 봉쇄']);
    expect(clone.moves.find((m) => m.k === 'cl')!.pct).toBeGreaterThan(5);
    expect(v.arcs.some((a) => a.key === 'wakanda')).toBe(false);
    expect(v.dormant.find((d) => d.paused)?.name).toContain('와칸다');
  }, 180_000);
});
