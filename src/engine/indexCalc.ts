// NACSQ Composite: 상장 전 종목, 유동주식 반영 시총 가중, 한 종목 최대 10%.

/** 상한을 넘는 비중을 잘라 나머지에 비례 배분한다 (반복). */
export function cappedWeights(caps: number[], cap: number): number[] {
  const n = caps.length;
  const w = new Array<number>(n).fill(0);
  let total = 0;
  for (const c of caps) total += c;
  if (total <= 0) return w;
  const capped = new Array<boolean>(n).fill(false);
  for (let iter = 0; iter < n; iter++) {
    let freeSum = 0;
    let cappedCount = 0;
    for (let i = 0; i < n; i++) {
      if (capped[i]) cappedCount++;
      else freeSum += caps[i];
    }
    const remaining = 1 - cappedCount * cap;
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (capped[i]) {
        w[i] = cap;
        continue;
      }
      w[i] = freeSum > 0 ? (caps[i] / freeSum) * remaining : 0;
      if (w[i] > cap + 1e-12) {
        capped[i] = true;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return w;
}

/**
 * 지수 계산기. 정기변경(분기) 때 상한 계수를 다시 정하고, 그 사이엔 가격만 반영한다.
 * level = Σ factor_i · floatCap_i / divisor
 */
export interface IndexState {
  factors: number[];
  divisor: number;
}

export function rebalanceIndex(floatCaps: number[], currentLevel: number, cap = 0.1): IndexState {
  const w = cappedWeights(floatCaps, cap);
  let total = 0;
  for (const c of floatCaps) total += c;
  // factor_i · cap_i ∝ w_i
  const factors = floatCaps.map((c, i) => (c > 0 ? (w[i] * total) / c : 0));
  let agg = 0;
  for (let i = 0; i < floatCaps.length; i++) agg += factors[i] * floatCaps[i];
  return { factors, divisor: agg / currentLevel };
}

export function indexLevel(state: IndexState, floatCaps: number[]): number {
  let agg = 0;
  for (let i = 0; i < floatCaps.length; i++) agg += state.factors[i] * floatCaps[i];
  return agg / state.divisor;
}
