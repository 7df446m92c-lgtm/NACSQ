import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_INDEX } from '../src/engine/data/companies';
import { ETFS, ETF_INDEX, isNew } from '../src/engine/data/etfs';
import { Engine, type TossChart } from '../src/engine/engine';
import { ETF_BASE_DAY, ETF_LAUNCH } from '../src/engine/etfPlan';
import { FUT_KEYS } from '../src/engine/futures';
import { listedBy } from '../src/engine/listings';
import { MemoryKV } from '../src/engine/persist';
import { rankQuotes } from '../src/ui/hud/Ranking';

const kst = (s: string) => Date.parse(s + '+09:00');
const t0 = kst('2026-12-31T09:00:00');
const before = kst('2027-01-04T23:29:00'); // 출시 1분 전 (프리마켓)
const day1 = kst('2027-01-05T02:00:00'); // 출시일 정규장
const eve = kst('2027-01-06T01:00:00');
const mid = kst('2027-01-06T02:00:00'); // 이튿날 정규장 중간
const night = kst('2027-01-06T10:30:00'); // 다음 거래일이 시작된 뒤
let live: Engine;
let late: Engine;
let first: ReturnType<Engine['snapshot']>;
let soon: ReturnType<Engine['snapshot']>;
let debut: ReturnType<Engine['snapshot']>;
const charts: Record<string, TossChart[]> = {};
let views: ReturnType<Engine['etfView']>[];

beforeAll(async () => {
  live = await Engine.open(new MemoryKV(), { now: t0, seed: 777 });
  const look = (t: number) => ETFS.map((e) => live.tossChart(e.ticker, '1d', t));
  for (let t = t0; t < eve; t += 1_800_000) {
    live.tick(t);
    live.snapshot(t);
    if (t < before && t + 1_800_000 >= before) {
      live.tick(before);
      soon = live.snapshot(before);
      charts.soon = look(before);
      for (const g of ['1y', 'all'] as const) charts[g] = ETFS.map((e) => live.tossChart(e.ticker, g, before));
      views = ETFS.map((e) => live.etfView(e.ticker, before));
    }
    if (t === day1) {
      debut = live.snapshot(t);
      charts.debut = look(t);
    }
  }
  for (let t = eve; t <= mid; t += 60_000) live.tick(t);
  first = live.snapshot(mid);
  late = await Engine.open(new MemoryKV(), { now: t0, seed: 777 });
  late.tick(mid);
}, 120_000);

describe('ETF', () => {
  it('실시간 순위에는 상장 종목과 거래 중인 ETF가 모두 들어간다', () => {
    const old = ETFS.filter((e) => !isNew(e));
    const names = (s: typeof first) => rankQuotes(s).map((q) => q.ticker);
    expect(names(soon)).toEqual([...soon.quotes, ...old].map((q) => q.ticker));
    expect(names(first)).toEqual([...first.quotes, ...ETFS].map((q) => q.ticker));
    for (const q of [...rankQuotes(soon), ...rankQuotes(first)]) for (const v of [q.price, q.value, q.volume, q.cap, q.heat, q.high, q.low]) expect(v, q.ticker).toBeGreaterThan(0);
    for (const q of first.etfs) expect(q.heat, q.ticker).toBeLessThan(20);
  });

  it('티커가 겹치지 않고 기획 단계의 옛 이름을 쓰지 않는다', () => {
    const taken = new Set([...Object.keys(ALL_INDEX), ...FUT_KEYS, 'INDEX', 'NVX', 'NXY', 'NDX', 'NUX', 'NMX30', 'NM', 'NMXQ']);
    for (const e of ETFS) expect(taken.has(e.ticker), e.ticker).toBe(false);
    expect(new Set(ETFS.map((e) => e.ticker)).size).toBe(ETFS.length);
    expect(new Set(ETFS.map((e) => e.name)).size).toBe(ETFS.length);
    // 티커에 숫자를 넣지 않는다 (작명법은 docs/ETF.md)
    for (const e of ETFS) expect(e.ticker).toMatch(/^[A-Z]{3,4}$/);
    for (const t of ['NACQ', 'NACL', 'NACD', 'VIBE', 'UNOB', 'NVXY']) expect(t in ETF_INDEX, t).toBe(true);
  });

  it('새해에 나오는 상품은 레버리지·인버스·변동성과 테마 15종이고, 나머지 14종은 예전부터 있었다', () => {
    expect(ETFS.filter(isNew).length).toBe(15);
    for (const e of ETFS) expect(isNew(e), e.ticker).toBe(e.lev !== 1 || e.group === 'theme' || e.track.t === 'nvx');
  });

  it('예전부터 있던 상품은 출시 전에도 거래되고 과거 차트와 1년 수익률이 있다', () => {
    soon.etfs.forEach((q, i) => {
      const e = ETFS[i];
      if (isNew(e)) return;
      expect(q.listed && q.value > 0 && q.offer === null && q.yearAgo! > 0, e.ticker).toBe(true);
      expect(charts.soon[i].bars.length, e.ticker).toBeGreaterThan(5);
      expect(charts['1y'][i].bars.length, e.ticker).toBeGreaterThan(200);
      expect(charts.all[i].bars[0].time * 1000, e.ticker).toBeLessThan(Date.UTC(2023, 0, 1));
      const got = views[i]!.returns;
      expect(got.map((r) => r.key), e.ticker).toEqual(expect.arrayContaining(['1w', '1m', '3m', '1y']));
      expect(got.find((r) => r.key === '1y')!.etf, e.ticker).toBeCloseTo(q.price / q.yearAgo! - 1, 2);
    });
  });

  it('새 상품은 출시 전에 기준가만 있고 거래가 없다', () => {
    soon.etfs.forEach((q, i) => {
      const e = ETFS[i];
      if (!isNew(e)) return;
      expect(q, e.ticker).toMatchObject({ listed: false, price: e.price, prev: e.price, chgPct: 0, value: 0, volume: 0, offer: e.price });
      expect(q.aum, e.ticker).toBeCloseTo(e.aumT * 1e11, -6);
      expect(charts.soon[i].bars.length, e.ticker).toBe(0);
    });
  });

  it('새 상품은 출시일 정규장부터 거래하고 등락은 기준가와 견준다', () => {
    debut.etfs.forEach((q, i) => {
      if (!isNew(ETFS[i])) return;
      const t = ETFS[i].ticker;
      const c = charts.debut[i];
      expect(q.listed && q.value > 0, t).toBe(true);
      expect(q.prev, t).toBe(ETFS[i].price);
      expect(c.bars[0].time * 1000, t).toBe(ETF_LAUNCH);
      expect(c.base, t).toBe(ETFS[i].price);
      expect(c.baseDay, t).toBeNull();
      expect(c.bars.at(-1)!.close, t).toBeCloseTo(q.price, 6);
    });
    // 지수 ETF의 첫날 등락은 12월 31일 종가 대비 지수 등락이다
    expect(Math.abs(debut.etfs[ETF_INDEX.NACQ].chgPct - debut.index.chgPct)).toBeLessThan(0.03);
    expect(Math.abs(debut.etfs[ETF_INDEX.NACD].chgPct + 3 * debut.index.chgPct)).toBeLessThan(0.08);
    expect(live.chart('NACL', '1d', mid).bars[0].time * 1000).toBe(Date.UTC(2027, 0, 4));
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
      const fresh = isNew(ETFS[i]);
      expect(q.ticker).toBe(t);
      expect(fresh ? q.offer! > 0 && q.yearAgo === null : q.offer === null && q.yearAgo! > 0, t).toBe(true);
      for (const v of [q.price, q.prev, q.value, q.aum]) expect(v > 0 && Number.isFinite(v), t).toBe(true);
      expect(q.high >= q.price && q.low <= q.price, t).toBe(true);
      for (const r of ['1d', '1w', '3m', '1y', '5y', 'all'] as const) {
        const c = live.tossChart(t, r, mid);
        expect(c.bars.length, `${t} ${r}`).toBeGreaterThan(0);
        if (fresh && r !== '1d' && r !== '1w') expect(c.base, `${t} ${r}`).toBe(ETFS[i].price);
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
      for (const h of v.holdings) expect(listedBy(h.ticker, ETF_BASE_DAY), `${e.ticker} ${h.ticker}`).toBe(true);
      const q = first.etfs[ETF_INDEX[e.ticker]];
      if (isNew(e)) {
        expect(v.returns.map((r) => r.key)).toEqual(['all']);
        expect(v.returns[0].etf).toBeCloseTo(q.price / q.offer! - 1, 3);
      }
      if (e.track.t === 'basket') expect(v).toMatchObject({ rebalanced: isNew(e) ? ETF_BASE_DAY : '2026-12-18', next: '2027-03-19' });
    }
  });

  it('ETF도 투자자 평단가를 준다', () => {
    for (const e of ETFS) {
      const b = live.costs(e.ticker, mid)!;
      expect(b.dots.length, e.ticker).toBe(100);
      expect(b.people, e.ticker).toBeGreaterThan(300);
      expect(b.min > 0 && b.max >= b.min, e.ticker).toBe(true);
    }
  });

  it('거래일이 끝나면 정규장 마지막 가격이 다음 날의 기준가가 된다', () => {
    const close = kst('2027-01-06T06:00:00');
    live.tick(close - 1000);
    const end = live.snapshot(close - 1000).etfs;
    live.tick(night);
    live.snapshot(night).etfs.forEach((q, i) => expect(Math.abs(q.prev / end[i].price - 1), q.ticker).toBeLessThan(0.012));
  });
});
