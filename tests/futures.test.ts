import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import { eventsBetween } from '../src/engine/events';
import { frontContract, opexDayOf, opexEffect, opexPlan } from '../src/engine/futures';
import { sessionAt } from '../src/engine/calendar';

const DAY = 86400_000;

describe('선물·옵션 만기 일정', () => {
  it('옵션 만기는 매달 셋째 금요일, 3·6·9·12월은 세 마녀의 날', () => {
    expect(opexDayOf(2026, 12)).toEqual({ y: 2026, m: 12, d: 18 });
    expect(opexDayOf(2027, 3)).toEqual({ y: 2027, m: 3, d: 19 });
    const from = Date.parse('2027-01-01T00:00:00Z');
    const ev = eventsBetween(from, from + 365 * DAY).filter((e) => e.kind === 'opex' && e.importance >= 2);
    expect(ev.length).toBe(12);
    expect(ev.filter((e) => e.importance === 3).length).toBe(4);
  });
  it('NQ 근월물은 만기 8일 전 목요일에 다음 분기물로 넘어간다', () => {
    expect(frontContract(Date.parse('2026-12-09T12:00:00Z')).code).toBe('NQZ26');
    expect(frontContract(Date.parse('2026-12-11T12:00:00Z')).code).toBe('NQH27');
  });
  it('2026-12-18은 역대 최대 숏 감마 세 마녀의 날이고, 만기일 정규장 변동성이 커진다', () => {
    const p = opexPlan(20261215, { y: 2026, m: 12, d: 18 });
    expect(p.quad && p.record && p.gamma === 'short').toBe(true);
    const mid = Date.parse('2026-12-18T17:00:00Z');
    const lastHour = Date.parse('2026-12-18T20:30:00Z');
    const normal = Date.parse('2026-12-09T17:00:00Z');
    expect(opexEffect(20261215, mid, sessionAt(mid)).v).toBeGreaterThan(2);
    expect(opexEffect(20261215, lastHour, sessionAt(lastHour)).v).toBeGreaterThan(opexEffect(20261215, mid, sessionAt(mid)).v);
    expect(opexEffect(20261215, normal, sessionAt(normal)).v).toBe(1);
  });
});

describe('선물 시세', () => {
  it('NQ는 지수 근처, 원자재 선물은 양수, 기준금리 차트와 기간별 차트가 나온다', async () => {
    const now = Date.parse('2026-12-16T18:00:00Z');
    const e = await Engine.open(new MemoryKV(), { now, seed: 7 });
    const snap = e.tick(now);
    const nq = snap.fut!.list.find((x) => x.key === 'NQ')!;
    expect(Math.abs(nq.price / snap.index.level - 1)).toBeLessThan(0.03);
    for (const q of snap.fut!.list) expect(q.price).toBeGreaterThan(0);
    expect(snap.fut!.list.map((x) => x.key)).toEqual(['NQ', 'RATE', 'CL', 'GC', 'NG', 'HG', 'VB', 'UN']);
    for (const r of ['1d', '1w', '3m', '1y', '5y'] as const) expect(e.futChart('CL', r, now).bars.length).toBeGreaterThan(5);
    const rate = e.futChart('RATE', '5y', now).bars;
    expect(rate[rate.length - 1].close).toBe(4.25);
    expect(new Set(rate.map((b) => b.close)).size).toBeGreaterThan(3);
  });
});
