import { describe, expect, it } from 'vitest';
import { barOf, DAY, sessionAt } from '../src/engine/calendar';
import { COMPANIES, TICKER_INDEX } from '../src/engine/data/companies';
import { ETFS, isNew } from '../src/engine/data/etfs';
import { etfPlan, hedgeFlow, isEtfNews } from '../src/engine/etfNews';
import { ETF_ANNOUNCE, ETF_DAY, ETF_LAUNCH, etfDays, etfSize } from '../src/engine/etfPlan';
import { eventsBetween, isKnown } from '../src/engine/events';
import { buildCtx, createInitialState } from '../src/engine/model';
import { newsArticle } from '../src/engine/newsArticle';
import { simulateBar } from '../src/engine/sim';
import { KINDS } from '../src/engine/talk/index';
import { kindOf, topicOf } from '../src/engine/talk/kinds';
import type { NewsItem, Post } from '../src/engine/types';

const kst = (s: string) => Date.parse(s + '+09:00');
/** 새해에 나오는 상품 이름이나, 아직 없던 종류를 가리키는 말 */
const FRESH = new RegExp(`레버리지 ETF|인버스 ETF|테마 ETF|상장지수펀드|\\b(${ETFS.filter(isNew).map((e) => e.ticker).join('|')})\\b`);
/** ETF를 다룬 글 */
const WORD = new RegExp(`ETF|상장지수펀드|\\b(${ETFS.map((e) => e.ticker).join('|')})\\b`);

const world = (() => {
  const ctx = buildCtx();
  const state = createInitialState(20261215, kst('2026-12-15T06:00:00'), ctx);
  const end = barOf(kst('2027-02-01T00:00:00'));
  const news: NewsItem[] = [];
  const posts: Post[] = [];
  let push = 0;
  for (let b = state.bar; b < end; b++) {
    const t = b * 300_000;
    const r = simulateBar(state, ctx, b, { light: true, community: t < kst('2027-01-16T00:00:00'), recentNews: news.filter((n) => n.time > t - DAY), tenYearReturn: () => null });
    news.push(...r.news);
    posts.push(...r.posts);
    for (const A of state.etf?.push?.A ?? []) push = Math.max(push, Math.abs(A));
  }
  return { ctx, state, news, posts, push };
})();

describe('ETF 출시', () => {
  const { news, posts, push } = world;
  const mine = news.filter((n) => isEtfNews(n.story?.kind));

  it('발표 전에는 기사와 커뮤니티 어디에도 새 상품이 나오지 않는다', () => {
    for (const n of news.filter((x) => x.time < ETF_ANNOUNCE)) expect(`${n.headline} ${n.body}`).not.toMatch(FRESH);
    for (const p of posts.filter((x) => x.time < ETF_ANNOUNCE)) expect([p.text, ...p.comments.filter((c) => c.time! < ETF_ANNOUNCE).map((c) => c.text)].join(' ')).not.toMatch(FRESH);
    // 다른 대본에도 상품 이름을 쓰지 않는다 (언제 뽑힐지 모른다)
    for (const [k, v] of Object.entries(KINDS)) if (!isEtfNews(k)) for (const l of [...v.posts, ...v.says]) expect([l.text, ...l.replies.map((x) => x.text)].join(' '), k).not.toMatch(FRESH);
  });

  it('달력에는 발표가 난 뒤에 첫 거래일이 보인다', () => {
    const e = eventsBetween(ETF_LAUNCH, ETF_LAUNCH + 1).find((x) => x.id === 'etf-open')!;
    expect(isKnown(e, ETF_ANNOUNCE - 1)).toBe(false);
    expect(isKnown(e, ETF_ANNOUNCE)).toBe(true);
  });

  it('정해진 기사가 한 번씩, 정해진 때에 나온다', () => {
    const due = etfPlan().filter((x) => x.time < kst('2027-01-30T00:00:00'));
    for (const x of due) {
      const hit = mine.filter((n) => n.eventId === `etf-${x.id}`);
      expect(hit.length, x.id).toBe(1);
      expect(hit[0].time).toBe(x.time);
    }
    for (const id of ['first', 'week', 'month-2027-1']) expect(mine.filter((n) => n.eventId === `etf-${id}`).length, id).toBe(1);
    expect(mine.length).toBe(due.length + 3);
    expect(sessionAt(ETF_LAUNCH)).toMatchObject({ session: 'regular', tradingDay: ETF_DAY, start: ETF_LAUNCH });
  });

  it('기사마다 맞는 대본이 있고 원문에 빈 값이 없다', () => {
    for (const n of mine) {
      expect(KINDS[kindOf(n)!], n.headline).toBeDefined();
      expect(topicOf(n)!.ticker, n.headline).toBeUndefined();
      expect([n.headline, ...newsArticle(n).paragraphs.flat()].join(' ')).not.toMatch(/undefined|NaN|Infinity/);
      expect(n.body).not.toMatch(/undefined|NaN|Infinity/);
    }
  });

  it('출시 이야기가 커뮤니티에 이어지되 게시판을 덮지 않는다', () => {
    const about = (a: number, b: number) => posts.filter((p) => p.time >= a && p.time < b);
    const etf = (ps: Post[]) => ps.filter((p) => WORD.test(p.text) || mine.some((n) => n.id === p.news?.id));
    for (const [a, b] of [[ETF_ANNOUNCE, ETF_ANNOUNCE + DAY], [ETF_LAUNCH, ETF_LAUNCH + DAY]]) {
      const all = about(a, b);
      expect(etf(all).length).toBeGreaterThan(5);
      expect(etf(all).length / all.length).toBeLessThan(0.5);
    }
    // 아직 사지 못하는데 샀다는 글은 없다
    for (const p of about(0, ETF_LAUNCH)) expect(p.text).not.toMatch(/(NACL|NACU|STRL|CYDL|ROBX|MECH).*(샀다|샀는데|들고 있어 봤)/);
  });

  it('배수를 맞추는 매매는 그날 등락과 같은 방향이고 크기에 상한이 있다', () => {
    expect(push).toBeGreaterThan(0);
    expect(push).toBeLessThan(0.02);
    const { ctx, state } = world;
    const s = structuredClone(state);
    for (const dir of [0.03, -0.03]) {
      s.stocks.forEach((x) => (x.display = x.prevClose * (1 + dir)));
      s.index.level = s.index.prevClose * (1 + dir);
      const f = hedgeFlow(s, ctx, '2028-01-05');
      COMPANIES.forEach((c, i) => {
        if (i < s.stocks.length && s.index.calc.factors[i] > 0) expect(Math.sign(f[i]), c.ticker).toBe(Math.sign(dir));
        expect(Math.abs(f[i]), c.ticker).toBeLessThanOrEqual(0.15);
      });
      expect(Math.abs(f[TICKER_INDEX.CYDY])).toBeGreaterThan(Math.abs(f[TICKER_INDEX.BRGS]));
    }
  });

  it('거래일 수와 순자산은 출시일부터 는다', () => {
    expect(['2026-12-31', '2027-01-04', '2027-01-05', '2027-01-08', '2027-01-11', '2027-01-19'].map(etfDays)).toEqual([0, 1, 2, 5, 6, 11]);
    expect(etfSize(0)).toBeCloseTo(0.1, 9);
    expect(etfSize(500)).toBeGreaterThan(0.95);
  });
});
