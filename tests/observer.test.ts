import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';

describe('관찰자 시점', () => {
  it('큰 사건 시각을 시간순으로 보여 주고, 시장 상태는 건드리지 않는다', async () => {
    const now = Date.parse('2026-12-16T18:00:00Z');
    const e = await Engine.open(new MemoryKV(), { now, seed: 7 });
    e.tick(now);
    const before = JSON.stringify(e.state);
    const v = e.observer(now);
    expect(JSON.stringify(e.state)).toBe(before);
    expect(v.items.length).toBeGreaterThan(3);
    for (let k = 1; k < v.items.length; k++) expect(v.items[k].time).toBeGreaterThanOrEqual(v.items[k - 1].time);
    expect(v.items.some((x) => x.kind === 'regime')).toBe(true);
    expect(v.items.some((x) => x.kind === 'arc')).toBe(true);
  });
});
