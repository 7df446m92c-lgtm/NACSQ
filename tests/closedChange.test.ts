import { describe, expect, it } from 'vitest';
import { Engine, type Snapshot } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';

const kst = (s: string) => Date.parse(s + '+09:00');
const MIN = 60_000;

function run(e: Engine, from: number, to: number) {
  for (let t = from; t < to; t += 5 * MIN) e.tick(t);
  return e.tick(to);
}
const moved = (s: Snapshot) => s.quotes.filter((q) => Math.abs(q.chgPct) > 0.01).length;

describe('장이 쉬는 동안의 등락률', () => {
  // 2026-12-24(목)는 조기 폐장(한국 25일 03:00 마감), 25일(금)은 성탄절 휴장, 이어서 주말
  it('성탄절과 주말 내내 마지막 거래일 등락률이 남고, 다음 거래일에 새로 시작한다', async () => {
    const t0 = kst('2026-12-24T22:00:00');
    const kv = new MemoryKV();
    const e = await Engine.open(kv, { now: t0, seed: 777 });
    const last = run(e, t0, kst('2026-12-25T02:59:59'));
    expect(last.session).toBe('regular');
    expect(moved(last)).toBeGreaterThan(20);

    let t = kst('2026-12-25T03:00:00');
    for (const at of ['2026-12-25T03:10:00', '2026-12-25T21:00:00', '2026-12-26T12:00:00', '2026-12-27T21:00:00', '2026-12-28T09:50:00']) {
      const s = run(e, t, kst(at));
      t = kst(at);
      expect(s.session).toBe('closed');
      s.quotes.forEach((q, i) => {
        expect(q.price).toBeCloseTo(last.quotes[i].price, 3);
        expect(q.chgPct).toBeCloseTo(last.quotes[i].chgPct, 3);
      });
      expect(s.index.chgPct).toBeCloseTo(last.index.chgPct, 3);
      // 종목 화면의 기준가와도 맞는다
      expect(e.tossChart('STRK', '1d', t).base).toBeCloseTo(s.quotes.find((q) => q.ticker === 'STRK')!.prev, 2);
    }

    // 데이마켓이 열리면 마지막 종가와 견준다
    const next = run(e, t, kst('2026-12-28T10:01:00'));
    expect(next.session).toBe('day');
    next.quotes.forEach((q, i) => expect(q.prev).toBeCloseTo(last.quotes[i].price, 3));
  });

  it('원자재와 선물도 주말에 마지막 거래 등락이 남는다', async () => {
    // 목요일 거래일부터 주말까지
    const t0 = kst('2026-12-17T12:00:00');
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: 777 });
    const settled = run(e, t0, kst('2026-12-19T05:59:59'));
    const fri = run(e, kst('2026-12-19T06:00:00'), kst('2026-12-19T06:59:59'));
    const sat = run(e, kst('2026-12-19T07:00:00'), kst('2026-12-20T15:00:00'));
    expect(fri.vib.chgPct).not.toBe(0);
    expect(sat.vib.chgPct).toBeCloseTo(fri.vib.chgPct, 3);
    expect(sat.uno.chgPct).toBeCloseTo(fri.uno.chgPct, 3);
    sat.fut!.list.forEach((f, i) => {
      expect(f.open).toBe(false);
      expect(f.prev).toBeCloseTo(settled.fut!.list[i].prev, 3);
    });
    const c = e.futChart('CL', '1d', sat.now);
    expect(c.bars.length).toBeGreaterThan(100);
    expect(c.prevClose).toBe(sat.fut!.list.find((f) => f.key === 'CL')!.prev);
    // 한국 월요일 08:00 다시 열리면 마지막 정산가 기준
    const mon = run(e, sat.now, kst('2026-12-21T08:01:00'));
    expect(mon.fut!.list.find((f) => f.key === 'CL')!.prev).toBe(e.state.futures!.prev.CL);
    expect(mon.vib.chgPct).toBeCloseTo((mon.vib.price / e.state.vib.prevClose - 1) * 100, 3);
  });

  it('세계를 막 만든 주말에도 0%가 아니다', async () => {
    const now = kst('2026-12-06T12:00:00');
    const e = await Engine.open(new MemoryKV(), { now, seed: 777 });
    expect(moved(e.snapshot(now))).toBeGreaterThan(20);
  });
});
