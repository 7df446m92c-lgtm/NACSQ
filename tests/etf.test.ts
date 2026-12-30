import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_INDEX } from '../src/engine/data/companies';
import { ETFS, ETF_INDEX } from '../src/engine/data/etfs';
import { Engine } from '../src/engine/engine';
import { isRebalanceDay } from '../src/engine/etf';
import { FUT_KEYS } from '../src/engine/futures';
import { listedBy } from '../src/engine/listings';
import { MemoryKV } from '../src/engine/persist';

const kst = (s: string) => Date.parse(s + '+09:00');
const t0 = kst('2026-12-07T09:00:00');
const mid = kst('2026-12-09T02:00:00'); // 정규장 중간
const night = kst('2026-12-09T10:30:00'); // 다음 거래일이 시작된 뒤
let live: Engine;
let late: Engine;
let first: ReturnType<Engine['snapshot']>;

beforeAll(async () => {
  live = await Engine.open(new MemoryKV(), { now: t0, seed: 777 });
  for (let t = t0; t <= mid; t += 60_000) {
    live.tick(t);
    if (t % 3_600_000 === 0) live.snapshot(t);
  }
  first = live.snapshot(mid);
  late = await Engine.open(new MemoryKV(), { now: t0, seed: 777 });
  late.tick(mid);
}, 120_000);

describe('ETF', () => {
  it('티커가 겹치지 않고 기획 단계의 옛 이름을 쓰지 않는다', () => {
    const taken = new Set([...Object.keys(ALL_INDEX), ...FUT_KEYS, 'INDEX', 'NVX', 'NXY', 'NDX', 'NUX', 'NMX30', 'NM', 'NMXQ']);
    for (const e of ETFS) expect(taken.has(e.ticker), e.ticker).toBe(false);
    expect(new Set(ETFS.map((e) => e.ticker)).size).toBe(ETFS.length);
    expect(new Set(ETFS.map((e) => e.name)).size).toBe(ETFS.length);
    // 티커에 숫자를 넣지 않는다 (작명법은 docs/ETF.md)
    for (const e of ETFS) expect(e.ticker).toMatch(/^[A-Z]{3,4}$/);
    for (const t of ['NACQ', 'NACL', 'NACD', 'VIBE', 'UNOB', 'NVXY']) expect(t in ETF_INDEX, t).toBe(true);
  });

  it('지수와 레버리지 ETF의 오늘 등락은 지수 등락의 배수다', () => {
    const chg = (t: string) => first.etfs[ETF_INDEX[t]].chgPct;
    const idx = first.index.chgPct;
    for (const [t, lev] of [['NACQ', 1], ['NACU', 2], ['NACL', 3], ['NACS', -1], ['NACD', -3]] as const) expect(Math.abs(chg(t) - lev * idx), t).toBeLessThan(0.08);
    const cydy = first.quotes.find((q) => q.ticker === 'CYDY')!;
    expect(Math.abs(chg('CYDL') - 2 * cydy.chgPct)).toBeLessThan(0.12);
  });

  it('모든 ETF가 시세와 차트를 갖고, 차트 끝이 지금 가격과 같다', () => {
    first.etfs.forEach((q, i) => {
      const t = ETFS[i].ticker;
      expect(q.ticker).toBe(t);
      for (const v of [q.price, q.prev, q.value, q.aum, q.yearAgo]) expect(v > 0 && Number.isFinite(v), t).toBe(true);
      expect(q.high >= q.price && q.low <= q.price, t).toBe(true);
      for (const r of ['1d', '1w', '1y', 'all'] as const) {
        const c = live.tossChart(t, r, mid);
        expect(c.bars.length, `${t} ${r}`).toBeGreaterThan(5);
        expect(c.bars[c.bars.length - 1].close, `${t} ${r}`).toBeCloseTo(q.price, 6);
        for (const b of c.bars) expect(b.low > 0 && b.high >= Math.max(b.open, b.close) && b.low <= Math.min(b.open, b.close), `${t} ${r}`).toBe(true);
      }
      expect(live.tossChart(t, '1d', mid).prevClose).toBeCloseTo(q.prev, 6);
    });
  });

  it('계속 켜 둔 기기와 나중에 켠 기기의 ETF가 같다', () => {
    expect(late.snapshot(mid).etfs).toEqual(first.etfs);
  });

  it('구성 종목은 상장된 회사뿐이고 비중을 더하면 1이다', () => {
    for (const e of ETFS) {
      const v = live.etfView(e.ticker, mid)!;
      const linked = e.track.t === 'fut' || e.track.t === 'bond' || e.track.t === 'nvx';
      expect(v.holdings.length > 0, e.ticker).toBe(!linked);
      if (!linked) expect(v.holdings.reduce((a, h) => a + h.weight, 0)).toBeCloseTo(1, 6);
      for (const h of v.holdings) expect(listedBy(h.ticker, '2026-12-08'), `${e.ticker} ${h.ticker}`).toBe(true);
      const y = v.returns.find((r) => r.key === '1y');
      const q = first.etfs[ETF_INDEX[e.ticker]];
      if (y) expect(y.etf).toBeCloseTo(q.price / q.yearAgo - 1, 2);
      if (v.rebalanced) expect(isRebalanceDay(v.next!) && v.next! > '2026-12-08').toBe(true);
    }
  });

  it('ETF도 투자자 평단가를 준다', () => {
    for (const e of ETFS) {
      const b = live.costs(e.ticker, mid)!;
      expect(b.dots.length, e.ticker).toBe(100);
      expect(b.people, e.ticker).toBeGreaterThan(1000);
      expect(b.min > 0 && b.max >= b.min, e.ticker).toBe(true);
    }
  });

  it('거래일이 끝나면 정규장 마지막 가격이 다음 날의 기준가가 된다', () => {
    const close = kst('2026-12-09T06:00:00');
    live.tick(close - 1000);
    const end = live.snapshot(close - 1000).etfs;
    live.tick(night);
    live.snapshot(night).etfs.forEach((q, i) => expect(Math.abs(q.prev / end[i].price - 1), q.ticker).toBeLessThan(0.012));
  });
});
