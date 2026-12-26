import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import { eventsBetween } from '../src/engine/events';
import { ensureOpexPlan, frontContract, opexDayOf, opexEffect, rateSens, type OpexPlan } from '../src/engine/futures';
import { COMPANIES } from '../src/engine/data/companies';
import { sessionAt } from '../src/engine/calendar';

const DAY = 86400_000;

describe('선물·옵션 만기 일정', () => {
  it('옵션 만기는 매달 셋째 금요일, 3·6·9·12월은 선물 만기가 따로 잡힌다', () => {
    expect(opexDayOf(2026, 12)).toEqual({ y: 2026, m: 12, d: 18 });
    expect(opexDayOf(2027, 3)).toEqual({ y: 2027, m: 3, d: 19 });
    const from = Date.parse('2027-01-01T00:00:00Z');
    const ev = eventsBetween(from, from + 365 * DAY).filter((e) => e.kind === 'opex' && e.importance >= 2);
    expect(ev.length).toBe(12);
    expect(ev.filter((e) => e.importance === 3).length).toBe(4);
    const fut = eventsBetween(from, from + 365 * DAY).filter((e) => e.kind === 'futexp' && e.importance === 3);
    expect(fut.map((e) => new Date(e.time).getUTCMonth() + 1)).toEqual([3, 6, 9, 12]);
  });
  it('NQ 근월물은 만기 8일 전 목요일에 다음 분기물로 넘어간다', () => {
    expect(frontContract(Date.parse('2026-12-09T12:00:00Z')).code).toBe('NQZ26');
    expect(frontContract(Date.parse('2026-12-11T12:00:00Z')).code).toBe('NQH27');
  });
  it('감마 방향은 실제 날짜가 아니라 세계 시장 상태로 정해진다', async () => {
    const now = Date.parse('2026-12-16T18:00:00Z');
    const e = await Engine.open(new MemoryKV(), { now, seed: 7 });
    const st = e.state;
    const f = st.futures!;
    const t = Date.parse('2026-12-17T15:00:00Z');
    const lv = st.index.level;
    const count = (setup: () => void) => {
      let short = 0;
      for (let s = 1; s <= 200; s++) {
        st.seed = s;
        f.opex = undefined;
        setup();
        if (ensureOpexPlan(st, t)!.gamma === 'short') short++;
      }
      return short;
    };
    const calm = count(() => {
      st.regime.kind = 'bull';
      st.marketVol = 0.9;
      f.closes = Array.from({ length: 20 }, (_, k) => lv * (0.95 + 0.0025 * k));
    });
    const stress = count(() => {
      st.regime.kind = 'correction';
      st.marketVol = 1.6;
      f.closes = Array.from({ length: 20 }, (_, k) => lv * (1.1 - 0.005 * k));
    });
    expect(calm).toBeLessThan(40);
    expect(stress).toBeGreaterThan(150);
    expect(ensureOpexPlan(st, t)!.why.length).toBeGreaterThan(5);
  });
  it('숏 감마 동시 만기일은 정규장 변동성이 커지고 마지막 1시간이 가장 크다', () => {
    const p: OpexPlan = { day: '2026-12-18', quad: true, share: 0.09, record: true, gamma: 'short', g: 0.7, strike: 0, why: '' };
    const mid = Date.parse('2026-12-18T17:00:00Z');
    const lastHour = Date.parse('2026-12-18T20:30:00Z');
    const normal = Date.parse('2026-12-09T17:00:00Z');
    expect(opexEffect(p, mid, sessionAt(mid)).v).toBeGreaterThan(2);
    expect(opexEffect(p, lastHour, sessionAt(lastHour)).v).toBeGreaterThan(opexEffect(p, mid, sessionAt(mid)).v);
    expect(opexEffect(p, normal, sessionAt(normal)).v).toBe(1);
    const calm: OpexPlan = { ...p, gamma: 'long' };
    expect(opexEffect(calm, mid, sessionAt(mid)).v).toBeLessThan(opexEffect(p, mid, sessionAt(mid)).v);
  });
});

describe('국채 금리와 주식', () => {
  it('성장주일수록 10년물 상승에 더 크게 빠지고, 금융은 장단기 차이 확대가 이익', () => {
    const idx = COMPANIES.map((_, i) => i);
    const hi = idx.reduce((a, b) => (COMPANIES[b].growth > COMPANIES[a].growth ? b : a));
    const lo = idx.reduce((a, b) => (COMPANIES[b].growth < COMPANIES[a].growth ? b : a));
    expect(rateSens(hi).d10).toBeLessThan(rateSens(lo).d10);
    for (const i of idx) expect(rateSens(i).d10).toBeLessThan(0);
    const fin = idx.find((i) => COMPANIES[i].sector === 'FIN');
    if (fin !== undefined) expect(rateSens(fin).curve).toBeGreaterThan(0);
  });
});

describe('선물 시세', () => {
  it('NQ는 지수 근처, 국채 2년물·10년물과 원유·VB·UN 선물 차트가 기간별로 나온다', async () => {
    const now = Date.parse('2026-12-16T18:00:00Z');
    const e = await Engine.open(new MemoryKV(), { now, seed: 7 });
    const snap = e.tick(now);
    const nq = snap.fut!.list.find((x) => x.key === 'NQ')!;
    expect(Math.abs(nq.price / snap.index.level - 1)).toBeLessThan(0.03);
    for (const q of snap.fut!.list) expect(q.price).toBeGreaterThan(0);
    expect(snap.fut!.list.map((x) => x.key)).toEqual(['NQ', 'US2Y', 'US10Y', 'CL', 'VB', 'UN']);
    const y2 = snap.fut!.list.find((x) => x.key === 'US2Y')!;
    const y10 = snap.fut!.list.find((x) => x.key === 'US10Y')!;
    expect(y2.price).toBeGreaterThan(3);
    expect(y2.price).toBeLessThan(5.5);
    expect(y10.price).toBeGreaterThan(y2.price - 0.5);
    expect(y10.bp).toBeTypeOf('number');
    for (const k of ['CL', 'US10Y', 'US2Y'] as const)
      for (const r of ['1d', '1w', '3m', '1y', '5y'] as const) expect(e.futChart(k, r, now).bars.length).toBeGreaterThan(5);
    const long = e.futChart('US10Y', '5y', now).bars;
    expect(new Set(long.map((b) => b.close.toFixed(2))).size).toBeGreaterThan(20);
  });

  it('기간별 등락 기준은 그 기간 전 거래일의 정산가다', async () => {
    const t0 = Date.parse('2026-12-14T03:00:00Z');
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: 7 });
    const check = (now: number) => {
      for (let t = e.state.bar * 300_000; t < now; t += 300_000) e.tick(t);
      const snap = e.tick(now);
      const days = [...e.history.days, ...e.daily.fut!.map(([d]) => d)];
      for (const q of snap.fut!.list) {
        const d1 = e.futChart(q.key, '1d', now);
        expect(d1.base).toBe(q.prev);
        const i1 = days.indexOf(d1.baseDay!);
        expect(days.length - 1 - i1).toBeLessThanOrEqual(1);
        for (const [r, n] of [['1w', 5], ['3m', 63], ['1y', 250]] as const) {
          const c = e.futChart(q.key, r, now);
          expect(c.baseDay).toBe(days[i1 - (n - 1)]);
          expect(c.base).toBeGreaterThan(0);
        }
        const y5 = e.futChart(q.key, '5y', now);
        expect(Date.parse(y5.baseDay!) / 1000).toBeLessThan(y5.bars[0].time);
        expect((now - Date.parse(y5.baseDay!)) / (365.25 * DAY)).toBeCloseTo(5, 1);
        // 1주 차트는 기준 정산 시각부터 시작해 기준가와 이어진다
        const w = e.futChart(q.key, '1w', now);
        expect(w.bars[0].time * 1000).toBeGreaterThanOrEqual(Date.parse(w.baseDay!) + 18 * 3600_000);
      }
    };
    check(Date.parse('2026-12-16T18:00:00Z')); // 정규장 중
    check(Date.parse('2026-12-16T21:30:00Z')); // 정산 뒤, 다시 열리기 전
    check(Date.parse('2026-12-17T00:30:00Z')); // 다시 열린 뒤
    const e5 = e.futChart('CL', '1w', Date.parse('2026-12-17T00:30:00Z'));
    expect(e5.baseDay).toBe('2026-12-10');
  });
});
