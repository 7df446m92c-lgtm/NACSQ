// 한 노드를 가운데 놓고 볼 때의 관계: 공급사(이 회사에 대 주는 곳) · 고객(이 회사가 대 주는 곳) · 경쟁(경쟁·대체재·위기 수요)
import type { ChainType } from '../../engine/data/chiral';
import { FLOW, type GEdge, type GNode } from './ChiralGraph';

export type Side = 'in' | 'out' | 'rival';
export interface Relation {
  node: GNode;
  types: ChainType[];
  /** 무엇이 오가는지 */
  labels: string[];
  /** 비중 0~1 (여러 연결이면 가장 큰 값) */
  w: number;
}

/** 상대마다 한 줄씩, 비중이 큰 순서 */
export function relationsOf(g: { nodes: GNode[]; edges: GEdge[]; idx: Map<string, number> }, id: string): Record<Side, Relation[]> {
  const i = g.idx.get(id);
  const by: Record<Side, Map<number, Relation>> = { in: new Map(), out: new Map(), rival: new Map() };
  for (const e of g.edges) {
    if (e.type === 'sector' || (e.a !== i && e.b !== i)) continue;
    const o = e.a === i ? e.b : e.a;
    const m = by[!FLOW.has(e.type) ? 'rival' : e.b === i ? 'in' : 'out'];
    const r = m.get(o) ?? { node: g.nodes[o], types: [], labels: [], w: 0 };
    if (!r.types.includes(e.type)) r.types.push(e.type);
    if (!r.labels.includes(e.label)) r.labels.push(e.label);
    r.w = Math.max(r.w, e.w);
    m.set(o, r);
  }
  const sorted = (m: Map<number, Relation>) => [...m.values()].sort((a, b) => b.w - a.w);
  return { in: sorted(by.in), out: sorted(by.out), rival: sorted(by.rival) };
}
