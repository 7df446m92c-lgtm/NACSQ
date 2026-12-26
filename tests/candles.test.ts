import { describe, expect, it } from 'vitest';
import type { ChartBar } from '../src/engine/engine';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import type { TossRange } from '../src/engine/engine';
import { fitCandles, MIN_SLOT } from '../src/ui/toss/candles';

const kst = (s: string) => Date.parse(s + '+09:00');
const hi = (b: ChartBar[]) => Math.max(...b.map((x) => x.high));
const lo = (b: ChartBar[]) => Math.min(...b.map((x) => x.low));

describe('캔들 봉 묶기', () => {
  it('어느 기간·폭에서도 봉 사이에 틈이 남고, 묶어도 고가·저가·시가·종가·거래량이 같다', async () => {
    const t0 = kst('2026-12-07T09:00:00');
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: 777 });
    const now = kst('2026-12-11T02:02:30');
    e.advance(now);
    for (const t of ['INDEX', ...e.snapshot(now).quotes.map((q) => q.ticker)]) {
      for (const range of ['pre', '1d', '1w', '3m', '1y', '5y', 'all'] as TossRange[]) {
        const c = e.tossChart(t, range, now);
        for (const width of [352, 382, 820]) {
          const f = fitCandles(c, c.bars, width);
          const slot = c.window ? (width * f.step) / (c.window[1] - c.window[0]) : width / f.bars.length;
          expect(slot, `${t} ${range} ${width}`).toBeGreaterThanOrEqual(MIN_SLOT);
          expect(hi(f.bars)).toBeCloseTo(hi(c.bars), 6);
          expect(lo(f.bars)).toBeCloseTo(lo(c.bars), 6);
          expect(f.bars[0].open).toBeCloseTo(c.bars[0].open, 6);
          expect(f.bars[f.bars.length - 1].close).toBeCloseTo(c.bars[c.bars.length - 1].close, 6);
          const vol = (b: ChartBar[]) => b.reduce((s, x) => s + x.volume, 0);
          expect(vol(f.bars) / Math.max(1, vol(c.bars))).toBeCloseTo(vol(c.bars) ? 1 : 0, 6);
          f.bars.forEach((b, i) => i && expect(b.time).toBeGreaterThan(f.bars[i - 1].time));
        }
      }
    }
  }, 120_000);
});
