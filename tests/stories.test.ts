import { describe, expect, it } from 'vitest';
import { barOf, DAY } from '../src/engine/calendar';
import { COMPANY_SPECIFIC, GENERIC_COMPANY, SECTOR_NEWS } from '../src/engine/data/newsTemplates';
import { COMPANY_DARK } from '../src/engine/dark';
import { COMPANY_OWN } from '../src/engine/own';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { SCRIPTS, scriptFor } from '../src/engine/stories';
import { branchMoves, type Beat } from '../src/engine/stories/dsl';
import { storyKey } from '../src/engine/stories/key';
import { kindOf } from '../src/engine/talk/kinds';
import { KINDS } from '../src/engine/talk';
import type { NewsItem } from '../src/engine/types';

const all = Object.values(SCRIPTS).flat();
const walk = (list: Beat[], f: (b: Beat, list: Beat[]) => void): void => list.forEach((b) => (f(b, list), walk(b.next, f)));

describe('뉴스 줄거리 대본', () => {
  it('기업·업종 기사 틀마다 자기 줄거리가 하나씩 있다', () => {
    const company = [...GENERIC_COMPANY, ...Object.values(COMPANY_SPECIFIC).flat(), ...Object.values(COMPANY_OWN).flat(), ...Object.values(COMPANY_DARK).flat()].map((t) => t.h);
    expect(company.filter((h) => !scriptFor('company', h))).toEqual([]);
    expect(SECTOR_NEWS.filter((t) => !scriptFor('sector', t.h))).toEqual([]);
    // 엉뚱한 기사에 붙거나 아무 데도 안 쓰이는 줄거리가 없다
    for (const s of SCRIPTS.company) expect(new Set(company.filter((h) => scriptFor('company', h) === s)).size, s.key).toBe(1);
  });

  it('커뮤니티 사안 이름이 맞고, 후속기사의 기대 충격은 0이다', () => {
    for (const s of all) {
      walk(s.next, (b, list) => {
        if (b.kind) expect(KINDS[b.kind], `${s.key}: ${b.kind}`).toBeDefined();
        const m = branchMoves(list);
        expect(list.reduce((a, x, i) => a + x.w * m[i], 0)).toBeCloseTo(0, 6);
      });
    }
  });
});

describe('뉴스 줄거리 진행', () => {
  const ctx = buildCtx();
  const t0 = Date.parse('2026-12-14T21:00:00Z');
  const state = createInitialState(77, t0, ctx);
  const news: NewsItem[] = [];
  for (let b = state.bar; b < barOf(t0 + 45 * DAY); b++) news.push(...simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null }).news);
  const by = new Map<string, NewsItem[]>();
  for (const n of news) if (n.story) by.set(n.story.id, [...(by.get(n.story.id) ?? []), n]);

  it('첫 기사는 후속기사로 이어지고 순서대로 나온다', () => {
    // 끝까지 볼 시간이 있던 이야기 (첫 기사가 앞쪽 30일 안)
    const old = [...by.values()].filter((v) => v[0].story!.n === 0 && v[0].category === 'company' && v[0].time < t0 + 30 * DAY);
    expect(old.length).toBeGreaterThan(40);
    for (const v of old) {
      expect(v.length, v[0].headline).toBeGreaterThan(1);
      expect(v.map((n) => n.story!.n)).toEqual(v.map((_, i) => i));
      for (let i = 1; i < v.length; i++) expect(v[i].time).toBeGreaterThan(v[i - 1].time);
    }
  });

  it('빈 자리표가 없고, 후속기사도 커뮤니티가 아는 사안이다', () => {
    for (const n of news) expect(`${n.headline} ${n.body}`).not.toMatch(/[{}]|undefined|null/);
    for (const n of news) if (n.story?.n && n.category === 'company') expect(kindOf(n), n.headline).toBeDefined();
  });

  it('청문회 결과는 예고 기사와 묶이고, 그 뒤 결론까지 이어진다', () => {
    const r = news.find((n) => n.eventId?.startsWith('hear-') && n.eventPhase === 'result' && n.time < t0 + 30 * DAY)!;
    const chain = news.filter((n) => storyKey(n) === storyKey(r));
    expect(chain[0].time).toBeLessThanOrEqual(r.time);
    expect(chain[chain.length - 1].time).toBeGreaterThan(r.time);
  });

  it('새로 뽑힌 임원은 다음에도 그 이름으로 나온다', () => {
    // 같은 자리에 마지막으로 뽑힌 사람이 기억된다
    const hired = new Map<string, string>();
    for (const n of news) {
      const m = n.headline.match(/신임 (최고\S+책임자)에 (.+?)(?: 직무대행 정식)? (?:선임|내정)/);
      if (m) hired.set(`${n.tickers[0]}|${m[1]}`, m[2]);
    }
    expect(hired.size).toBeGreaterThan(0);
    for (const [k, name] of hired) expect(state.execs![k], k).toBe(name);
  });
});
