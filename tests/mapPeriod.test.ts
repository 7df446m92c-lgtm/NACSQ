import { describe, expect, it } from 'vitest';
import { Engine, type MapPeriod, type TossRange } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import { capChange } from '../src/ui/hud/mapPeriod';

const kst = (s: string) => Date.parse(s + '+09:00');

describe('히트맵 기간별 등락률', () => {
  it('종목 차트와 같은 날 종가를 기준으로 쓰고, 1일은 전일 대비와 같다', async () => {
    const t0 = kst('2026-12-15T09:00:00');
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: 777 });
    // 정규장 중, 마감 뒤
    for (const at of ['2026-12-23T02:00:00', '2026-12-26T12:00:00']) {
      const t = kst(at);
      e.advance(t);
      const s = e.snapshot(t);
      const b = e.periodBases(t);
      s.quotes.forEach((q) => expect(b['1d'].base[q.ticker], q.ticker).toBeCloseTo(q.prev, 2));
      for (const [mine, chart] of [['1w', '1w'], ['3m', '3m'], ['1y', '1y']] as [MapPeriod, TossRange][])
        for (const q of s.quotes) {
          const c = e.tossChart(q.ticker, chart, t);
          expect(b[mine].base[q.ticker], `${q.ticker} ${mine}`).toBeCloseTo(c.base!, 2);
          if (c.baseDay) expect(b[mine].day).toBe(c.baseDay);
        }
      expect(b.ytd.day).toBe('2025-12-31');
      for (const p of Object.values(b)) for (const k of ['CL', 'VIB', 'UNO']) expect(p.base[k]).toBeGreaterThan(0);
    }
  }, 120_000);

  it('YTD는 새해 연휴까지 지난해 기준이고, 새해 첫 거래일에 새로 시작한다', async () => {
    const t0 = kst('2026-12-29T09:00:00');
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: 777 });
    const hol = kst('2027-01-02T12:00:00');
    e.advance(hol);
    expect(e.periodBases(hol).ytd.day).toBe('2025-12-31');
    const first = kst('2027-01-05T02:00:00');
    e.advance(first);
    const b = e.periodBases(first);
    expect(b.ytd.day).toBe('2026-12-31');
    expect(b.ytd.days).toBe(1);
    expect(b.ytd.base).toEqual(b['1d'].base);
    // 이 사이에 새로 상장한 종목도 모든 기간에 기준가가 있다
    for (const q of e.snapshot(first).quotes) for (const p of Object.values(b)) expect(p.base[q.ticker], q.ticker).toBeGreaterThan(0);
  }, 120_000);

  it('산업 등락률은 기준일 시가총액이 얼마나 변했는지로 센다', () => {
    const q = (cap: number, chgPct: number) => ({ cap, chgPct }) as never;
    // 100 → 200, 100 → 100
    expect(capChange([q(200, 100), q(100, 0)], (x) => x.chgPct)).toBeCloseTo(50, 6);
  });
});
