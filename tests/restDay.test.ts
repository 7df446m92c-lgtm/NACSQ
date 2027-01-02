import { beforeAll, describe, expect, it } from 'vitest';
import { DAY, HOUR, barOf, etWall, holidayName, isTradingDay } from '../src/engine/calendar';
import { ALL_COMPANIES } from '../src/engine/data/companies';
import { COMPANY_PAST } from '../src/engine/data/companyPast';
import { DARK_CITY_FEATURES, DARK_COMPANY_FEATURES } from '../src/engine/dark/features';
import { CITY_FEATURES, COMPANY_FEATURES, HOLIDAY_FEATURES } from '../src/engine/data/restNews';
import { Engine, worldStart } from '../src/engine/engine';
import { buildCtx, createInitialState } from '../src/engine/model';
import { MemoryKV } from '../src/engine/persist';
import { REST_FROM, breakAt, restDayAt } from '../src/engine/restDay';
import { holidayFits } from '../src/engine/restNews';
import { simulateBar } from '../src/engine/sim';
import { allArticleComments } from '../src/engine/articleComments';
import { newsArticle } from '../src/engine/newsArticle';
import { KINDS } from '../src/engine/talk';
import { topicOf } from '../src/engine/talk/kinds';
import type { NewsItem, Post } from '../src/engine/types';

const et = (s: string) => Date.parse(`${s}-05:00`);

describe('쉬는 때 판정', () => {
  it('주말·휴장일만 쉬는 날이고, 평일 저녁과 일요일 밤 데이마켓은 아니다', () => {
    expect(restDayAt(et('2026-12-26T12:00:00'))).toMatchObject({ holiday: null });
    expect(restDayAt(et('2027-01-01T12:00:00'))).toMatchObject({ holiday: '신년' });
    expect(restDayAt(et('2026-12-27T21:00:00'))).toBeNull();
    expect(restDayAt(et('2026-12-29T18:00:00'))).toBeNull();
    // 규칙이 시작되기 전은 예전 그대로
    expect(restDayAt(et('2026-12-19T12:00:00'))).toBeNull();
  });
  it('쉬는 동안 낀 휴장일과 다시 열리는 때를 안다', () => {
    expect(breakAt(et('2026-12-29T18:00:00'))).toBeNull();
    expect(breakAt(et('2026-12-25T12:00:00'))).toMatchObject({ holiday: '성탄절', today: true, weekend: true, days: 3, opens: et('2026-12-27T20:00:00') });
    expect(breakAt(et('2027-01-09T20:00:00'))).toMatchObject({ holiday: null, today: false, days: 2, left: 24 });
    expect(breakAt(et('2027-01-17T21:00:00'))).toMatchObject({ holiday: '시민권의 날', today: true });
  });
});

it('이동을 멈추는 만조의 날에는 이동 행렬 기사가 없다', () => {
  const ids = (h: string) => HOLIDAY_FEATURES.filter((f) => holidayFits(f, h)).map((f) => f.id);
  expect(ids('만조의 날')).not.toContain('f-htravel');
  expect(ids('만조의 날')).toHaveLength(HOLIDAY_FEATURES.length - 1);
  expect(ids('추수감사절')).toHaveLength(HOLIDAY_FEATURES.length);
});

describe('쉬는 날 뉴스와 커뮤니티', () => {
  const news: NewsItem[] = [];
  const posts: Post[] = [];
  const start = worldStart().time;
  const end = start + 36 * DAY;
  beforeAll(() => {
    const ctx = buildCtx();
    const state = createInitialState(20261215, start, ctx);
    for (let b = state.bar; b < barOf(end); b++) {
      const t = b * 300_000;
      const r = simulateBar(state, ctx, b, { light: true, community: t > REST_FROM, recentNews: t > REST_FROM ? news.filter((n) => n.time > t - DAY) : [], tenYearReturn: () => null });
      news.push(...r.news);
      posts.push(...r.posts);
    }
  }, 120_000);
  const resting = () => news.filter((n) => restDayAt(n.time));

  it('하루 기사 수가 평일의 4분의 1에서 2분의 1 사이다', () => {
    const count = (rest: boolean) => {
      let days = 0;
      for (let t = REST_FROM; t < end - DAY; t += DAY) if (!isTradingDay(etWall(t + 12 * HOUR)) === rest) days++;
      return news.filter((n) => n.time >= REST_FROM && n.time < end - DAY && n.category !== 'market' && !isTradingDay(etWall(n.time)) === rest).length / days;
    };
    const ratio = count(true) / count(false);
    expect(ratio).toBeGreaterThan(0.25);
    expect(ratio).toBeLessThan(0.5);
  });
  it('공시·경제 지표는 나오지 않고, 읽을거리는 주가를 움직이지 않는다', () => {
    expect(resting().length).toBeGreaterThan(60);
    for (const n of resting()) {
      expect(n.source, n.headline).not.toBe('NACSQ 공시');
      if (n.category === 'macro' && !n.rest) expect(n.eventPhase, n.headline).toBe('preview');
      if (!n.rest) continue;
      expect(n.impact).toEqual({});
      expect(topicOf(n)?.kind, n.headline).toBe(n.rest);
      expect(`${n.headline}${n.body}`).not.toMatch(/[{}]|undefined|청와|청가|주가|증시/);
      if (holidayName(etWall(n.time)) && n.category !== 'market' && n.category !== 'macro') expect(`${n.headline}${n.body}`, n.headline).not.toMatch(/주말|토요일|일요일/);
    }
  });
  it('한 주 정리, 다음 주 일정, 휴장 안내가 때맞춰 나온다', () => {
    for (const k of ['weekrecap', 'weekahead']) expect(news.filter((n) => n.rest === k).length, k).toBeGreaterThanOrEqual(3);
    expect(news.filter((n) => n.rest === 'holnotice').map((n) => n.headline.split(' NACSQ')[0])).toEqual(['신년', '시민권의 날']);
  });
  it('쉬는 날 글은 쉬는 이야기와 이슈이고, 장중에만 할 수 있는 말이 없다', () => {
    const rest = posts.filter((p) => breakAt(p.time));
    expect(rest.length).toBeGreaterThan(200);
    expect(rest.filter((p) => p.proof)).toEqual([]);
    for (const p of rest) expect(p.text).not.toMatch(/[{}]|undefined|장중|방금 샀/);
    // 게시판이 몇 시간씩 비지 않는다
    for (let i = 1; i < rest.length; i++) if (rest[i].time - rest[i - 1].time < DAY) expect(rest[i].time - rest[i - 1].time).toBeLessThan(2 * HOUR);
    // 한 주말 안에서는 쉬는 이야기가 되풀이되지 않는다
    const plain = (s: string) => s.replace(/[\s.…!?~ㅋㅎㅠ]|\d/g, '');
    for (const from of [REST_FROM, REST_FROM + 14 * DAY]) {
      const texts = rest.filter((p) => p.time >= from && p.time < from + 2 * DAY).map((p) => plain(p.text));
      expect(new Set(texts).size).toBe(texts.length);
    }
  });
  it('읽을거리는 쉬는 날에만 나오고, 본문이 여러 문단이다', () => {
    const list = news.filter((n) => n.rest?.startsWith('f-'));
    expect(list.length).toBeGreaterThan(30);
    for (const n of list) {
      expect(restDayAt(n.time), n.headline).not.toBeNull();
      expect(newsArticle(n).paragraphs.length, n.headline).toBeGreaterThanOrEqual(4);
      expect(n.body.length, n.headline).toBeGreaterThan(280);
    }
    expect(news.filter((n) => /^\[(기획|인터뷰|인물|현장|써 보니)\]/.test(n.headline) && !restDayAt(n.time))).toEqual([]);
    for (const n of news.filter((x) => x.rest === 'weekahead')) expect(newsArticle(n).paragraphs.length, n.headline).toBeGreaterThanOrEqual(3);
  });
  it('읽을거리마다 그 기사만의 대본이 있고, 댓글은 거기서만 나온다', () => {
    const all = [...COMPANY_FEATURES, ...CITY_FEATURES, ...HOLIDAY_FEATURES, ...DARK_COMPANY_FEATURES, ...DARK_CITY_FEATURES];
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
    for (const f of all) expect(KINDS[f.id]?.posts.length, f.id).toBeGreaterThanOrEqual(3);
    expect(Object.keys(KINDS).filter((k) => k.startsWith('f-')).sort()).toEqual(all.map((f) => f.id).sort());
    for (const n of news.filter((x) => x.rest?.startsWith('f-'))) {
      const c = allArticleComments(20261215, n);
      for (const x of c) expect(x.text, n.headline).not.toMatch(/[{}]|undefined/);
    }
  });
  it('회사마다 지난 이야기가 있다', () => {
    for (const c of ALL_COMPANIES) expect(COMPANY_PAST[c.ticker], c.ticker).toBeTruthy();
  });
});

describe('예전 규칙으로 계산해 둔 기기', () => {
  it('규칙이 시작된 뒤를 다시 계산하고 계좌는 남긴다', async () => {
    const now = REST_FROM + 6 * HOUR;
    const kv = new MemoryKV();
    const a = await Engine.open(kv, { now });
    const want = a.news.map((n) => n.headline);
    // 예전 앱이 저장한 것처럼 표시를 지우고 기사를 비운다
    const { rest: _, ...old } = a.meta;
    await kv.set('meta', old);
    for (const m of (await kv.get<string[]>('newsMonths'))!) await kv.set(`news:${m}`, []);
    const account = (await kv.get<{ cash: number }>('account'))!;
    await kv.set('account', { ...account, cash: 12345 });
    const b = await Engine.open(kv, { now });
    expect(b.account.cash).toBe(12345);
    expect(b.meta.rest).toBe(true);
    expect(b.news.map((n) => n.headline)).toEqual(want);
    const c = await Engine.open(kv, { now });
    expect(c.account.cash).toBe(12345);
  }, 120_000);
});
