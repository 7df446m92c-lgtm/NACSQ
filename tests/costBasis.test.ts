import { describe, expect, it } from 'vitest';
import { columnRange, costBoard, dotColumns } from '../src/engine/costBasis';
import { COMPANIES } from '../src/engine/data/companies';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';

const kst = (s: string) => Date.parse(s + '+09:00');
const bar = (time: number, p: number, volume: number) => ({ time, open: p, high: p, low: p, close: p, volume });

describe('투자자 평단가', () => {
  it('거래된 만큼 새 가격에 산 투자자로 바뀐다', () => {
    // 공모가 100에 산 주주 가운데 1−1/e(63.2%)가 하루 만에 120에 산 주주로 바뀐다
    const b = costBoard('T', [bar(0, 120, 1000), bar(1, 110, 0)], 1000, 100)!;
    expect(b.close).toBe(110);
    expect(b.profit).toBeCloseTo(100 / Math.E, 6);
    expect([b.min, b.max]).toEqual([100, 120]);
    expect(costBoard('T', [], 1000, 100)).toBeNull();
  });

  it('종가 선 왼쪽 점은 모두 수익, 오른쪽 점은 모두 손실이고 100개가 다 그려진다', () => {
    const dots = Array.from({ length: 100 }, (_, i) => 80 + i * 0.4);
    for (const close of [60, 80, 93.3, 100, 119.6, 150]) {
      const { cols, line } = dotColumns(dots, close);
      const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
      expect(sum(cols)).toBe(100);
      expect(sum(cols.slice(0, line))).toBe(dots.filter((d) => d < close).length);
    }
    expect(dotColumns(Array(100).fill(5), 5)).toEqual({ cols: [100], line: 0, step: 0 });
  });

  it('모든 종목에서 값이 맞물리고, 정규장이 끝날 때만 바뀐다', async () => {
    let t = kst('2026-12-22T09:30:00');
    const e = await Engine.open(new MemoryKV(), { now: t, seed: 777 });
    const run = (to: string) => {
      for (; t < kst(to); t += 300_000) e.tick(t);
      t = kst(to);
      return e.tick(t);
    };
    const s = run('2026-12-22T19:00:00');
    const pre = COMPANIES.map((c) => e.costs(c.ticker, t)!);
    pre.forEach((b, i) => {
      expect(b.close).toBeCloseTo(s.quotes[i].prev, 4);
      expect(b.dots).toHaveLength(100);
      expect(b.min).toBeLessThanOrEqual(b.dots[0]);
      expect(b.max).toBeGreaterThanOrEqual(b.dots[99]);
      expect(Math.abs(b.dots.filter((d) => d < b.close).length - b.profit)).toBeLessThanOrEqual(1);
      expect(b.people).toBeGreaterThan(10_000);
    });
    run('2026-12-23T01:00:00');
    expect(e.costs('STRK', t)).toEqual(pre[0]);
    const after = run('2026-12-23T06:30:00');
    expect(e.costs('STRK', t)!.close).toBeCloseTo(after.quotes[0].price, 4);
  });

  it('누른 칸의 평단가 범위 안에 그 칸의 점이 모두 들어 있다', () => {
    const dots = Array.from({ length: 100 }, (_, i) => 40 + i * 0.7 + (i % 7) * 0.05).sort((a, b) => a - b);
    for (const close of [30, 55.5, 80, 130]) {
      const d = dotColumns(dots, close);
      let at = 0;
      d.cols.forEach((n, k) => {
        if (!n) return;
        const [lo, hi] = columnRange({ close, dots }, d, k);
        expect(dots[at]).toBeGreaterThanOrEqual(lo - 1e-6);
        expect(dots[at + n - 1]).toBeLessThanOrEqual(hi + 1e-6);
        at += n;
      });
      expect(at).toBe(100);
    }
  });
});
