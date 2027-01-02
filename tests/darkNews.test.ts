import { describe, expect, it } from 'vitest';
import { allArticleComments } from '../src/engine/articleComments';
import { barOf, DAY, HOUR } from '../src/engine/calendar';
import { DARK_FROM, COMPANY_DARK, DARK_SCRIPTS, DARK_SECTOR_SCRIPTS, SECTOR_DARK, SOCIETY_NEWS, SOCIETY_SCRIPTS, isDarkKind } from '../src/engine/dark';
import { COZY, DARK_CITY_FEATURES, DARK_COMPANY_FEATURES } from '../src/engine/dark/features';
import { DARK_MACRO } from '../src/engine/dark/sector';
import { ALL_COMPANIES } from '../src/engine/data/companies';
import { KIND_TOPIC } from '../src/engine/data/issueTalk';
import { MACRO_NEWS } from '../src/engine/data/newsTemplates';
import { shortName } from '../src/engine/data/nicknames';
import { CITY_FEATURES, COMPANY_FEATURES } from '../src/engine/data/restNews';
import { Engine } from '../src/engine/engine';
import { buildCtx, createInitialState } from '../src/engine/model';
import { COMPANY_OWN } from '../src/engine/own';
import { placeStands } from '../src/engine/places';
import { MemoryKV } from '../src/engine/persist';
import { initSideArcs } from '../src/engine/sideArcs';
import { simulateBar } from '../src/engine/sim';
import { scriptFor } from '../src/engine/stories';
import type { Beat, Script } from '../src/engine/stories/dsl';
import { KINDS } from '../src/engine/talk';
import type { NewsItem } from '../src/engine/types';

const walk = (list: Beat[], f: (b: Beat) => void): void => list.forEach((b) => (f(b), walk(b.next, f)));
const MARKET_TALK = /(?<![발수])주가|증시|수혜|강세|약세|호재|악재|매수세|매도세|투자 심리|투자자들|목표가|반등|급등세|급락세/;
const lines = (h: string, b: string, k: string | undefined, script: Script) => {
  const out: [string, string, string | undefined][] = [[h, b, k]];
  walk(script.next, (x) => out.push([x.h, x.b, x.kind]));
  return out;
};
const check = (h: string, b: string, slots = ['n', 'k', 'p', 'd', 'd0']) => {
  expect(`${h} ${b}`, h).not.toMatch(MARKET_TALK);
  for (const [, v] of `${h} ${b}`.matchAll(/\{([^}]*)\}/g)) expect(slots, h).toContain(v);
  expect(`${h} ${b}`, h).not.toMatch(/\{n\}0*%/);
};

describe('어두운 세계 기사 대본', () => {
  it('회사마다 좋은 일과 나쁜 일이 있고, 제목에 회사 이름이 있고, 줄거리가 이어진다', () => {
    const heads = new Set(Object.values(COMPANY_OWN).flat().map((t) => t.h));
    for (const c of ALL_COMPANIES) for (const s of [1, -1]) expect(COMPANY_DARK[c.ticker]?.some((t) => t.sign === s), `${c.ticker} ${s}`).toBe(true);
    for (const [t, list] of Object.entries(COMPANY_DARK)) {
      for (const x of list) {
        expect(x.h, t).toContain(shortName(t, ''));
        expect(heads.has(x.h), x.h).toBe(false);
        heads.add(x.h);
        const script = scriptFor('company', x.h)!;
        expect(DARK_SCRIPTS, x.h).toContain(script);
        expect(script.next.length, x.h).toBeGreaterThan(0);
        for (const [h, b, k] of lines(x.h, x.b, x.kind, script)) {
          check(h, b);
          if (k) expect(KINDS[k] && KIND_TOPIC[k], `${h}: ${k}`).toBeTruthy();
        }
      }
    }
  });

  it('나쁜 일마다 회사가 대가를 치르는 결말이 있고, 덮이는 결말은 절반쯤이다', () => {
    const ends = (list: Beat[], p: number, kind: string): number => list.reduce((a, b) => a + (b.w / list.reduce((x, y) => x + y.w, 0)) * p * (b.next.length ? ends(b.next, 1, kind) : +(b.kind === kind)), 0);
    for (const t of Object.values(COMPANY_DARK).flat().filter((x) => x.sign < 0)) {
      const next = scriptFor('company', t.h)!.next;
      expect(ends(next, 1, 'reckon'), t.h).toBeGreaterThan(0.45);
      expect(ends(next, 1, 'hush'), t.h).toBeGreaterThan(0.45);
    }
  });

  it('사회·업종 기사마다 줄거리와 댓글 대본이 있다', () => {
    for (const t of SOCIETY_NEWS) {
      const script = scriptFor('society', t.h)!;
      expect(SOCIETY_SCRIPTS).toContain(script);
      expect(KINDS[t.kind]?.posts.length, t.kind).toBeGreaterThanOrEqual(4);
      expect(isDarkKind(t.kind)).toBe(true);
      for (const [h, b] of lines(t.h, t.b, undefined, script)) check(h, b);
    }
    expect(new Set(SOCIETY_NEWS.map((t) => t.h)).size).toBe(SOCIETY_NEWS.length);
    for (const t of SECTOR_DARK) {
      const script = scriptFor('sector', t.h)!;
      expect(DARK_SECTOR_SCRIPTS).toContain(script);
      for (const [h, b] of lines(t.h, t.b, undefined, script)) check(h, b);
    }
    // 업종마다 좋은 기사와 나쁜 기사의 기대 충격이 비슷하다
    for (const s of new Set(SECTOR_DARK.map((t) => t.sector))) expect(Math.abs(SECTOR_DARK.filter((t) => t.sector === s).reduce((a, t) => a + (t.sign * (t.mag[0] + t.mag[1])) / 2, 0)), s).toBeLessThan(0.5);
    for (const [h, b] of Object.entries(DARK_MACRO)) {
      expect(MACRO_NEWS.some((t) => t.h === h), h).toBe(true);
      check('', b, []);
    }
  });

  it('읽을거리는 네 문단이 넘고, 빼는 기사는 정말 있는 기사다', () => {
    for (const f of [...DARK_COMPANY_FEATURES, ...DARK_CITY_FEATURES]) {
      expect(f.b.split('\n').length, f.id).toBeGreaterThanOrEqual(4);
      expect(f.b.length, f.id).toBeGreaterThan(280);
      check(f.h, f.b, ['name', 'site', 'city', 'item']);
      expect(f.h + f.b, f.id).not.toMatch(/주말|토요일|일요일/);
    }
    const ids = [...COMPANY_FEATURES, ...CITY_FEATURES].map((f) => f.id);
    for (const id of COZY) expect(ids).toContain(id);
  });

  it('죽음을 놀리는 댓글이 없고, 글마다 댓글이 둘 이상 딸린다', () => {
    const ids = [...new Set(SOCIETY_NEWS.map((t) => t.kind)), 'grim', 'hush', 'reckon', ...[...DARK_COMPANY_FEATURES, ...DARK_CITY_FEATURES].map((f) => f.id)];
    for (const k of ids) {
      for (const p of KINDS[k].posts) expect(p.replies.length, `${k}: ${p.text}`).toBeGreaterThanOrEqual(2);
      for (const p of [...KINDS[k].posts, ...KINDS[k].says]) expect([p.text, ...p.replies.map((r) => r.text)].join(' ')).not.toMatch(/한강|자살|밀텍/);
    }
  });
});

describe('실제로 나오는 기사', () => {
  it('회사 새 소식의 3분의 1쯤이 어두운 기사이고, 사회 기사가 꾸준히 나오며 시세를 움직이지 않는다', () => {
    const ctx = buildCtx();
    const days = 60;
    const state = createInitialState(21, DARK_FROM, ctx);
    const news: NewsItem[] = [];
    const opened = new Map<string, string>();
    for (let b = state.bar; b < barOf(DARK_FROM + days * DAY); b++) {
      const r = simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null });
      news.push(...r.news);
      for (const n of r.news) if (n.story?.n === 0) opened.set(n.id, state.stories?.find((x) => x.id === n.story!.id)?.key ?? '');
    }
    const firsts = news.filter((n) => n.category === 'company' && n.story?.n === 0 && !n.eventId);
    const dark = firsts.filter((n) => DARK_SCRIPTS.some((s) => s.key === opened.get(n.id)));
    expect(dark.length / firsts.length, `${dark.length}/${firsts.length}`).toBeGreaterThan(0.25);
    expect(dark.length / firsts.length, `${dark.length}/${firsts.length}`).toBeLessThan(0.42);
    const social = news.filter((n) => n.category === 'society');
    expect(social.length / days).toBeGreaterThan(1.5);
    expect(social.length / days).toBeLessThan(8);
    expect(social.some((n) => n.story!?.n > 0)).toBe(true);
    for (const n of social) {
      expect(n.impact, n.headline).toEqual({});
      expect(n.tickers).toEqual([]);
      expect(`${n.headline} ${n.body}`).not.toMatch(/[{}]|undefined|null/);
      expect(n.rest ?? n.story?.kind, n.headline).toBeTruthy();
      for (const c of allArticleComments(21, n)) expect(c.text).not.toMatch(/[{}]|undefined/);
    }
    // 첫 기사는 세 주 안에 되풀이되지 않는다
    const last = new Map<string, number>();
    for (const n of social.filter((x) => x.story?.n === 0)) {
      expect(n.time - (last.get(n.headline) ?? 0), n.headline).toBeGreaterThan(20 * DAY);
      last.set(n.headline, n.time);
    }
  }, 120_000);
});

describe('앞으로 나올 기사부터 적용', () => {
  it('예전 기사로 받아 둔 기기는 적용 시각 뒤만 다시 계산한다', async () => {
    const now = DARK_FROM + 2 * DAY + 12 * HOUR;
    const kv = new MemoryKV();
    const a = await Engine.open(kv, { now });
    const before = (e: Engine) => JSON.stringify([e.bars5.index.filter((b) => b.t < DARK_FROM), e.news.filter((n) => n.time < DARK_FROM)]);
    const want = before(a);
    const after = JSON.stringify(a.news.filter((n) => n.time >= DARK_FROM));
    a.meta.dark = undefined;
    for (const n of a.news) if (n.time >= DARK_FROM) n.body = '예전 기사';
    await a.save();
    await kv.set('meta', a.meta);
    const b = await Engine.open(kv, { now });
    expect(b.meta.dark).toBe(true);
    expect(before(b)).toBe(want);
    expect(JSON.stringify(b.news.filter((n) => n.time >= DARK_FROM))).toBe(after);
    // 뉴스 화면의 기본값인 주요 뉴스에서도 사회를 고르면 사회 기사가 다 보인다
    const all = b.newsPage({ level: 'all', category: 'society' }, now).total;
    expect(all).toBeGreaterThan(0);
    expect(b.newsPage({ level: 'major', category: 'society' }, now).total).toBe(all);
  }, 120_000);
});

describe('세계 사건과 맞추기', () => {
  const ctx = buildCtx();
  const at = DARK_FROM + 60 * DAY;
  const world = (arcs: Record<string, { stage: string; stageEnd?: number; branch?: string }>) => {
    const state = createInitialState(21, at, ctx);
    // 세계 사건 일정은 첫 바에서 새로 정하므로, 이미 정해진 것으로 표시해 둔다
    Object.assign(state, { sideArcs: initSideArcs(21, at), arcsV: 2 });
    for (const [k, a] of Object.entries(arcs)) (state.sideArcs as Record<string, unknown>)[k] = { stage: a.stage, stageStart: at - DAY, stageEnd: a.stageEnd ?? at + 900 * DAY, branch: null, history: a.branch ? [{ branch: a.branch, time: at - DAY }] : [], bundleSent: 99, cycle: 0 };
    return state;
  };
  const ward = SOCIETY_NEWS.find((t) => t.h.startsWith('라쿤시티 격리 병동'))!;
  it('라쿤시티 격리 병동은 사태 석 달 전부터, 라쿤시티 기사는 사태 전까지만 나온다', () => {
    expect(placeStands(world({}), ward.h, at)).toBe(false);
    expect(placeStands(world({ raccoon: { stage: '전조', stageEnd: at + 200 * DAY } }), ward.h, at)).toBe(false);
    expect(placeStands(world({ raccoon: { stage: '전조', stageEnd: at + 60 * DAY } }), ward.h, at)).toBe(true);
    expect(placeStands(world({ raccoon: { stage: '전조' } }), '라쿤시티 학교', at)).toBe(true);
    for (const stage of ['발화', '확산', '정점']) expect(placeStands(world({ raccoon: { stage } }), '라쿤시티 학교', at)).toBe(false);
    expect(placeStands(world({ raccoon: { stage: '휴면', branch: 'contained' } }), '라쿤시티 학교', at)).toBe(false);
  });
  it('미들 노트 시티는 보이드아웃 뒤, 미드가르는 비워진 결말 뒤에만 사라진다', () => {
    expect(placeStands(world({ voidout: { stage: '발화' } }), '미들 노트 시티', at)).toBe(false);
    expect(placeStands(world({ voidout: { stage: '발화' } }), '사우스 노트 시티', at)).toBe(true);
    expect(placeStands(world({ mako: { stage: '확산' } }), '미드가르', at)).toBe(true);
    expect(placeStands(world({ mako: { stage: '휴면', branch: 'iron' } }), '미드가르', at)).toBe(true);
    expect(placeStands(world({ mako: { stage: '휴면', branch: 'lifestream' } }), '미드가르', at)).toBe(false);
  });
  it('도시들이 사라진 세계에서는 석 달 동안 그 도시 기사가 나오지 않고, 다른 기사는 이어진다', () => {
    const state = world({ raccoon: { stage: '휴면', branch: 'sterilize' }, voidout: { stage: '휴면', branch: 'strand' }, mako: { stage: '휴면', branch: 'lifestream' } });
    const news: NewsItem[] = [];
    for (let b = state.bar; b < barOf(at + 90 * DAY); b++) news.push(...simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null }).news);
    const list = news.filter((n) => !n.arc && !n.eventId && n.category !== 'market');
    for (const n of list) expect(`${n.source} ${n.headline} ${n.body}`, n.headline).not.toMatch(/라쿤|아크레이|미들 노트 시티|미드가르|마황로/);
    expect(news.filter((n) => n.category === 'society').length).toBeGreaterThan(150);
    for (const t of ['UMBR', 'SHRA']) expect(list.some((n) => n.category === 'company' && n.tickers[0] === t), t).toBe(true);
  }, 120_000);
});
