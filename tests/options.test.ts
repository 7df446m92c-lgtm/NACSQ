import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { barOf, sessionAt } from '../src/engine/calendar';
import { COMPANIES, N, TICKER_INDEX } from '../src/engine/data/companies';
import { opexDayOf } from '../src/engine/futures';
import { maxPain } from '../src/engine/optionBoard';
import { G_SCALE, gammaVolMul, listedExpiries, optionGamma, optionPrice, optionShape, type OptStock } from '../src/engine/options';
import type { MarketState } from '../src/engine/types';

const kst = (s: string) => Date.parse(s + '+09:00');
const START = kst('2026-12-15T06:00:00');
const run = (state: MarketState, to: number, onBar?: (b: number) => void) => {
  const ctx = buildCtx();
  for (let b = state.bar; b < to; b++) {
    simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null });
    onBar?.(b);
  }
};

describe('옵션 가격', () => {
  it('콜·풋 등가를 지키고 감마는 등가격에서 가장 크다', () => {
    const [S, K, T, iv] = [100, 105, 0.1, 0.4];
    const c = optionPrice(true, S, K, T, iv);
    const p = optionPrice(false, S, K, T, iv);
    expect(c.px - p.px).toBeCloseTo(S - K * Math.exp(-0.04 * T), 4);
    expect(c.delta - p.delta).toBeCloseTo(1, 6);
    expect(optionGamma(S, 100, T, iv)).toBeGreaterThan(optionGamma(S, 120, T, iv));
  });
  it('맥스페인은 매수자가 받는 돈이 가장 적은 행사가다', () => {
    expect(maxPain({ k0: 9, step: 10, co: [0, 0, 100], po: [100, 0, 0] })).toBe(90);
    expect(maxPain({ k0: 9, step: 10, co: [100, 0, 0], po: [0, 0, 200] })).toBe(110);
  });
});

describe('옵션 만기', () => {
  it('월물은 캘린더의 옵션 만기일과 같고, 성탄절 주간물은 전 거래일로 당긴다', () => {
    const now = kst('2026-12-22T12:00:00');
    const big = listedExpiries(TICKER_INDEX.STRK, now).map((x) => `${x.d.m}/${x.d.d}`);
    expect(big[0]).toBe('12/24');
    for (const x of listedExpiries(TICKER_INDEX.STRK, now)) if (x.m) expect(x.d).toEqual(opexDayOf(x.d.y, x.d.m));
    expect(listedExpiries(TICKER_INDEX.HELX, now).every((x) => x.m)).toBe(true);
  });
});

describe('옵션 거래와 미결제약정', () => {
  it('정규장에만 거래되고, 미결제약정은 장중에 그대로였다가 다음 거래일에 바뀌며, 끝난 만기는 사라진다', () => {
    const state = createInitialState(5, START, buildCtx());
    const oi = () => state.options!.s.map((o) => o.chains.map((c) => [...c.co, ...c.po].reduce((a, b) => a + b, 0)).join()).join('|');
    const vol = () => state.options!.s.reduce((a, o) => a + o.tape.cv.reduce((x, y) => x + y, 0), 0);
    run(state, barOf(kst('2026-12-15T23:30:00')));
    expect(vol()).toBe(0);
    const before = oi();
    run(state, barOf(kst('2026-12-16T06:00:00')));
    const v = vol();
    expect(v).toBeGreaterThan(0);
    expect(oi()).toBe(before);
    run(state, barOf(kst('2026-12-16T12:00:00')));
    expect(vol()).toBe(v);
    expect(oi()).not.toBe(before);
    run(state, barOf(kst('2026-12-21T12:00:00')));
    for (const o of state.options!.s) {
      expect(o.chains[0].d > '2026-12-18').toBe(true);
      expect(o.hist.length).toBe(4);
      for (const c of o.chains) c.cn.forEach((n, j) => expect(Math.abs(n)).toBeLessThanOrEqual(c.co[j]));
    }
  });
  it('거래는 개장 직후가 가장 많고 마감 직전이 점심보다 많다', () => {
    expect(optionShape(0, 78)).toBeGreaterThan(optionShape(77, 78));
    expect(optionShape(77, 78)).toBeGreaterThan(optionShape(40, 78));
  });
});

describe('옵션이 주가를 움직인다', () => {
  it('딜러가 숏 감마면 변동성이 커지고 롱 감마면 작아진다', () => {
    const o = (g: number) => ({ g: g * G_SCALE }) as OptStock;
    expect(gammaVolMul(o(-2), false)).toBeGreaterThan(1.1);
    expect(gammaVolMul(o(2), false)).toBeLessThan(0.9);
    expect(gammaVolMul(o(-2), true)).toBeLessThan(gammaVolMul(o(-2), false));
  });
  it('콜 매수가 몰리면 주가가 오르고 풋 매수가 몰리면 내린다 (쏠림이 없던 같은 시장과 비교)', () => {
    const base = createInitialState(9, START, buildCtx());
    const t = barOf(kst('2026-12-17T01:00:00'));
    run(base, t);
    const go = (call: boolean | null) => {
      const st = structuredClone(base);
      st.options!.s.forEach((o, i) => {
        const c = o.chains[1];
        const j = c.co.length >> 1;
        // 같은 난수를 쓰도록 비교 대상에도 크기 0에 가까운 쏠림을 둔다
        o.burst = { from: t, until: t + 9, mult: call === null ? 1e-6 : 14, call: call ?? true, d: c.d, k: (c.k0 + j) * c.step, inf: false, q: 0, A: 0, told: true };
        void i;
      });
      run(st, t + 14);
      return st.stocks.map((s) => s.lnP);
    };
    const [flat, up, down] = [go(null), go(true), go(false)];
    const avg = (a: number[]) => a.reduce((x, v, i) => x + v - flat[i], 0) / N;
    expect(avg(up)).toBeGreaterThan(0.004);
    expect(avg(up)).toBeLessThan(0.05);
    expect(avg(down)).toBeLessThan(-0.004);
  });
  it('쏠림 기사는 옵션 용어로 나오고 종목과 연결된다', () => {
    const ctx = buildCtx();
    const state = createInitialState(20261215, START, ctx);
    const items = [];
    for (let b = state.bar; b < barOf(kst('2026-12-24T06:00:00')); b++) items.push(...simulateBar(state, ctx, b, { light: true }).news);
    const opt = items.filter((n) => n.source === 'NACSQ 파생 데스크' && n.tickers.length === 1);
    expect(opt.length).toBeGreaterThan(2);
    for (const n of opt) {
      expect(n.headline + n.body).toMatch(/콜옵션|풋옵션/);
      expect(n.headline + n.body).not.toMatch(/NaN|undefined|Infinity/);
      expect(n.body).toMatch(/전날까지 쌓인 미결제약정/);
    }
  });
});

describe('옵션 탭 정보', () => {
  it('장중에는 지금까지의 거래만 보이고, 저장했다가 다시 열어도 같다', async () => {
    const kv = new MemoryKV();
    const now = kst('2026-12-18T01:02:00');
    const e = await Engine.open(kv, { now });
    const a = e.optionBoard('CYDY', now)!;
    const later = e.optionBoard('CYDY', now + 120_000)!;
    expect(a.live).toBe(true);
    expect(later.cv).toBeGreaterThan(a.cv);
    for (const p of a.prints) expect(p.t).toBeLessThanOrEqual(now);
    expect(a.tape[a.tape.length - 1].t).toBeLessThanOrEqual(now);
    expect(Math.abs(a.expiries.reduce((s, x) => s + x.cv, 0) / a.cv - 1)).toBeLessThan(0.02);
    await e.save();
    const again = await Engine.open(kv, { now });
    expect(again.optionBoard('CYDY', now)).toEqual(a);
  }, 60_000);
  it('장이 닫혀 있으면 지난 정규장 거래를, 세계 시작 직후에도 모든 종목 정보를 보여 준다', async () => {
    const now = kst('2026-12-18T12:00:00');
    const e = await Engine.open(new MemoryKV(), { now });
    expect(sessionAt(now).session).toBe('day');
    for (const c of COMPANIES) {
      const b = e.optionBoard(c.ticker, now)!;
      expect(b.day).toBe('2026-12-17');
      expect(b.live).toBe(false);
      expect(b.cv + b.pv).toBeGreaterThan(0);
      expect(b.tape.length).toBe(39);
      expect(b.ivRank).toBeGreaterThanOrEqual(0);
      expect(b.ivRank).toBeLessThanOrEqual(100);
      expect(JSON.stringify(b)).not.toMatch(/NaN/);
      const flat = [b.iv, b.hv, b.gex, b.z, b.volX, ...b.expiries.flatMap((x) => [x.move, x.iv, x.maxPain])];
      for (const v of flat) expect(Number.isFinite(v), c.ticker).toBe(true);
    }
    const first = await Engine.open(new MemoryKV(), { now: kst('2026-12-15T07:00:00') });
    expect(first.optionBoard('STRK', kst('2026-12-15T07:00:00'))!.expiries.length).toBeGreaterThan(3);
  }, 60_000);
});
