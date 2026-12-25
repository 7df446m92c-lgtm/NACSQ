// 카이랄 네트워크의 노드(종목·원자재·비상장 세력)와 연결(공급망·물류·금융·경쟁·정부 조달). 화면은 ChiralPage.
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX, type Company, type SectorCode } from '../../engine/data/companies';
import { CHAIN, MATERIALS, OUTSIDE, TIERS, type ChainLink, type ChainType, type Tier } from '../../engine/data/chiral';
import { upcomingListings } from '../../engine/listings';

export const SECTOR_COLOR: Record<string, string> = {
  SPC: '#ff8a3d',
  RES: '#f5b83d',
  NRG: '#ff5d3d',
  DEF: '#c46bff',
  FIN: '#3ddc97',
  TEC: '#4c8dff',
  CIV: '#5bd0ff',
  BIO: '#ff6fa8',
  LAB: '#9b8cff',
};
const MAT_COLOR = '#f5c451';
const OUT_COLOR = '#7fd8c8';

export type NodeKind = 'stock' | 'material' | 'outside' | 'sector';
export interface GNode {
  id: string;
  kind: NodeKind;
  label: string;
  name: string;
  color: string;
  tier: Tier;
  sector?: SectorCode;
  /** 상장 예정 (아직 시세 없음) */
  soon?: boolean;
}
export interface GEdge {
  a: number;
  b: number;
  type: ChainType | 'sector';
  label: string;
  w: number;
}

/** 흐름이 있는 연결 (공급하는 쪽 → 받는 쪽) */
export const FLOW: Set<string> = new Set(['raw', 'supplier', 'logistics', 'credit', 'customer', 'gov', 'jv']);

/** 노드와 연결을 만든다. soon은 상장을 앞둔 회사 */
export function buildGraph(soon: Company[] = []): { nodes: GNode[]; edges: GEdge[]; idx: Map<string, number> } {
  const nodes: GNode[] = [];
  const edges: GEdge[] = [];
  const idx = new Map<string, number>();
  const add = (n: GNode) => {
    idx.set(n.id, nodes.length);
    nodes.push(n);
    return nodes.length - 1;
  };
  SECTOR_LIST.forEach((s) => add({ id: `sec:${s}`, kind: 'sector', label: SECTORS[s], name: `${SECTORS[s]} 업종`, color: SECTOR_COLOR[s], tier: 'mid', sector: s }));
  COMPANIES.forEach((c) =>
    add({ id: c.ticker, kind: 'stock', label: c.ticker, name: c.name, color: SECTOR_COLOR[c.sector] ?? '#ff8a3d', tier: TIERS[c.ticker]?.tier ?? 'mid', sector: c.sector }),
  );
  soon.forEach((c) => add({ id: c.ticker, kind: 'stock', label: c.ticker, name: c.name, color: SECTOR_COLOR[c.sector] ?? '#ff8a3d', tier: TIERS[c.ticker]?.tier ?? 'mid', sector: c.sector, soon: true }));
  MATERIALS.forEach((m) => add({ id: m.id, kind: 'material', label: m.name, name: m.name, color: MAT_COLOR, tier: 'raw' }));
  OUTSIDE.forEach((o) => add({ id: o.id, kind: 'outside', label: o.name.split(' ')[0] === 'NUCA' ? 'NUCA 정부' : o.name.replace(' 비브라늄 수출청', ' 수출청').replace(' 시민·기업', ''), name: o.name, color: OUT_COLOR, tier: o.tier }));
  [...COMPANIES, ...soon].forEach((c) => edges.push({ a: idx.get(c.ticker)!, b: idx.get(`sec:${c.sector}`)!, type: 'sector', label: '업종', w: 0.3 }));
  CHAIN.forEach((l: ChainLink) => {
    const a = idx.get(l.from);
    const b = idx.get(l.to);
    if (a != null && b != null) edges.push({ a, b, type: l.type, label: l.label, w: l.w });
  });
  return { nodes, edges, idx };
}

let cached: (ReturnType<typeof buildGraph> & { key: string }) | null = null;
/** 상장 종목이나 상장 예정 회사가 바뀌면 다시 만든다 */
export function graphOnce(now: number) {
  const soon = upcomingListings(now).map((l) => l.company).filter((c) => !(c.ticker in TICKER_INDEX));
  const key = `${COMPANIES.length}|${soon.map((c) => c.ticker).join()}`;
  return cached?.key === key ? cached : (cached = { ...buildGraph(soon), key });
}
