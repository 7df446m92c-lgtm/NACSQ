import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import { COMPANIES } from '../src/engine/data/companies';
import { MIN, HOUR } from '../src/engine/calendar';

const kst = (s: string) => Date.parse(s + '+09:00');
const SEED = 777;

describe('엔진', () => {
  it('첫 실행: 직전 정규장 종가가 V5 기준가다', async () => {
    const e = await Engine.open(new MemoryKV(), { now: kst('2026-12-05T14:00:00'), seed: SEED });
    expect(e.meta.lastHistDay).toBe('2026-12-04');
    // 공식 종가(정규장 16:00 ET)가 기준가. 토요일 시세는 금요일 애프터마켓 마지막 가격이다.
    const snap = e.snapshot(kst('2026-12-05T14:00:00'));
    snap.quotes.forEach((q, i) => expect(q.prev).toBeCloseTo(COMPANIES[i].price, 2));
    snap.quotes.forEach((q, i) => expect(Math.abs(q.price / COMPANIES[i].price - 1)).toBeLessThan(0.15));
    expect(snap.index.prev).toBeCloseTo(4960, 0);
    expect(snap.session).toBe('closed');
  });

  it('켜 두었든 꺼 두었든 같은 시각의 시장은 같다', async () => {
    const t0 = kst('2026-12-07T09:00:00');
    const t1 = kst('2026-12-08T01:17:30');
    // A: 계속 켜 둠 (30초마다 틱)
    const a = await Engine.open(new MemoryKV(), { now: t0, seed: SEED });
    for (let t = t0; t <= t1; t += 30_000) a.tick(t);
    // B: 열었다 닫고 나중에 다시 엶 (저장소에서 복원 후 따라잡기)
    const kv = new MemoryKV();
    const b0 = await Engine.open(kv, { now: t0, seed: SEED });
    await b0.save();
    const b = await Engine.open(kv, { now: t1 });
    const sa = a.snapshot(t1);
    const sb = b.snapshot(t1);
    sa.quotes.forEach((q, i) => expect(sb.quotes[i].price).toBe(q.price));
    expect(sb.index.level).toBeCloseTo(sa.index.level, 6);
    const headA = a.news.slice(0, 20).map((n) => n.headline);
    const headB = b.news.slice(0, 20).map((n) => n.headline);
    expect(headB).toEqual(headA);
    expect(b.away).not.toBeNull();
  }, 120_000);

  it('지정가 주문: 실시간으로 처리하든 따라잡기로 처리하든 같은 체결', async () => {
    const t0 = kst('2026-12-07T23:40:00'); // 정규장
    const t1 = t0 + 3 * HOUR;
    const run = async (live: boolean) => {
      const kv = new MemoryKV();
      const e = await Engine.open(kv, { now: t0, seed: SEED });
      const q = e.snapshot(t0).quotes.find((x) => x.ticker === 'KUAT')!;
      e.place({ ticker: 'KUAT', side: 'buy', type: 'limit', qty: 1000, limit: Math.round(q.price * 0.995 * 100) / 100, tif: 'GTC' }, t0);
      e.place({ ticker: 'STRK', side: 'buy', type: 'market', qty: 100 }, t0);
      if (live) {
        for (let t = t0; t <= t1; t += 1000) e.tick(t);
        return e;
      }
      await e.save();
      return Engine.open(kv, { now: t1 });
    };
    const live = await run(true);
    const later = await run(false);
    const fa = live.account.fills.map((f) => [f.ticker, f.qty, f.price]);
    const fb = later.account.fills.map((f) => [f.ticker, f.qty, f.price]);
    expect(fb).toEqual(fa);
    expect(later.account.cash).toBeCloseTo(live.account.cash, 2);
  }, 120_000);

  it('수수료 0.015%, 매도세 0.18%', async () => {
    const t0 = kst('2026-12-07T23:45:00');
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: SEED });
    const before = e.account.cash;
    const { fills } = e.place({ ticker: 'HELX', side: 'buy', type: 'market', qty: 100 }, t0);
    expect(fills.length).toBeGreaterThan(0);
    const f = fills[0];
    expect(f.fee).toBeCloseTo(Math.round(f.qty * f.price * 0.00015 * 100) / 100, 2);
    expect(e.account.cash).toBeCloseTo(before - f.qty * f.price - f.fee, 2);
    const s = e.place({ ticker: 'HELX', side: 'sell', type: 'market', qty: 100 }, t0 + MIN);
    const sf = s.fills[0];
    expect(sf.tax).toBeCloseTo(Math.round(sf.qty * sf.price * 0.0018 * 100) / 100, 2);
    expect(e.account.positions.HELX).toBeUndefined();
  });

  it('나이트 세션: 시장가 거부, ±10% 밖 지정가 거부, 미체결은 데이 세션 시작 때 자동 취소', async () => {
    const t0 = kst('2026-12-07T12:00:00'); // 나이트 세션
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: SEED });
    const snap = e.tick(t0);
    expect(snap.session).toBe('night');
    const px = snap.quotes.find((q) => q.ticker === 'STRK')!.price;
    expect(e.place({ ticker: 'STRK', side: 'buy', type: 'market', qty: 1 }, t0).order.reason).toMatch(/지정가/);
    expect(e.place({ ticker: 'STRK', side: 'buy', type: 'limit', qty: 1, limit: px * 0.85 }, t0).order.reason).toMatch(/±10%/);
    const o = e.place({ ticker: 'STRK', side: 'buy', type: 'limit', qty: 1, limit: Math.round(px * 0.91 * 100) / 100 }, t0).order;
    expect(o.status).toBe('open');
    expect(o.night).toBe(true);
    const g = e.place({ ticker: 'STRK', side: 'buy', type: 'limit', qty: 1, limit: Math.round(px * 0.91 * 100) / 100, tif: 'GTC' }, t0).order;
    const t1 = kst('2026-12-07T18:10:00'); // 프리마켓
    for (let t = t0 + 1000; t <= t1; t += 60_000) e.tick(t);
    e.tick(t1);
    const after = e.account.orders.find((x) => x.id === o.id)!;
    if (after.status !== 'filled') {
      expect(after.status).toBe('expired');
      expect(after.reason).toMatch(/나이트/);
    }
    const gAfter = e.account.orders.find((x) => x.id === g.id)!;
    expect(['open', 'filled']).toContain(gAfter.status);
  }, 120_000);

  it('나이트 세션 가격은 공식 종가 ±20% 밖으로 나가지 않는다', async () => {
    const t0 = kst('2026-12-07T11:00:00');
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: SEED });
    for (let t = t0; t <= kst('2026-12-07T17:59:00'); t += 5 * 60_000) {
      const s = e.tick(t);
      expect(s.session).toBe('night');
      for (const q of s.quotes) {
        const b = Math.max(0.2, 3 / q.prev);
        expect(q.price).toBeLessThanOrEqual(Math.round(q.prev * (1 + b) * 100) / 100 + 1e-9);
        expect(q.price).toBeGreaterThanOrEqual(Math.round(q.prev * (1 - b) * 100) / 100 - 1e-9);
      }
    }
  }, 120_000);

  it('애프터마켓: 시장가 거부, 지정가 체결, 데이 세션 DAY 주문은 애프터마켓 뒤 만료', async () => {
    const t0 = kst('2026-12-08T06:30:00'); // 애프터마켓
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: SEED });
    const snap = e.tick(t0);
    expect(snap.session).toBe('post');
    const q = snap.quotes.find((x) => x.ticker === 'HELX')!;
    expect(e.place({ ticker: 'HELX', side: 'buy', type: 'market', qty: 1 }, t0).order.status).toBe('rejected');
    const filled = e.place({ ticker: 'HELX', side: 'buy', type: 'limit', qty: 5, limit: Math.round(q.ask * 1.01 * 100) / 100 }, t0);
    expect(filled.fills.length).toBeGreaterThan(0);
    const low = e.place({ ticker: 'HELX', side: 'buy', type: 'limit', qty: 1, limit: Math.round(q.price * 0.97 * 100) / 100 }, t0).order;
    const t1 = kst('2026-12-08T10:05:00'); // 휴장
    for (let t = t0 + 1000; t <= t1; t += 60_000) e.tick(t);
    e.tick(t1);
    const after = e.account.orders.find((x) => x.id === low.id)!;
    expect(['expired', 'filled']).toContain(after.status);
  }, 120_000);

  it('프리마켓 시장가 거부, 공매도 거부', async () => {
    const t0 = kst('2026-12-07T19:00:00'); // 프리마켓
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: SEED });
    expect(e.place({ ticker: 'STRK', side: 'buy', type: 'market', qty: 1 }, t0).order.status).toBe('rejected');
    expect(e.place({ ticker: 'STRK', side: 'sell', type: 'limit', qty: 1, limit: 700 }, t0).order.status).toBe('rejected');
    expect(e.place({ ticker: 'STRK', side: 'buy', type: 'limit', qty: 1, limit: 2000 }, t0).order.reason).toMatch(/밴드/);
  });

  it('뉴스와 NUX Space 글이 끊기지 않는다 (정규장 1시간)', async () => {
    const t0 = kst('2026-12-07T23:30:00');
    const e = await Engine.open(new MemoryKV(), { now: t0, seed: SEED });
    let news = 0;
    let posts = 0;
    for (let t = t0; t <= t0 + HOUR; t += 1000) {
      const s = e.tick(t);
      news += s.news.length;
      posts += s.posts.length;
    }
    expect(news).toBeGreaterThan(2);
    expect(posts).toBeGreaterThan(60);
    const sample = e.posts.slice(0, 5).map((p) => `[${p.tag}] ${p.author}: ${p.text}`);
    console.log(sample.join('\n'));
  }, 120_000);
});
