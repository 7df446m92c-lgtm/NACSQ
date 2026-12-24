// 사건 전파: 여섯 채널 (엔진 7장).
//  직접(D) · 원자재(C, 가격 모델의 노출 행렬로 자동) · 공급망(S) · 경쟁(R) · 대체(X) · 수혜·피해 태그(B)
// 공급망·경쟁·대체는 2단계까지만 번지고 단계마다 절반으로 줄인다. 태그는 한 번만. 직접 반응이 우선.

import { ALL_COMPANIES, ALL_INDEX, N, TICKER_INDEX } from './data/companies';
import { RELATIONS, TAG_SENSITIVITY, type Tag } from './data/world';

export type Channel = 'D' | 'S' | 'R' | 'X' | 'B';

export interface Spread {
  stock: number;
  A: number;
  channel: Channel;
}

export interface PropagateOptions {
  /** 업황 뉴스면 경쟁사도 같은 부호 */
  industry?: boolean;
  tags?: { tag: Tag; I: number }[];
  /** 경쟁사 반응을 뉴스 해석(reading.ts)이 정했으면 첫 단계의 경쟁·대체 관계는 건너뛴다 */
  read?: boolean;
}

const ACCIDENT_TAGS: Tag[] = ['AI사고', '생물재난', '실험사고'];

interface Edge {
  to: number;
  type: (typeof RELATIONS)[number]['type'];
  w: number;
  /** 이 간선에서 src가 관계의 from 쪽인가 */
  srcIsFrom: boolean;
}

// 앞으로 상장할 회사까지 넣어 두고, 퍼뜨릴 때 아직 상장 전인 회사(번호 ≥ N)는 건너뛴다
const adjacency: Edge[][] = ALL_COMPANIES.map(() => []);
for (const r of RELATIONS) {
  const a = ALL_INDEX[r.from];
  const b = ALL_INDEX[r.to];
  adjacency[a].push({ to: b, type: r.type, w: r.w, srcIsFrom: true });
  adjacency[b].push({ to: a, type: r.type, w: r.w, srcIsFrom: false });
}

function edgeFactor(e: Edge, A: number, opts: PropagateOptions): { k: number; ch: Channel } {
  const neg = A < 0;
  switch (e.type) {
    case 'competition':
      return { k: opts.industry ? 0.5 : -0.5, ch: 'R' };
    case 'supplier':
      // from = 공급사, to = 고객
      if (!e.srcIsFrom) return { k: 0.6, ch: 'S' }; // 고객 물량 → 공급사
      return { k: 0.3, ch: 'S' }; // 공급 차질·증산 → 고객
    case 'logistics':
      if (!e.srcIsFrom) return { k: 0.5, ch: 'S' };
      return { k: 0.25, ch: 'S' };
    case 'credit':
      return { k: 0.35, ch: 'S' };
    case 'substitution':
      // from = 대체 기술, to = 기존 사업자
      if (e.srcIsFrom) return { k: -0.45, ch: 'X' };
      return { k: -0.3, ch: 'X' };
    case 'customer':
      return { k: 0.6, ch: 'S' };
    case 'risk_demand': {
      if (!e.srcIsFrom || !neg) return { k: 0, ch: 'B' };
      const accident = opts.tags?.some((t) => ACCIDENT_TAGS.includes(t.tag));
      return { k: accident ? -0.8 : -0.3, ch: 'B' }; // 음의 A에 음의 계수 → 방어 수요 ▲
    }
  }
}

/**
 * 직접 충격(로그수익률)에서 30개사 전체 반응을 계산한다.
 * 반환: 0이 아닌 종목만, 채널 표시 포함.
 */
export function propagate(direct: Map<number, number>, opts: PropagateOptions = {}): Spread[] {
  // 종목·채널별로 따로 모은다. 채널마다 반응 모양(되돌림 여부)이 달라서 섞으면 안 된다.
  // 예: 엄브렐러 악재 → 헬릭스는 물류(S)로 약간 손해, 방어 수요(B)로 크게 이득. B는 나중에 되돌려진다.
  const total = new Map<string, Spread>();
  const add = (stock: number, channel: Channel, A: number) => {
    const key = `${stock}|${channel}`;
    const cur = total.get(key);
    if (cur) cur.A += A;
    else total.set(key, { stock, A, channel });
  };
  for (const [i, A] of direct) add(i, 'D', A);

  // 관계 채널 2단계. 다음 단계로는 오래 남는 몫(B 제외)만 넘긴다.
  let frontier = new Map(direct);
  for (let hop = 0; hop < 2; hop++) {
    const decay = hop === 0 ? 1 : 0.5;
    const next = new Map<number, number>();
    for (const [src, A] of frontier) {
      for (const e of adjacency[src]) {
        if (e.to >= N || direct.has(e.to)) continue;
        if (opts.read && hop === 0 && (e.type === 'competition' || e.type === 'substitution')) continue;
        const { k, ch } = edgeFactor(e, A, opts);
        if (k === 0) continue;
        const v = A * k * e.w * decay;
        add(e.to, ch, v);
        if (ch !== 'B') next.set(e.to, (next.get(e.to) ?? 0) + v);
      }
    }
    frontier = next;
  }

  // 태그 채널 (한 번)
  for (const { tag, I } of opts.tags ?? []) {
    const sens = TAG_SENSITIVITY[tag];
    const apply = (t: string, sgn: number) => {
      const j = TICKER_INDEX[t];
      if (j === undefined || direct.has(j)) return;
      add(j, 'B', I * sgn);
    };
    sens.plus.forEach((t) => apply(t, 1));
    sens.minus.forEach((t) => apply(t, -1));
  }

  const out: Spread[] = [];
  for (const v of total.values()) if (Math.abs(v.A) >= 0.0015) out.push(v);
  return out;
}

/** 채널·확실성별 반응 모양: 즉시분 J, 시상수 tau, 되돌림 R과 그 시상수 tauR */
export function kernelFor(channel: Channel, certainty: '공식' | '보도' | '루머'): { J: number; tau: number; R: number; tauR: number } {
  const H = 3600_000;
  if (channel === 'D') {
    if (certainty === '공식') return { J: 0.7, tau: 2 * H, R: 0.1, tauR: 48 * H };
    if (certainty === '보도') return { J: 0.55, tau: 4 * H, R: 0.15, tauR: 72 * H };
    return { J: 0.3, tau: 6 * H, R: 0.3, tauR: 48 * H };
  }
  if (channel === 'R') return { J: 0.4, tau: 6 * H, R: 0.1, tauR: 72 * H };
  if (channel === 'X') return { J: 0.2, tau: 72 * H, R: 0.05, tauR: 240 * H };
  // 테마(태그) 반응은 며칠~몇 주에 걸쳐 모두 되돌려진다 (위기 테마가 한쪽으로 쌓이지 않게)
  if (channel === 'B') return { J: 0.5, tau: 12 * H, R: 1, tauR: 240 * H };
  return { J: 0.3, tau: 24 * H, R: 0.05, tauR: 120 * H };
}
