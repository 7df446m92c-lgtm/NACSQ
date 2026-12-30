import { beforeAll, describe, expect, it } from 'vitest';
import { DAY, HOUR, barOf } from '../src/engine/calendar';
import { ALL_COMPANIES, COMPANIES, TICKER_INDEX } from '../src/engine/data/companies';
import { Engine, worldStart } from '../src/engine/engine';
import { generateHistory } from '../src/engine/history';
import { rankIssues } from '../src/engine/issues';
import { buildCtx, createInitialState } from '../src/engine/model';
import { newsArticle } from '../src/engine/newsArticle';
import { MemoryKV } from '../src/engine/persist';
import { RECORD_FROM, isRecordNews, joinCloses, pastCases, recordFlow } from '../src/engine/records';
import { DEEP_FROM, breakAt, restDayAt } from '../src/engine/restDay';
import { simulateBar } from '../src/engine/sim';
import { topicOf } from '../src/engine/talk/kinds';
import type { DailyBar, NewsItem, Post, RecordRun } from '../src/engine/types';

const START = worldStart().time;
const END = START + 75 * DAY;
const history = generateHistory(20261215, { y: 2026, m: 12, d: 14 });

function sim(light: boolean, end: number, community = false) {
  const ctx = buildCtx();
  const state = createInitialState(20261215, START, ctx);
  const live: DailyBar[][] = ALL_COMPANIES.map(() => []);
  const past = (i: number) => joinCloses(history.days, history.stocks[i], live[i]);
  const news: NewsItem[] = [];
  const posts: Post[] = [];
  for (let b = state.bar; b < barOf(end); b++) {
    const t = b * 300_000;
    const c = community && t > RECORD_FROM;
    const r = simulateBar(state, ctx, b, { light, community: c, recentNews: c ? news.filter((n) => n.time > t - DAY) : [], tenYearReturn: () => null, past });
    r.dailyClose?.stocks.forEach((x, i) => live[i].push(x));
    news.push(...r.news);
    posts.push(...r.posts);
  }
  return { state, live, news, posts, past };
}

describe('신고가', () => {
  let w: ReturnType<typeof sim>;
  let recs: NewsItem[];
  beforeAll(() => {
    w = sim(true, END, true);
    recs = w.news.filter(isRecordNews);
  }, 120_000);

  it('돌파 뒤 일주일·한 달을 뒤돌아보는 분석은 쉬는 날에만 나오고, 돌파 기사는 그날 나온다', () => {
    const list = recs.filter((n) => n.time >= DEEP_FROM && n.story?.kind === 'rechold');
    expect(list.length).toBeGreaterThan(3);
    for (const n of list) {
      expect(restDayAt(n.time), n.headline).not.toBeNull();
      expect(newsArticle(n).paragraphs.length, n.headline).toBeGreaterThanOrEqual(3);
      expect(`${n.headline}${n.body}`).not.toMatch(/[{}]|undefined|NaN/);
    }
    expect(recs.some((n) => n.time >= DEEP_FROM && n.story?.kind === 'recbreak' && !restDayAt(n.time))).toBe(true);
    const recap = w.news.filter((n) => n.rest === 'weekrecap');
    for (const n of recap) expect(newsArticle(n).paragraphs.length, n.body).toBeGreaterThanOrEqual(4);
  });

  it('규칙이 시작되면 요 며칠 사상 최고가를 쓴 애너하임·쿠앗의 분석 기사가 나온다', () => {
    expect(recs.every((n) => n.time >= RECORD_FROM)).toBe(true);
    const first = recs.filter((n) => n.time < RECORD_FROM + 8 * HOUR);
    expect(first.map((n) => n.tickers[0]).sort()).toEqual(['ANHM', 'KUAT']);
    for (const n of first) expect(`${n.headline}${n.body}`).toContain('사상 최고가');
  });

  it('기사에 적힌 새 기록과 종전 기록이 실제 종가와 맞는다', () => {
    const num = (s: string) => Number(s.replace(/,/g, ''));
    const list = recs.filter((n) => /마감해 (사상 최고가|52주 신고가)를 새로 썼다/.test(n.body));
    expect(list.length).toBeGreaterThan(4);
    for (const n of list) {
      const m = n.body.match(/(\d+)월 (\d+)일 ([\d,.]+) NUD로 마감해 (사상 최고가|52주 신고가)를 새로 썼다. 종전 기록은 .*?의 ([\d,.]+) NUD/)!;
      const p = w.past(TICKER_INDEX[n.tickers[0]]);
      const at = p.days.findIndex((d) => d >= '2026-12' && d.endsWith(`-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`));
      expect(p.close[at], n.body).toBeCloseTo(num(m[3]), 2);
      const before = p.close.slice(m[4] === '사상 최고가' ? 0 : Math.max(0, at - 252), at); // records.ts의 YEAR: 오늘 앞의 252거래일
      expect(Math.max(...before), n.body).toBeCloseTo(num(m[5]), 2);
      expect(p.close[at]).toBeGreaterThan(num(m[5]));
    }
  });

  it('빈 자리표가 없고, 문단이 나뉘고, 이슈에 오르고, 사안에 맞는 댓글 대본이 있다', () => {
    expect(new Set(recs.map((n) => n.story!.kind)).size).toBeGreaterThanOrEqual(4);
    for (const n of recs) {
      expect(`${n.headline}${n.body}`).not.toMatch(/[{}]|undefined|NaN|Infinity|null/);
      expect(n.impact).toEqual({});
      expect(topicOf(n)!.kind).toBe(n.story!.kind);
      expect(topicOf(n)!.slots.subj).toBeTruthy();
      if (n.source === 'NACSQ 시장 분석' && n.body.includes('\n')) expect(newsArticle(n).paragraphs.length).toBeGreaterThan(1);
    }
    expect(recs.some((n) => rankIssues(w.news.filter((x) => x.time <= n.time), n.time + 60_000, 10).includes(n))).toBe(true);
    // 하루에 쏟아지지 않는다
    expect(recs.length / 45).toBeLessThan(2.5);
  });

  it('커뮤니티에서도 신고가 얘기를 하고, 52주 신고가 종목에 사상 최고가라고 하지 않는다', () => {
    const talk = w.posts.filter((p) => /최고가|신고가|종전 고점|본전/.test(p.text) && p.ticker);
    expect(talk.length).toBeGreaterThan(20);
    expect(talk.filter((p) => p.time < RECORD_FROM + DAY && ['ANHM', 'KUAT'].includes(p.ticker!)).length).toBeGreaterThan(1);
    for (const p of talk) expect(`${p.text}${p.comments.map((c) => c.text).join('')}`).not.toMatch(/[{}]|undefined/);
    // 최고가 종목에 크게 물린 사람은 없다
    for (const p of w.posts.filter((x) => x.time < RECORD_FROM + DAY && ['ANHM', 'KUAT'].includes(x.ticker!) && x.hold !== undefined)) expect(p.hold!, p.text).toBeGreaterThan(-1);
    for (const p of talk.filter((x) => breakAt(x.time))) expect(p.text).not.toMatch(/장중|방금/);
  });

  it('최고가 바로 아래에서는 잠잠하고, 막 넘어선 종목은 거래와 출렁임이 커진다', () => {
    const { state } = w;
    const i = TICKER_INDEX.ANHM;
    const r = state.records![i];
    const s = state.stocks[i];
    r.glow = 0;
    s.lnP = Math.log(r.top * 0.99);
    const near = recordFlow(state, i);
    expect(near.idio ** 2).toBeCloseTo(0.68, 1);
    expect(near.beta).toBeLessThan(1);
    s.lnP = Math.log(r.top * 0.9);
    expect(recordFlow(state, i)).toEqual({ beta: 1, idio: 1, volume: 1, drift: 0 });
    r.glow = 1;
    s.lnP = Math.log(r.top * 1.01);
    const over = recordFlow(state, i);
    expect(over.idio ** 2).toBeCloseTo(1.46, 1);
    expect(over.volume).toBeGreaterThan(1.3);
    expect(over.drift * 78).toBeCloseTo(0.0014, 4);
  });

  it('과거 사례를 실제 종가로 센다', () => {
    // 1년 넘게 100에 머물다가 110을 찍고 쉰 뒤 120으로 돌파, 한 달 뒤 130
    const close = [...Array(300).fill(100), 110, ...Array(30).fill(105), 120, ...Array(25).fill(130)];
    const p = { days: close.map((_, k) => new Date(Date.UTC(2020, 0, 1 + k)).toISOString().slice(0, 10)), close, vol: [] };
    const x = pastCases(p, 'ath' as RecordRun['kind'], '9999');
    expect(x.n).toBe(2);
    expect(x.up).toBe(1);
    expect(x.avg).toBeCloseTo((105 / 110 - 1 + 130 / 120 - 1) / 2, 4);
  });
});

describe('기기마다 같은 시장', () => {
  it('초 단위로 계산하든 종가만 계산하든 신고가 기사와 가격이 같다', () => {
    // 거래 정지(LULD)는 초 단위 계산에만 있어서, 첫 정지가 나오기 전까지 견준다
    const end = START + 13 * DAY;
    const a = sim(true, end);
    const b = sim(false, end);
    COMPANIES.forEach((_, i) => expect(b.state.stocks[i].lnP).toBeCloseTo(a.state.stocks[i].lnP, 9));
    expect(b.news.filter(isRecordNews).map((n) => n.headline)).toEqual(a.news.filter(isRecordNews).map((n) => n.headline));
    expect(b.news.some(isRecordNews)).toBe(true);
  }, 120_000);

  it('예전 규칙으로 계산해 둔 기기는 계좌를 남기고 다시 계산한다', async () => {
    const now = RECORD_FROM + 6 * HOUR;
    const kv = new MemoryKV();
    const a = await Engine.open(kv, { now });
    const { records: _, ...old } = a.meta;
    await kv.set('meta', old);
    for (const m of (await kv.get<string[]>('newsMonths'))!) await kv.set(`news:${m}`, []);
    await kv.set('account', { ...(await kv.get<object>('account'))!, cash: 12345 });
    const b = await Engine.open(kv, { now });
    expect(b.account.cash).toBe(12345);
    expect(b.news.map((n) => n.headline)).toEqual(a.news.map((n) => n.headline));
    expect(b.news.some(isRecordNews)).toBe(true);
  }, 120_000);
});
