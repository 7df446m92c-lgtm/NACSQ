import { describe, expect, it } from 'vitest';
import { eventsBetween } from '../src/engine/events';
import { intradayShape } from '../src/engine/sim';
import { COMPANIES } from '../src/engine/data/companies';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';

const DAY = 86400_000;

describe('NUX Calendar 일정', () => {
  it('분기마다 모든 기업이 실적을 한 번 발표하고, 금융이 가장 먼저다', () => {
    const from = Date.parse('2027-01-01T00:00:00Z');
    const ev = eventsBetween(from, from + 75 * DAY).filter((e) => e.kind === 'earnings');
    expect(new Set(ev.map((e) => e.tickers[0])).size).toBe(COMPANIES.length);
    expect(ev.length).toBe(COMPANIES.length);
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
