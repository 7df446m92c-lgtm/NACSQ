// 결정적 난수. "시드 + 시각"(+ 용도 키)로 스트림을 만들기 때문에
// 앱을 켜 두었든 꺼 두었든 같은 시각의 시장은 같은 값을 쓴다.

/** 32비트 정수 해시 (murmur3 finalizer 기반 혼합). */
export function hash32(...parts: number[]): number {
  let h = 0x9e3779b9 ^ parts.length;
  for (const p of parts) {
    // 큰 정수(바 번호 등)는 상·하위 32비트를 모두 섞는다.
    const lo = p >>> 0;
    const hi = Math.floor(p / 4294967296) >>> 0;
    h = mix(h ^ lo);
    h = mix(h ^ hi);
  }
  return mix(h) >>> 0;
}

function mix(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** 문자열 키를 숫자로 (스트림 이름용). */
export function strKey(s: string): number {
  // 캉 타오의 티커는 KTAO지만 난수 이름은 처음 쓰던 KANG 그대로 둔다. 바꾸면 모든 회사의 과거 시세가 달라진다
  if (s.includes('KTAO')) s = s.replaceAll('KTAO', 'KANG');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** sfc32 기반 빠른 PRNG. */
export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  private spare: number | null = null;

  constructor(seed: number) {
    this.a = 0x9e3779b9;
    this.b = 0x243f6a88;
    this.c = 0xb7e15162;
    this.d = seed >>> 0;
    for (let i = 0; i < 12; i++) this.nextU32();
  }

  static of(...parts: number[]): Rng {
    return new Rng(hash32(...parts));
  }

  nextU32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** [0, 1) */
  next(): number {
    return this.nextU32() / 4294967296;
  }

  /** (0, 1) — 로그에 넣어도 안전 */
  open(): number {
    return (this.nextU32() + 0.5) / 4294967296;
  }

  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }

  int(lo: number, hiInclusive: number): number {
    return lo + Math.floor(this.next() * (hiInclusive - lo + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** 가중치 선택 */
  weighted<T>(items: readonly T[], weights: readonly number[]): T {
    let sum = 0;
    for (const w of weights) sum += w;
    let r = this.next() * sum;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  /** 표준정규 (Box–Muller) */
  normal(): number {
    if (this.spare !== null) {
      const s = this.spare;
      this.spare = null;
      return s;
    }
    const u = this.open();
    const v = this.next();
    const r = Math.sqrt(-2 * Math.log(u));
    this.spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  }

  /** 자유도 4의 t분포를 분산 1로 맞춘 값 (두꺼운 꼬리). */
  t4(): number {
    const z = this.normal();
    const chi2 = -2 * Math.log(this.open() * this.open()); // 자유도 4 카이제곱
    const t = z / Math.sqrt(chi2 / 4);
    return t / Math.SQRT2; // Var(t4) = 2
  }

  /** 포아송 (작은 λ용) */
  poisson(lambda: number): number {
    if (lambda <= 0) return 0;
    if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * this.normal()));
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= this.next();
    } while (p > L);
    return k - 1;
  }

  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}

/** 용도별 스트림 키 */
export const STREAM = {
  regime: strKey('regime'),
  market: strKey('market'),
  sector: strKey('sector'),
  idio: strKey('idio'),
  tick: strKey('tick'),
  commodity: strKey('commodity'),
  news: strKey('news'),
  arc: strKey('arc'),
  community: strKey('community'),
  history: strKey('history'),
  volume: strKey('volume'),
  wakanda: strKey('wakanda'),
  cargo: strKey('cargo'),
  init: strKey('init'),
} as const;
