import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import { rowsOf } from '../src/ui/market/rows';

const kst = (s: string) => Date.parse(s + '+09:00');
const MIN = 60_000;

describe('증시 동향 타일 줄', () => {
  it('종목이 몇 개든 세 줄 안에 큰 줄부터 놓고, 칸이 좁아지지 않게 줄마다 한도를 지킨다', () => {
    for (const wide of [false, true]) {
      const max = wide ? [5, 7, 9] : [3, 5, 6];
      for (let n = 0; n <= 120; n++) {
        const r = rowsOf(n, wide);
        expect(r.reduce((a, b) => a + b, 0)).toBe(Math.min(n, max[0] + max[1] + max[2]));
        r.forEach((x, k) => {
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThanOrEqual(max[k]);
        });
      }
    }
  });
});

describe('시장 탭 자료', () => {
  it('투자자별 순매수는 합이 0이고, 10분마다 바뀌며, 언제 켰든 같다', async () => {
    const at = kst('2026-12-22T23:57:00');
    const a = await Engine.open(new MemoryKV(), { now: kst('2026-12-22T09:00:00'), seed: 777 });
    for (let t = kst('2026-12-22T09:00:00'); t < at; t += 5 * MIN) a.tick(t);
    a.tick(at);
    const x = a.investors(at)!;
    expect(x.asOf).toBe(kst('2026-12-22T23:50:00'));
    expect(x.day).toBe('2026-12-22');
    for (const r of x.rows) expect(Math.abs(r.foreign + r.inst + r.retail)).toBeLessThan(1);
    expect(x.rows.filter((r) => r.foreign !== 0).length).toBe(x.rows.length);
    // 한쪽으로만 쏠리지 않는다
    for (const k of ['foreign', 'inst', 'retail'] as const) {
      expect(x.rows.some((r) => r[k] > 0)).toBe(true);
      expect(x.rows.some((r) => r[k] < 0)).toBe(true);
    }
    const b = await Engine.open(new MemoryKV(), { now: at, seed: 777 });
    b.tick(at);
    b.investors(at)!.rows.forEach((r, i) => expect(r.foreign / x.rows[i].foreign).toBeCloseTo(1, 6));
  });

  it('지수와 NVX 차트의 기준가·끝 값이 화면 시세와 맞고, 마감 뒤 NVX는 리포트와 같다', async () => {
    let t = kst('2026-12-21T07:30:00');
    const e = await Engine.open(new MemoryKV(), { now: t, seed: 777 });
    for (const stop of ['2026-12-22T09:30:00', '2026-12-22T21:26:00', '2026-12-23T01:00:00', '2026-12-23T07:00:00']) {
      for (; t < kst(stop); t += 5 * MIN) e.tick(t);
      t = kst(stop);
      const s = e.tick(t);
      for (const key of ['INDEX', 'NVX'] as const) {
        const q = key === 'INDEX' ? { price: s.index.level, prev: s.index.prev } : s.nvx;
        for (const range of ['1d', '1w', '3m', '1y', '5y'] as const) {
          const c = e.indexChart(key, range, t);
          expect(c.bars.length).toBeGreaterThan(20);
          expect(c.bars.at(-1)!.close).toBeCloseTo(q.price, 1);
          expect(c.base).toBeGreaterThan(0);
          if (range === '1d') expect(c.base).toBeCloseTo(q.prev, 2);
        }
      }
    }
    const b = e.brief(null, t).brief!;
    expect(b.day).toBe('2026-12-22');
    expect(e.snapshot(t).nvx.price).toBe(b.nvx.value);
    expect(e.snapshot(t).nvx.prev).toBe(b.nvx.prev);
  });
});
