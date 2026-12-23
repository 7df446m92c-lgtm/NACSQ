import { describe, expect, it } from 'vitest';
import { DAY, barOf, barStart, parseYmd, isTradingDay } from '../src/engine/calendar';
import { ALL_COMPANIES, BASE_N, N, setListedCount, sharesOf } from '../src/engine/data/companies';
import { Engine, WORLD, worldStart } from '../src/engine/engine';
import { eventsBetween } from '../src/engine/events';
import { ipoViews } from '../src/engine/ipo';
import { LISTINGS } from '../src/engine/listings';
import { STAGES, ipoTimes } from '../src/engine/listings/schedule';
import { buildCtx, createInitialState } from '../src/engine/model';
import { newsArticle } from '../src/engine/newsArticle';
import { MemoryKV } from '../src/engine/persist';
import { simulateBar } from '../src/engine/sim';
import type { NewsItem } from '../src/engine/types';

const MARKET_TALK = /(?<![발수])주가|증시|수혜|강세|약세|호재|악재|매수세|매도세|투자 심리|투자자들|목표가|반등|급등세|급락세|주식이|업종이 (동반|강세)/;
const sum = (list: [string, number, ...unknown[]][]) => list.reduce((a, [, w]) => a + w, 0);

describe('상장 자료 (모든 회사)', () => {
  it.each(LISTINGS.map((l) => [l.company.ticker, l] as const))('%s: 빠진 자료가 없고 비중이 맞는다', (ticker, l) => {
    const c = l.company;
    expect(ticker).toMatch(/^[A-Z]{3,5}$/);
    expect(ALL_COMPANIES.filter((x) => x.ticker === ticker).length).toBe(1);
    expect(isTradingDay(parseYmd(l.listDay))).toBe(true);
    expect(c.listed).toBe(l.listDay);
    expect(c.price).toBe((l.range[0] + l.range[1]) / 2);
    expect(l.offered * (1 + l.greenshoe)).toBeLessThan(sharesOf(c) * l.floatAfter);
    for (const list of [l.s1.business, l.s1.proceeds, l.s1.holders, l.earnInfo.segs] as [string, number][][]) expect(sum(list)).toBeCloseTo(1, 6);
    expect(l.s1.business.map(([k, w]) => [k, w])).toEqual(l.earnInfo.segs.map(([k, w]) => [k, w]));
    for (const sign of [1, -1]) expect(l.news.filter((n) => Math.sign(n.sign) === sign).length).toBeGreaterThanOrEqual(3);
    for (const r of l.relations) expect([r.from, r.to]).toContain(ticker);
    for (const t of Object.keys(l.peers)) expect(ALL_COMPANIES.some((x) => x.ticker === t), t).toBe(true);
    expect(l.s1.risks.length).toBeGreaterThanOrEqual(3);
    expect(l.s1.financials.length).toBeGreaterThanOrEqual(2);
  });
  it.each(LISTINGS.map((l) => [l.company.ticker, l] as const))('%s: 일정이 미국 상장 순서와 간격을 지킨다', (_, l) => {
    const t = ipoTimes(l);
    for (let k = 1; k < STAGES.length; k++) expect(t[STAGES[k]], STAGES[k]).toBeGreaterThan(t[STAGES[k - 1]]);
    expect(t.road - t.s1).toBeGreaterThanOrEqual(15 * DAY);
    expect(t.cross - t.quote).toBeGreaterThanOrEqual(10 * 60_000);
    expect(t.quiet - t.cross).toBeGreaterThan(24 * DAY);
    expect(t.unlock - t.cross).toBeGreaterThan(179 * DAY);
  });
});

describe('상장 진행', () => {
  it('첫 거래 전에는 종목에 없고, 상장하면 지수가 끊기지 않고 편입되며, 기사가 단계마다 한 번씩 나온다', () => {
    const l = LISTINGS[0];
    const T = ipoTimes(l);
    const ctx = buildCtx();
    const s = createInitialState(WORLD.seed, worldStart().time, ctx);
    const news: NewsItem[] = [];
    let before = 0;
    const end = barOf(T.close + DAY);
    for (let b = s.bar; b < end; b++) {
      const lvl = s.index.level;
      news.push(...simulateBar(s, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null }).news);
      if (barStart(b) < T.cross) {
        before = s.stocks.length;
        expect(s.stocks.length).toBe(BASE_N);
      }
      if (barStart(b) >= T.quote) expect(Math.abs(s.index.level / lvl - 1)).toBeLessThan(0.03);
    }
    expect(before).toBe(BASE_N);
    expect(s.stocks.length).toBe(BASE_N + 1);
    expect(N).toBe(BASE_N + 1);
    expect(s.index.calc.factors[BASE_N]).toBeGreaterThan(0);

    const mine = news.filter((n) => n.ipo === l.company.ticker);
    const stages = mine.map((n) => n.eventId!.split('-').pop());
    for (const k of STAGES.slice(0, STAGES.indexOf('close') + 1)) if (k !== 'quote') expect(stages.filter((x) => x === k).length, k).toBe(1);
    for (const n of mine) {
      const a = newsArticle(s.seed, n);
      for (const p of [n.body, ...a.paragraphs, ...a.points, a.quote?.text ?? '']) expect(MARKET_TALK.test(p), p).toBe(false);
    }
    const v = ipoViews(s, T.close + 1000)[0];
    expect(v.status).toBe('listed');
    expect(v.offer).toBeGreaterThanOrEqual(l.range[0] * 0.85);
    expect(v.offer).toBeLessThanOrEqual(l.range[1] * 1.15);
    setListedCount(BASE_N);
  }, 120_000);

  it('껐다 켜도, 조건이 바뀌어 다시 계산해도 같은 시장이다', async () => {
    const T = ipoTimes(LISTINGS[0]);
    const kv = new MemoryKV();
    const a = await Engine.open(kv, { now: T.quote + 5 * 60_000 });
    const early = a.snapshot(T.quote + 5 * 60_000);
    expect(early.quotes.length).toBe(BASE_N);
    expect(early.ipos[0].book).toBeTruthy();
    // 첫 가격은 거래가 시작될 때까지 화면에 나오지 않는다
    expect(early.ipos[0].open).toBeFalsy();
    await a.save();
    const now = T.cross + 30 * 60_000;
    const b = await Engine.open(kv, { now });
    const want = b.snapshot(now).quotes.map((q) => q.price);
    expect(want.length).toBe(BASE_N + 1);
    // 저장된 시장이 옛 조건으로 상장을 진행했다면 처음부터 다시 계산한다
    b.state.ipo![LISTINGS[0].company.ticker].rev++;
    await b.save();
    const c = await Engine.open(kv, { now });
    expect(c.snapshot(now).quotes.map((q) => q.price)).toEqual(want);
    setListedCount(BASE_N);
  }, 120_000);

  it('상장한 해에는 첫 실적부터 분기마다 한 번씩만 발표한다', () => {
    for (const l of LISTINGS) {
      const T = ipoTimes(l);
      const ev = eventsBetween(T.draft, T.cross + 300 * DAY).filter((e) => e.kind === 'earnings' && e.tickers[0] === l.company.ticker);
      expect(ev[0].time).toBeGreaterThan(T.cross);
      expect(ev.length).toBeGreaterThanOrEqual(3);
      for (let k = 1; k < ev.length; k++) expect(ev[k].time - ev[k - 1].time).toBeGreaterThan(45 * DAY);
    }
  });
});
