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
    // 토요일이라 가격은 기준가 그대로
    const snap = e.snapshot(kst('2026-12-05T14:00:00'));
    snap.quotes.forEach((q, i) => expect(q.price).toBeCloseTo(COMPANIES[i].price, 2));
    expect(snap.index.level).toBeCloseTo(4960, 0);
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

  it('데이·프리마켓 시장가 거부, 공매도 거부', async () => {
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
    expect(posts).toBeGreaterThan(2);
    // 글 수보다 글마다 이어지는 댓글이 중요하다
    expect(e.posts.reduce((a, p) => a + p.comments.length, 0) / e.posts.length).toBeGreaterThan(3);
    const sample = e.posts.slice(0, 5).map((p) => `[${p.tag}] ${p.author}: ${p.text}`);
    console.log(sample.join('\n'));
    // 댓글: 한 글 안에서 같은 말이 없고, 손절 인증에 축하 같은 엇갈린 댓글이 없다
    const baseText = (s: string) => s.replace(/[\s.…!?~ㅋㅎㅠ]/g, '');
    for (const p of e.posts) {
      const b = p.comments.map((c) => baseText(c.text));
      expect(new Set(b).size).toBe(b.length);
      if (p.proof?.kind === 'sell' && (p.proof.pnl ?? 0) < 0) for (const c of p.comments) expect(c.text).not.toMatch(/익절 축하|부럽/);
    }
    // 가까운 글끼리 같은 댓글이 겹치지 않는다
    const recent = e.posts.slice(0, 15).flatMap((p) => p.comments.map((c) => baseText(c.text)));
    expect(new Set(recent).size).toBe(recent.length);
  }, 120_000);
});

describe('기사·글 보관', () => {
  it('켜 두었든 나중에 열었든 같은 시각의 게시판은 같다', async () => {
    const t0 = Date.parse('2026-12-17T14:00:00Z');
    const t1 = t0 + 3 * 3600_000;
    const live = await Engine.open(new MemoryKV(), { now: t0 });
    for (let t = t0; t <= t1; t += 30_000) live.tick(t);
    const late = await Engine.open(new MemoryKV(), { now: t1 });
    late.tick(t1);
    const board = (e: Engine) => e.posts.filter((p) => !p.best).map((p) => [p.id, p.text, p.comments.length]);
    expect(board(live).length).toBeGreaterThan(20);
    expect(board(live)).toEqual(board(late));
  }, 60_000);

  it('다시 열어도 이전 기사와 글이 남는다', async () => {
    const kv = new MemoryKV();
    const t0 = Date.parse('2026-12-10T15:00:00Z');
    const e = await Engine.open(kv, { now: t0, seed: 11 });
    e.tick(t0 + 6 * 3600_000);
    await e.save();
    const oldest = e.news[e.news.length - 1]?.id;
    const firstPosts = e.posts.slice(-5).map((p) => p.id);
    // 같은 거래일 게시판 안(뉴욕 20:00 전)에 다시 열면 글이 그대로 남는다
    const e2 = await Engine.open(kv, { now: t0 + 8 * 3600_000 });
    expect(e2.news.some((n) => n.id === oldest)).toBe(true);
    for (const id of firstPosts) expect(e2.posts.some((p) => p.id === id)).toBe(true);
  });

  it('거래일이 바뀌면 게시판을 새로 채우고 지난 게시판은 베스트 20개만 남긴다', async () => {
    const { boardStartOf } = await import('../src/engine/calendar');
    const kv = new MemoryKV();
    const t0 = Date.parse('2026-12-10T15:00:00Z'); // 목 10:00 ET
    const e = await Engine.open(kv, { now: t0 });
    e.tick(t0 + 6 * 3600_000);
    await e.save();
    const later = Date.parse('2026-12-11T19:00:00Z'); // 금 14:00 ET
    const e2 = await Engine.open(kv, { now: later });
    e2.tick(later);
    const start = boardStartOf(later);
    expect(start).toBe(Date.parse('2026-12-11T01:00:00Z')); // 목 20:00 ET
    const old = e2.posts.filter((p) => p.time < start);
    expect(old.length).toBeGreaterThan(0);
    expect(old.length).toBeLessThanOrEqual(20);
    for (const p of old) expect(p.best).toBe(true);
    // 오늘 게시판은 시작부터 채워져 있다 (2시간치만이 아니라)
    const today = e2.posts.filter((p) => p.time >= start);
    expect(Math.min(...today.map((p) => p.time)) - start).toBeLessThan(3 * 3600_000);
    expect(today.length).toBeGreaterThan(25);
  }, 120_000);
});

describe('공용 세계', () => {
  it('어느 기기에서 언제 처음 열어도 같은 시각에는 같은 시장이다', async () => {
    const { WORLD } = await import('../src/engine/engine');
    const T = kst('2026-12-17T23:45:00');
    // 기기 A: 15일 아침에 처음 열고 계속 켜 둠 / 기기 B: 17일 밤에 처음 엶
    const kvA = new MemoryKV();
    const a = await Engine.open(kvA, { now: kst('2026-12-15T08:00:00') });
    a.advance(kst('2026-12-16T12:00:00'));
    await a.save();
    const a2 = await Engine.open(kvA, { now: T });
    const b = await Engine.open(new MemoryKV(), { now: T });
    expect(a2.meta.seed).toBe(WORLD.seed);
    expect(b.meta.seed).toBe(WORLD.seed);
    expect(b.state.index.level).toBeCloseTo(a2.state.index.level, 6);
    for (let i = 0; i < 30; i++) expect(b.state.stocks[i].display).toBeCloseTo(a2.state.stocks[i].display, 6);
  });
  it('예전 개인 세계 저장은 공용 세계로 바뀐다', async () => {
    const { WORLD } = await import('../src/engine/engine');
    const kv = new MemoryKV();
    const old = await Engine.open(kv, { now: kst('2026-12-15T08:00:00'), seed: 777 });
    await old.save();
    const e = await Engine.open(kv, { now: kst('2026-12-15T09:00:00') });
    expect(e.meta.seed).toBe(WORLD.seed);
    expect(e.meta.world).toBe(WORLD.version);
  });
});
