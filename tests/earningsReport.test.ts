import { describe, expect, it } from 'vitest';
import { buildCtx, createInitialState } from '../src/engine/model';
import { COMPANIES } from '../src/engine/data/companies';
import { EARN_INFO } from '../src/engine/data/earningsData';
import { eventsBetween } from '../src/engine/events';
import { amount, buildReport, consensusFor, recordReport, reportSections, shiftQuarter } from '../src/engine/earningsReport';
import { earningsCallScript } from '../src/engine/earningsScript';
import { newsArticle } from '../src/engine/newsArticle';
import { simulateBar } from '../src/engine/sim';
import { barOf, DAY } from '../src/engine/calendar';
import type { NewsItem } from '../src/engine/types';

const kst = (s: string) => Date.parse(s + '+09:00');
const ctx = buildCtx();
const fresh = () => createInitialState(20261215, kst('2026-12-15T06:00:00'), ctx);
const season = (y: number, m: number) => {
  const from = Date.UTC(y, m - 1, 5);
  return eventsBetween(from, from + 45 * DAY).filter((e) => e.kind === 'earnings');
};

describe('실적 발표 숫자', () => {
  it('회사마다 부문 비중이 1이고, 부문 매출을 더하면 전체 매출이다', () => {
    for (const c of COMPANIES) expect(EARN_INFO[c.ticker].segs.reduce((a, [, s]) => a + s, 0), c.ticker).toBeCloseTo(1, 6);
    const state = fresh();
    const evs = season(2027, 1);
    expect(evs.length).toBe(COMPANIES.length);
    for (const ev of evs) {
      const r = buildReport(state, ev);
      expect(r.segs.reduce((a, s) => a + s.rev, 0)).toBeCloseTo(r.cur.rev, 4);
      expect(r.segs.reduce((a, s) => a + s.yoy, 0)).toBeCloseTo(r.yoy.rev, 4);
      expect(r.segs.every((s) => s.rev > 0 && s.cons > 0)).toBe(true);
      expect(r.guide.eps[0]).toBeLessThan(r.guide.eps[1]);
      expect(r.guide.rev[0]).toBeLessThan(r.guide.rev[1]);
      for (const f of [r.cur, r.yoy, r.cons]) {
        expect(f.gm).toBeGreaterThan(f.op / f.rev);
        expect(f.gm).toBeLessThan(90);
      }
    }
  });

  it('사진과 같은 순서로 쓰고, 다음 해 전년 동기는 올해 발표한 숫자다', () => {
    const state = fresh();
    const ev = season(2027, 1)[0];
    const t = ev.tickers[0];
    const cons = consensusFor(state, t);
    const first = buildReport(state, ev);
    expect(first.cons.rev).toBe(cons.rev);
    recordReport(state, first);
    expect(reportSections(first).map((s) => s.title)).toEqual(['RE27 1분기 가이던스', 'RE26 4분기 실적', '부문별 매출', '주주환원']);
    for (const m of [4, 7, 10]) recordReport(state, buildReport(state, season(2027, m).find((e) => e.tickers[0] === t)!));
    const next = buildReport(state, season(2028, 1).find((e) => e.tickers[0] === t)!);
    expect(next.yoy).toEqual(first.cur);
    // 시장 예상은 직전 가이던스 가까이에서 나온다
    expect(Math.abs(next.cons.rev / state.earnGuide![t].rev - 1)).toBeLessThan(0.1);
  });

  it('금액과 분기 표기', () => {
    expect(amount(636.1)).toBe('636억 1,000만 NUD');
    expect(amount(6143.2)).toBe('6,143억 NUD');
    expect(amount(12345)).toBe('1조 2,345억 NUD');
    expect(amount(9999.7)).toBe('1조 NUD');
    expect(shiftQuarter('RE26 4Q', 1)).toBe('RE27 1Q');
    expect(shiftQuarter('RE27 1Q', -4)).toBe('RE26 1Q');
  });
});

describe('어닝콜 전문', () => {
  it('모든 회사 콜이 발표·질의응답을 갖추고, 빈칸이나 어긋난 글자가 없다', () => {
    const state = fresh();
    for (const ev of [...season(2027, 1), ...season(2027, 4)]) {
      const lines = earningsCallScript(state.seed, ev, buildReport(state, ev));
      expect(lines.length).toBeGreaterThan(24);
      expect(lines.filter((l) => l.kind === 'analyst').length).toBeGreaterThanOrEqual(6);
      const qa = lines.findIndex((l) => l.part === 'qa');
      expect(lines.slice(0, qa).every((l) => l.part === 'talk'), ev.id).toBe(true);
      expect(lines.slice(qa).every((l) => l.part === 'qa'), ev.id).toBe(true);
      const all = lines.map((l) => l.text).join('\n');
      expect(all).not.toMatch(/undefined|NaN|\{\w+\}|습니다습니다/);
      expect(new Set(lines.map((l) => l.text)).size).toBe(lines.length);
    }
  });

  it('1월 실적 시즌: 발표 → 콜 두 번 → 전문 순서로 기사가 나온다', () => {
    const state = createInitialState(20261215, kst('2027-01-12T06:00:00'), ctx);
    const news: NewsItem[] = [];
    const end = barOf(kst('2027-01-16T10:00:00'));
    for (let b = state.bar; b < end; b++) news.push(...simulateBar(state, ctx, b, { light: false, community: false, recentNews: [], tenYearReturn: () => null }).news);
    const res = news.filter((n) => n.eventPhase === 'result' && n.eventId?.startsWith('earn-'));
    expect(res.length).toBeGreaterThan(0);
    for (const n of res) {
      const mine = news.filter((x) => x.eventId === n.eventId && x.time >= n.time).sort((a, b) => a.time - b.time);
      expect(mine.map((x) => x.eventPhase)).toEqual(['result', 'call', 'call', 'transcript']);
      expect(n.headline).toMatch(/ - RE26 4분기 실적발표$/);
      expect(newsArticle(state.seed, n).sections!.length).toBe(4);
      for (const x of mine) expect(x.report).toEqual(n.report);
    }
  }, 120_000);
});
