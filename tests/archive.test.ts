import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import { publishTime } from '../src/engine/brief';

const kst = (s: string) => Date.parse(s + '+09:00');
const SEED = 777;

describe('뉴스 보관·마켓 리포트', () => {
  it('기사는 달별로 모두 저장되고, 다시 열어도 그대로 남는다', async () => {
    const kv = new MemoryKV();
    const t0 = kst('2026-12-08T09:00:00');
    const a = await Engine.open(kv, { now: t0, seed: SEED });
    const t1 = kst('2026-12-10T09:00:00');
    a.tick(t1);
    await a.save();
    const before = a.news.filter((n) => n.time < t1).map((n) => n.id);
    const months = await kv.get<string[]>('newsMonths');
    expect(months?.length).toBeGreaterThan(0);
    const b = await Engine.open(kv, { now: t1 });
    expect(b.news.slice(-before.length).map((n) => n.id)).toEqual(before.slice(-before.length));
    const page = b.newsPage({ level: 'all', limit: 10 }, t1);
    expect(page.items.length).toBe(10);
    expect(page.total).toBeGreaterThanOrEqual(before.length);
    const major = b.newsPage({ level: 'major', limit: 500 }, t1);
    expect(major.total).toBeLessThan(page.total);
  }, 120_000);

  it('리포트는 그 거래일 정규장 마감 30분 뒤 발행되고 지난 리포트 목록이 나온다', async () => {
    const now = kst('2026-12-10T12:00:00');
    const e = await Engine.open(new MemoryKV(), { now: kst('2026-12-08T09:00:00'), seed: SEED });
    e.tick(now);
    const r = e.brief(null, now);
    expect(r.brief).not.toBeNull();
    expect(r.brief!.day).toBe(r.brief!.session);
    // 뉴욕 12/9 16:30 = 한국 12/10 06:30
    expect(r.brief!.day).toBe('2026-12-09');
    expect(r.brief!.publishedAt).toBe(publishTime('2026-12-09'));
    expect(new Date(r.brief!.publishedAt).toISOString()).toBe('2026-12-09T21:30:00.000Z');
    expect(r.list.length).toBeGreaterThanOrEqual(2);
    expect(r.list[0].day).toBe('2026-12-09');
  }, 120_000);
});
