import { describe, expect, it } from 'vitest';
import { intradayVolShape } from '../src/engine/sim';

describe('장중 변동성 모양', () => {
  const S = 390;
  const w = Array.from({ length: S / 5 }, (_, k) => intradayVolShape(k * 5, S));
  it('하루 분산 합은 그대로 (평균 1)', () => {
    expect(w.reduce((a, b) => a + b, 0) / w.length).toBeCloseTo(1, 6);
  });
  it('장 시작 1시간이 가장 출렁이고, 점심 때가 가장 잔잔하다', () => {
    const firstHour = w.slice(0, 12).reduce((a, b) => a + b, 0) / 12;
    const midday = w[S / 10];
    expect(w[0]).toBeGreaterThan(3);
    expect(firstHour).toBeGreaterThan(1.8);
    expect(midday).toBeLessThan(0.8);
    expect(w[w.length - 1]).toBeGreaterThan(midday);
  });
});
