import { describe, expect, it } from 'vitest';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { barOf, DAY } from '../src/engine/calendar';
import { arcSchedule, driftShare, pickEnding, sideArcsOf, sideDuration } from '../src/engine/sideArcs';
import { pandoraDuration } from '../src/engine/arcs';
import { buildMacro } from '../src/engine/macro';
import { ALL_INDEX } from '../src/engine/data/companies';
import { KINDS } from '../src/engine/talk';
import { Rng } from '../src/engine/rng';
import { ARC_FROM, ARC_OF, SCRIPTS, WORLD_ARCS } from '../src/engine/world';
import { ACTS, CAUSES } from '../src/engine/world/saga';
import { parseScript } from '../src/engine/world/dsl';
import type { NewsItem } from '../src/engine/types';

const MARKET_TALK = /(?<![발수])주가|증시|수혜|강세|약세|호재|악재|매수세|매도세|투자 심리|투자자들|목표가|반등|급등세|급락세|주식이/;
const SEED = 20261215;
const START = Date.parse('2026-12-14T21:00:00Z');

describe('세계 사건 대본', () => {
  for (const a of WORLD_ARCS) {
    it(a.name, () => {
      const s = SCRIPTS[a.key];
      const endings = Object.values(s.endings);
      const own = [...Object.values(s.bundles).flatMap((x) => x ?? []), ...s.periodic.flatMap((p) => p.items), ...endings.flatMap((e) => e.articles)];
      const all = [...own, ...s.echo];
      expect(all.length).toBeGreaterThan(10);
      expect(endings.length).toBeGreaterThan(1);
      const talks = new Set<string>(['arc-end', 'arc-after']);
      if (own.some((x) => !x.talk)) for (const t of a.talk ? [a.talk] : [`arc-${a.key}`, `arc-${a.key}-eve`]) talks.add(t);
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

describe('사건 일정', () => {
  it('위기는 한 번에 하나씩, 사이에 한 달 넘게 쉰다 (클론 전쟁과 호황은 따로)', () => {
    for (const seed of [SEED, 11, 12, 13, 21, 22, 4242, 777]) {
      const state = createInitialState(seed, START, buildCtx());
      const windows = [
        arcSchedule(state.pandora, pandoraDuration(seed)),
        ...WORLD_ARCS.filter((a) => !a.apart && !a.paused).map((a) => arcSchedule(sideArcsOf(state)[a.key], sideDuration(seed, a.key))),
      ]
        .map((s) => [s.find((x) => x.stage === '발화')!.at, s.find((x) => x.stage === '결말')!.at])
        .sort((a, b) => a[0] - b[0]);
      expect(windows.length).toBe(14);
      for (let k = 1; k < windows.length; k++) expect(windows[k][0] - windows[k - 1][1], `시드 ${seed} ${k}`).toBeGreaterThan(29 * DAY);
    }
  });
});

describe('연대기', () => {
  const ends = (key: string) => (key === 'pandora' ? ['A', 'B', 'C'] : Object.keys(SCRIPTS[key].endings));
  it('모든 사건이 막에 하나씩 들고, 첫 사건 말고는 모두 앞 사건에서 온다', () => {
    const keys = ACTS.flatMap((x) => x.arcs);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(keys)).toEqual(new Set(['pandora', ...WORLD_ARCS.filter((a) => !a.paused).map((a) => a.key)]));
    for (const key of keys.slice(1)) {
      const c = CAUSES[key];
      expect(keys.indexOf(c.from), key).toBeLessThan(keys.indexOf(key));
      // 앞 사건이 먼저 끝나는 사이라면 어떤 결말로 끝나도 이유가 있다
      if (Object.keys(c.by).length) expect(new Set(Object.keys(c.by)), key).toEqual(new Set(ends(c.from)));
      for (const x of [c.base, ...Object.values(c.by)]) expect(x).not.toMatch(MARKET_TALK);
    }
  });
  it('조건과 기울기에 적은 사건과 결말이 모두 있고, 결말마다 뒷이야기가 있다', () => {
    const known = (key: string, e: string, where: string) => expect(ends(key), `${where}: ${key}=${e}`).toContain(e);
    for (const a of WORLD_ARCS) {
      const s = SCRIPTS[a.key];
      expect(new Set(Object.keys(a.ends ?? s.endings))).toEqual(new Set(Object.keys(s.endings)));
      for (const x of [...Object.values(s.bundles).flatMap((y) => y ?? []), ...s.periodic.flatMap((p) => p.items), ...s.echo]) for (const e of x.when?.ends ?? []) known(x.when!.key, e, x.h);
      for (const [on, mul] of Object.entries(a.sway ?? {})) {
        known(on.split('=')[0], on.split('=')[1], a.key);
        for (const k of Object.keys(mul)) known(a.key, k, a.key);
      }
      if (!a.paused) for (const e of ends(a.key)) expect(s.echo.some((x) => !x.when || x.when.ends.includes(e)), `${a.key} ${e}`).toBe(true);
    }
  });
  it('앞 사건이 끝난 뒤에 다음 사건이 온다 (시드마다)', () => {
    for (const seed of [SEED, 11, 12, 13, 21, 22, 4242, 777]) {
      const state = createInitialState(seed, START, buildCtx());
      const plan = (key: string) => (key === 'pandora' ? arcSchedule(state.pandora, pandoraDuration(seed)) : arcSchedule(sideArcsOf(state)[key], sideDuration(seed, key)));
      const at = (key: string, st: string) => plan(key).find((x) => x.stage === st)!.at;
      for (const [key, c] of Object.entries(CAUSES)) if (Object.keys(c.by).length) expect(at(key, '발화'), `시드 ${seed} ${c.from} → ${key}`).toBeGreaterThan(at(c.from, '결말'));
      expect(at('housing', '발화')).toBeGreaterThan(at('rebuild', '결말'));
      expect(at('bust', '발화')).toBeGreaterThan(at('immortal', '결말'));
    }
  });
  it('앞 사건의 결말이 다음 결말을 기울인다', () => {
    const def = ARC_OF.corpwar;
    const share = (branch: string) => {
      const state = createInitialState(SEED, START, buildCtx());
      state.sideArcs = { ...sideArcsOf(state) };
      state.sideArcs.housing = { ...state.sideArcs.housing, history: [{ branch, time: START }] };
      let n = 0;
      for (let k = 0; k < 4000; k++) if (pickEnding(def, Rng.of(7, k), state) === 'tower') n++;
      return n / 4000;
    };
    expect(share('liquid')).toBeGreaterThan(share('bailout') + 0.08);
  });
});

describe('여러 달에 걸친 흐름', () => {
  it('정한 날 동안 하루에 한 번씩 나눠 내고 합은 정확히 전체가 된다', () => {
    const s = parseScript('= 흐름 확산 10-130 | mkt+12 CYDY+40\n= 흐름 결말:burst 0-180 | mkt-20');
    expect(s.drifts.map((d) => [d.stage, d.branch])).toEqual([['확산', undefined], ['결말', 'burst']]);
    for (const offset of [0, 123_456]) {
      const shares: number[] = [];
      for (let age = offset; age < 200 * DAY; age += 300_000) {
        const x = driftShare(s.drifts[0], age);
        if (x) shares.push(x);
      }
      expect(shares.length).toBe(120);
      expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 2);
    }
    expect(Math.exp(s.drifts[0].mkt)).toBeCloseTo(1.12);
  });
  it('형식이 틀리면 알려 준다', () => {
    expect(() => parseScript('= 흐름 결말 0-10 | mkt+1')).toThrow();
    expect(() => parseScript('= 흐름 확산 0-10 | cl+1')).toThrow();
  });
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
    // 폭락은 조짐이 보이기 전에는 나오지 않는다
    expect(v.arcs.some((a) => ARC_OF[a.key]?.hush)).toBe(false);
    expect(v.saga.flatMap((x) => x.arcs)).not.toContain('bust');
    // 호황은 시작 날짜만 보이고, 끝과 결말 갈래는 나오지 않는다
    const boom = v.arcs.find((a) => a.key === 'boom')!;
    expect(boom.schedule.map((x) => x.stage)).not.toContain('정점');
    expect(boom.schedule.at(-1)?.stage).toBe('발화');
    expect(boom.endings).toEqual([]);
    expect(v.dormant.find((d) => d.paused)?.name).toContain('와칸다');
  }, 180_000);
});
