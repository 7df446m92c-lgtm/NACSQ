import { describe, expect, it } from 'vitest';
import { eventsBetween } from '../src/engine/events';
import { intradayShape } from '../src/engine/sim';
import { ALL_COMPANIES } from '../src/engine/data/companies';
import { listingOf } from '../src/engine/listings';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';

const DAY = 86400_000;

describe('NUX Calendar 일정', () => {
  it('분기마다 모든 기업이 실적을 한 번 발표하고, 금융이 가장 먼저다', () => {
    const from = Date.parse('2027-01-01T00:00:00Z');
    const ev = eventsBetween(from, from + 75 * DAY).filter((e) => e.kind === 'earnings');
    // 이번 시즌이 지난 뒤 상장한 회사는 다음 시즌부터 발표한다
    const late = ALL_COMPANIES.filter((c) => listingOf(c.ticker) && !ev.some((e) => e.tickers[0] === c.ticker));
    for (const c of late) expect(eventsBetween(from + 75 * DAY, from + 150 * DAY).some((e) => e.kind === 'earnings' && e.tickers[0] === c.ticker), c.ticker).toBe(true);
    expect(new Set(ev.map((e) => e.tickers[0])).size).toBe(ALL_COMPANIES.length - late.length);
    expect(ev.length).toBe(ALL_COMPANIES.length - late.length);
    expect(ev[0].tickers[0]).toBe('ARSK');
  });
  it('금리 결정은 1년에 8번', () => {
    const from = Date.parse('2027-01-01T00:00:00Z');
    expect(eventsBetween(from, from + 365 * DAY).filter((e) => e.kind === 'rate').length).toBe(8);
  });
});

describe('거래량 모양', () => {
  it('개장 직후와 마감 때 많고 점심 무렵 적다, 마감 5분이 약 15%', () => {
    const w = Array.from({ length: 78 }, (_, k) => intradayShape(k * 5, 390));
    const sum = w.reduce((a, b) => a + b, 0);
    expect(w[0]).toBeGreaterThan(w[40] * 2.5);
    expect(w[77] / sum).toBeCloseTo(0.15, 2);
  });
});

describe('실적 시즌', () => {
  it('실적 결과 기사가 나오고, NUX Space 글이 중복되지 않는다', async () => {
    const kv = new MemoryKV();
    const t0 = Date.parse('2026-10-19T15:00:00Z');
    const e = await Engine.open(kv, { now: t0, seed: 3 });
    for (let t = t0; t < t0 + 4 * DAY; t += 3600_000) e.tick(t);
    const earn = e.news.filter((n) => n.eventId?.startsWith('earn-') && n.eventPhase === 'result');
    expect(earn.length).toBeGreaterThan(3);
    const recent = e.posts.slice(0, 400).map((p) => p.text);
    expect(new Set(recent).size).toBeGreaterThan(recent.length * 0.98);
  });
});

describe('어닝콜', () => {
  it('발표 → 가이던스 → 질의응답 충격을 더하면 총 실적 충격이고, 콜에서 방향이 뒤집히는 경우가 있다', async () => {
    const { earningsPlan } = await import('../src/engine/earningsCall');
    const from = Date.parse('2027-01-01T00:00:00Z');
    const ev = eventsBetween(from, from + 75 * DAY).filter((e) => e.kind === 'earnings');
    let flips = 0;
    for (const e of ev) {
      for (let seed = 1; seed <= 20; seed++) {
        const p = earningsPlan(seed, e);
        expect(p.A1 + p.A2g + p.A2q).toBeCloseTo(p.A, 10);
        expect(p.callStart).toBeGreaterThan(e.time);
        expect(p.guideAt).toBeGreaterThan(p.callStart);
        expect(p.qaAt).toBeGreaterThan(p.guideAt);
        expect(p.callEnd).toBeGreaterThan(p.qaAt);
        if (Math.sign(p.A1) !== Math.sign(p.A)) flips++;
      }
    }
    const share = flips / (ev.length * 20);
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.3);
  });

  it('엔진이 실적 발표 뒤 어닝콜 기사를 낸다', async () => {
    const kv = new MemoryKV();
    const t0 = Date.parse('2026-10-19T15:00:00Z');
    const e = await Engine.open(kv, { now: t0, seed: 3 });
    for (let t = t0; t < t0 + 4 * DAY; t += 3600_000) e.tick(t);
    const res = e.news.filter((n) => n.eventId?.startsWith('earn-') && n.eventPhase === 'result');
    const calls = e.news.filter((n) => n.eventId?.startsWith('earn-') && n.eventPhase === 'call');
    expect(calls.length).toBeGreaterThanOrEqual(res.length);
    for (const c of calls) {
      const r = res.find((x) => x.eventId === c.eventId);
      if (r) expect(c.time).toBeGreaterThan(r.time);
    }
  });
});
