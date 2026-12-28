/** 줄마다 놓을 종목 수: 큰 종목은 적게, 작은 종목은 많게 */
export function rowsOf(n: number, wide: boolean): number[] {
  const [a, b, c] = wide ? [5, 7, 9] : [3, 5, 6];
  if (n <= a) return n ? [n] : [];
  if (n <= a + b) {
    const first = Math.min(a, Math.floor(n / 2));
    return [first, n - first];
  }
  // 마지막 줄이 한두 칸만 남으면 가운데 줄에서 나눠 온다
  const mid = Math.min(b, Math.ceil((n - a) / 2));
  return [a, mid, Math.min(c, n - a - mid)];
}
