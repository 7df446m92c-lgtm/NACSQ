import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import { sessionAt } from '../src/engine/calendar';

const kst = (s: string) => Date.parse(s + '+09:00');

describe('토스식 차트', () => {
  it('프리마켓과 정규장을 나눠 주고 전일 종가를 준다', async () => {
    const t0 = kst('2026-12-07T09:00:00');
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: 777 });
    // 12/8(화) 정규장 중간까지 돌린다
    const t1 = kst('2026-12-09T02:00:00');
    for (let t = t0; t <= t1; t += 60_000) e.tick(t);

    const pre = e.tossChart('STRK', 'pre', t1);
    expect(pre.day).toBe('2026-12-08');
    expect(pre.bars.length).toBeGreaterThan(100);
    pre.bars.forEach((b) => expect(['day', 'pre']).toContain(sessionAt(b.time * 1000).session));
    expect(pre.splits.map((s) => s.label)).toEqual(['데이마켓', '프리마켓']);
    expect(pre.prevClose).toBeGreaterThan(0);

    const d1 = e.tossChart('STRK', '1d', t1);
    expect(d1.day).toBe('2026-12-08');
    d1.bars.forEach((b) => expect(sessionAt(b.time * 1000).session).toBe('regular'));
    expect(d1.window![1] - d1.window![0]).toBe(390 * 60);
    expect(d1.bars.length).toBeGreaterThan(20);
    expect(d1.prevClose).toBe(pre.prevClose);
    // 마지막 봉은 지금 가격
    const q = e.snapshot(t1).quotes.find((x) => x.ticker === 'STRK')!;
    expect(d1.bars[d1.bars.length - 1].close).toBeCloseTo(q.price, 6);

    const w = e.tossChart('STRK', '1w', t1);
    expect(w.bars.length).toBeGreaterThan(5);
    const y = e.tossChart('STRK', '1y', t1);
    expect(y.bars.length).toBe(250);
    const all = e.tossChart('STRK', 'all', t1);
    expect(all.bars.length).toBeGreaterThan(100);

    // 등락 기준가: 기간 시작 전 거래일의 정규장 종가
    const daily = e.tossChart('STRK', '1y', t1).bars;
    const L = daily.length - 1;
    expect(d1.base).toBe(daily[L - 1].close);
    expect(w.base).toBe(daily[L - 5].close);
    expect(e.tossChart('STRK', '3m', t1).base).toBe(daily[L - 63].close);
    expect(all.base).toBeGreaterThan(0);

    // 다음 날 프리마켓: 가격이 움직여도 1일·1주 기준과 마지막 봉은 지난 정규장에 머문다
    const t2 = kst('2026-12-09T20:00:00');
    for (let t = t1; t <= t2; t += 60_000) e.tick(t);
    const q2 = e.snapshot(t2).quotes.find((x) => x.ticker === 'STRK')!;
    const d2 = e.tossChart('STRK', '1d', t2);
    const y2 = e.tossChart('STRK', '1y', t2).bars;
    expect(d2.day).toBe('2026-12-08');
    expect(d2.base).toBe(d1.base);
    expect(q2.price).not.toBe(q2.prev);
    expect(y2[y2.length - 1].close).toBeCloseTo(q2.prev, 6);
    expect(e.tossChart('STRK', '1w', t2).base).toBe(y2[y2.length - 6].close);
    // 프리마켓 탭은 지난 정규장 종가와 비교한다
    expect(e.tossChart('STRK', 'pre', t2).base).toBeCloseTo(q2.prev, 6);
  }, 120_000);
});
