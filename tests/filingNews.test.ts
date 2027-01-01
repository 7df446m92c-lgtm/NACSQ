// 13F 공시 기사, 주가 반응, 캘린더 일정, 커뮤니티 이야기
import { beforeAll, describe, expect, it } from 'vitest';
import { DAY, barOf, ymdKey, etWall } from '../src/engine/calendar';
import { ALL_COMPANIES, TICKER_INDEX } from '../src/engine/data/companies';
import { LATER_VENTURES, VENTURES, institutionOf } from '../src/engine/data/institutions';
import { WORLD, worldStart } from '../src/engine/engine';
import { eventsBetween } from '../src/engine/events';
import { FILING_FROM, PENSION, gothamStake, isFilingNews, planFilings } from '../src/engine/filingNews';
import { FIRST_QUARTER, closeFinder, filedAt, filingEventId, institutionView, sharesAt, venturesAt, type CloseAt } from '../src/engine/filings';
import { generateHistory } from '../src/engine/history';
import { rankIssues } from '../src/engine/issues';
import { buildCtx, createInitialState } from '../src/engine/model';
import { cloneWar } from '../src/engine/sideArcs';
import { simulateBar } from '../src/engine/sim';
import { articleComments } from '../src/engine/articleComments';
import { topicOf } from '../src/engine/talk/kinds';
import type { DailyBar, NewsItem, Post } from '../src/engine/types';

const seed = WORLD.seed;
const START = worldStart().time;
const END = Date.parse('2027-02-22T09:00+09:00');
const history = generateHistory(seed, { y: 2026, m: 12, d: 14 });
const war = cloneWar(seed, START);
const past: CloseAt = Object.assign(closeFinder(history.days, history.stocks, []), { war });
/** 주가를 얘기하는 말 (기사 본문에는 쓰지 않는다) */
const MARKET_TALK = /(?<![발수])주가|증시|수혜|강세|약세|호재|악재|매수세|매도세|투자 심리|투자자들|목표가|반등/;

describe('기사 고르기', () => {
  it('하루에 다섯 건을 넘지 않고, 공시가 나온 뒤에만 나온다', () => {
    for (let q = FIRST_QUARTER; q < FIRST_QUARTER + 8; q++) {
      const plan = planFilings(seed, q, past);
      expect(plan.length).toBeGreaterThan(4);
      const days = new Map<string, number>();
      for (const x of plan) {
        expect(x.at).toBeGreaterThan(filedAt(seed, institutionOf(x.inst)!, q));
        expect(`${x.headline}${x.body}`).not.toMatch(/[{}]|undefined|NaN|Infinity|null/);
        expect(x.body).not.toMatch(MARKET_TALK);
        expect(Math.abs(x.A)).toBeLessThanOrEqual(0.12);
        const d = ymdKey(etWall(x.at));
        days.set(d, (days.get(d) ?? 0) + 1);
      }
      expect(Math.max(...days.values())).toBeLessThanOrEqual(5);
    }
  });
  it('사고파는 소식의 충격이 길게 보면 한쪽으로 쌓이지 않는다', () => {
    let sum = 0;
    let n = 0;
    for (let s = 0; s < 40; s++) for (let q = FIRST_QUARTER; q < FIRST_QUARTER + 8; q++) for (const x of planFilings(s, q, past)) (sum += x.A), n++;
    expect(Math.abs(sum / n)).toBeLessThan(0.002);
  });
  it('상장사의 새 투자는 2026년 4분기부터 있고, 기관 화면에도 같은 지분으로 나온다', () => {
    for (const [a, b] of [...VENTURES, ...LATER_VENTURES]) expect(institutionOf(a)!.stakes![b], `${a} ${b}`).toBeUndefined();
    let seen = 0;
    for (let q = FIRST_QUARTER - 4; q < FIRST_QUARTER + 12; q++)
      for (const corp of new Set([...VENTURES, ...LATER_VENTURES].map((v) => v[0])))
        for (const v of venturesAt(seed, corp, q)) {
          seen++;
          expect(q).toBeGreaterThanOrEqual(FIRST_QUARTER);
          const i = ALL_COMPANIES.findIndex((c) => c.ticker === v.ticker);
          expect((sharesAt(seed, institutionOf(corp)!, q, past)[i] * ALL_COMPANIES[i].price) / (ALL_COMPANIES[i].capT * 1e12)).toBeCloseTo(v.own, 4);
        }
    expect(seen).toBeGreaterThan(5);
  });
  it('클론 전쟁이 시작되면 공화국 투자기금과 은행 클랜이 군수주를 늘린다', () => {
    const q = FIRST_QUARTER + 1; // 2027년 3월 31일, 전쟁은 3월 24일 시작
    const calm: CloseAt = Object.assign((k: number) => past(k), { war: () => false });
    for (const key of ['republic', 'clan']) {
      const i = TICKER_INDEX.KUAT;
      expect(sharesAt(seed, institutionOf(key)!, q, past)[i]).toBeGreaterThan(sharesAt(seed, institutionOf(key)!, q, calm)[i] * 1.2);
    }
  });
  it('고담 이벤트가 밝히는 지분은 펀드 규모를 넘지 않는다', () => {
    const held = ALL_COMPANIES.filter((c) => gothamStake(c.ticker));
    expect(held.length).toBe(12);
    expect(held.reduce((s, c) => s + (Number(gothamStake(c.ticker)) / 100) * c.capT, 0)).toBeLessThan(0.65);
  });
});

describe('실제로 돌려 본 첫 공시', () => {
  const news: NewsItem[] = [];
  const posts: Post[] = [];
  let state: ReturnType<typeof createInitialState>;
  let closeAt: CloseAt;
  beforeAll(() => {
    const ctx = buildCtx();
    state = createInitialState(seed, START, ctx);
    const live: DailyBar[][] = ALL_COMPANIES.map(() => []);
    const make = () => Object.assign(closeFinder(history.days, history.stocks, live), { war });
    for (let b = state.bar; b < barOf(END); b++) {
      const t = b * 300_000;
      const c = t > Date.parse('2027-02-10T00:00Z');
      const r = simulateBar(state, ctx, b, { light: true, community: c, recentNews: c ? news.filter((n) => n.time > t - DAY) : [], tenYearReturn: () => null, filings: make });
      r.dailyClose?.stocks.forEach((x, i) => live[i].push(x));
      news.push(...r.news);
      posts.push(...r.posts);
    }
    closeAt = make();
  }, 120_000);

  it('1월 말부터 2월 17일 아침까지 나오고 마지막에 정리 기사가 하나 나온다', () => {
    const list = news.filter((n) => n.inst);
    expect(list.length).toBeGreaterThan(8);
    expect(list[0].time).toBeGreaterThan(FILING_FROM);
    const wraps = list.filter((n) => n.inst === 'all');
    expect(wraps).toHaveLength(1);
    expect(list[list.length - 1]).toBe(wraps[0]);
    expect(wraps[0].eventId).toBe(filingEventId(FIRST_QUARTER));
    expect(rankIssues(news.filter((x) => x.time <= wraps[0].time), wraps[0].time + 60_000, 10)).toContain(wraps[0]);
  });
  it('기사 내용이 기관 화면과 맞고, 사안에 맞는 댓글이 달리고, 다른 회사로 번지지 않는다', () => {
    for (const n of news.filter((x) => x.inst && x.inst !== 'all')) {
      const v = institutionView(seed, n.inst!, n.time, closeAt)!;
      expect(v.row.quarter).toBe(FIRST_QUARTER);
      const t = n.tickers[0];
      const kind = topicOf(n)!.kind;
      expect(isFilingNews(kind) || kind === 'fund', kind).toBe(true);
      const h = v.holdings.find((x) => x.ticker === t);
      if (kind === 'f13put') expect(v.options.some((o) => o.ticker === t)).toBe(true);
      else if (/전량|빠졌다|정리/.test(n.headline)) expect(h).toBeUndefined();
      else expect(['f13buy', 'f13corp', 'fund'].includes(kind) ? ['new', 'add'] : ['cut'], n.headline).toContain(h!.change);
      expect(Object.keys(n.impact).filter((x) => x !== t)).toEqual([]);
    }
    const c = news.filter((n) => n.inst).flatMap((n) => articleComments(seed, n, n.time + DAY));
    expect(c.length).toBeGreaterThan(20);
    for (const x of c) expect(x.text).not.toMatch(/[{}]|undefined/);
  });
  it('공무원연금 지분 확대는 공시 때만 기사가 된다', () => {
    // 어닝콜 기사가 예전 기사 제목을 따옴표로 옮겨 적은 것은 빼고 센다
    const head = new RegExp(`^${PENSION.replace('{name}', '.+')}`);
    for (const n of news.filter((x) => x.time >= FILING_FROM && head.test(x.headline))) expect(n.inst).toBe('civil');
  });
  it('마감 뒤 커뮤니티에서 공시 이야기를 한다', () => {
    const talk = posts.filter((p) => p.time > Date.parse('2027-02-17T08:00+09:00') && /공시|기관|큰손/.test(p.text));
    expect(talk.length).toBeGreaterThan(3);
    for (const p of posts) expect(`${p.text}${p.comments.map((x) => x.text).join('')}`).not.toMatch(/[{}]|undefined/);
  });
  it('캘린더에 마감일이 있다', () => {
    const e = eventsBetween(FILING_FROM, FILING_FROM + 365 * DAY).filter((x) => x.kind === 'filing');
    expect(e.map((x) => ymdKey(etWall(x.time)))).toEqual(['2027-02-16', '2027-05-17', '2027-08-16', '2027-11-15']);
  });
});
