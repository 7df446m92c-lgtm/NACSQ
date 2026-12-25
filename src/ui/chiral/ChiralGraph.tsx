// Chiral Network 그래프: 종목·원자재·비상장 세력(정부·기구)을 노드로, 공급망·물류·금융·경쟁·정부 조달을 선으로 잇는다.
// 메인 화면 미리보기는 그리기만 하고 누르면 탭으로 간다. 탭 화면(ChiralPage)은 같은 노드·연결을 한 회사 중심으로 보여 준다.
// 배치는 시드 고정이라 열 때마다 같은 모양이다.
import { useMemo } from 'react';
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX, type Company, type SectorCode } from '../../engine/data/companies';
import { CHAIN, MATERIALS, OUTSIDE, TIERS, type ChainLink, type ChainType, type Tier } from '../../engine/data/chiral';
import { upcomingListings } from '../../engine/listings';
import type { Quote } from '../../engine/engine';
import { tone } from '../format';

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
  r: number;
  x: number;
  y: number;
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

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

const W = 1000;
const H = 640;

/** 노드·연결과 배치를 만든다. soon은 상장을 앞둔 회사 */
export function buildGraph(soon: Company[] = []): { nodes: GNode[]; edges: GEdge[]; idx: Map<string, number>; pos: { x: number; y: number }[] } {
  const nodes: GNode[] = [];
  const edges: GEdge[] = [];
  const idx = new Map<string, number>();
  const add = (n: Omit<GNode, 'x' | 'y'>) => {
    idx.set(n.id, nodes.length);
    nodes.push({ ...n, x: 0, y: 0 });
    return nodes.length - 1;
  };
  const maxCap = Math.max(...COMPANIES.map((c) => c.capT));
  SECTOR_LIST.forEach((s) => add({ id: `sec:${s}`, kind: 'sector', label: SECTORS[s], name: `${SECTORS[s]} 업종`, r: 6, color: SECTOR_COLOR[s], tier: 'mid', sector: s }));
  COMPANIES.forEach((c) =>
    add({ id: c.ticker, kind: 'stock', label: c.ticker, name: c.name, r: 6 + Math.sqrt(c.capT / maxCap) * 13, color: SECTOR_COLOR[c.sector] ?? '#ff8a3d', tier: TIERS[c.ticker]?.tier ?? 'mid', sector: c.sector }),
  );
  soon.forEach((c) => add({ id: c.ticker, kind: 'stock', label: c.ticker, name: c.name, r: 8, color: SECTOR_COLOR[c.sector] ?? '#ff8a3d', tier: TIERS[c.ticker]?.tier ?? 'mid', sector: c.sector, soon: true }));
  MATERIALS.forEach((m) => add({ id: m.id, kind: 'material', label: m.name, name: m.name, r: 9, color: MAT_COLOR, tier: 'raw' }));
  OUTSIDE.forEach((o) => add({ id: o.id, kind: 'outside', label: o.name.split(' ')[0] === 'NUCA' ? 'NUCA 정부' : o.name.replace(' 비브라늄 수출청', ' 수출청').replace(' 시민·기업', ''), name: o.name, r: 8, color: OUT_COLOR, tier: o.tier }));
  [...COMPANIES, ...soon].forEach((c) => edges.push({ a: idx.get(c.ticker)!, b: idx.get(`sec:${c.sector}`)!, type: 'sector', label: '업종', w: 0.3 }));
  CHAIN.forEach((l: ChainLink) => {
    const a = idx.get(l.from);
    const b = idx.get(l.to);
    if (a != null && b != null) edges.push({ a, b, type: l.type, label: l.label, w: l.w });
  });

  // 배치: 힘 시뮬레이션
  const P = nodes.map((n) => {
    const a = hash(n.id) * Math.PI * 2;
    const d = n.kind === 'sector' ? 120 : n.kind === 'material' ? 300 : n.kind === 'outside' ? 330 : 200 + hash(n.id + 'd') * 90;
    return { x: W / 2 + Math.cos(a) * d, y: H / 2 + Math.sin(a) * d * 0.62, vx: 0, vy: 0 };
  });
  for (let it = 0; it < 300; it++) {
    const k = 1 - it / 300;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = P[i];
        const b = P[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          dx = 1;
          dy = 0;
          d2 = 1;
        }
        const minD = nodes[i].r + nodes[j].r + 18;
        const f = 3600 / d2 + (d2 < minD * minD ? 0.8 : 0);
        const d = Math.sqrt(d2);
        a.vx += (dx / d) * f;
        a.vy += (dy / d) * f;
        b.vx -= (dx / d) * f;
        b.vy -= (dy / d) * f;
      }
    }
    for (const e of edges) {
      const a = P[e.a];
      const b = P[e.b];
      const L = e.type === 'sector' ? 75 : e.type === 'raw' ? 120 : 130;
      const s = e.type === 'sector' ? 0.02 : 0.006 + e.w * 0.006;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const f = (d - L) * s;
      a.vx += (dx / d) * f;
      a.vy += (dy / d) * f;
      b.vx -= (dx / d) * f;
      b.vy -= (dy / d) * f;
    }
    for (const n of P) {
      n.vx += (W / 2 - n.x) * 0.0015;
      n.vy += (H / 2 - n.y) * 0.0035;
      n.x += n.vx * k;
      n.y += n.vy * k;
      n.vx *= 0.55;
      n.vy *= 0.55;
      n.x = Math.max(20, Math.min(W - 20, n.x));
      n.y = Math.max(20, Math.min(H - 20, n.y));
    }
  }
  return { nodes, edges, idx, pos: P.map((p) => ({ x: p.x, y: p.y })) };
}

let cached: (ReturnType<typeof buildGraph> & { key: string }) | null = null;
/** 상장 종목이나 상장 예정 회사가 바뀌면 다시 만든다 */
export function graphOnce(now: number) {
  const soon = upcomingListings(now).map((l) => l.company).filter((c) => !(c.ticker in TICKER_INDEX));
  const key = `${COMPANIES.length}|${soon.map((c) => c.ticker).join()}`;
  return cached?.key === key ? cached : (cached = { ...buildGraph(soon), key });
}

interface Props {
  now: number;
  quotes: Quote[];
  /** 원자재 등락 (%) */
  mats: Record<string, number>;
}

/** 메인 화면 미리보기 */
export function ChiralGraph({ now, quotes, mats }: Props) {
  const g = graphOnce(now);

  const chgOf = (n: GNode): number | null => {
    if (n.kind === 'stock') return quotes[TICKER_INDEX[n.id]]?.chgPct ?? null;
    if (n.kind === 'material' && n.id in mats) return mats[n.id];
    return null;
  };

  // 이름을 붙일 노드 (큰 종목·원자재)
  const bigOnes = useMemo(() => new Set([...COMPANIES].sort((a, b) => b.capT - a.capT).slice(0, 10).map((c) => c.ticker)), [quotes.length]);
  const showsLabel = (n: GNode) => bigOnes.has(n.id) || !!n.soon || n.kind === 'material';

  // 그림이 실제로 차지하는 범위의 가운데를 화면 가운데에 맞춘다
  const b = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
  g.nodes.forEach((n, i) => {
    const p = g.pos[i];
    b.l = Math.min(b.l, p.x - n.r);
    b.r = Math.max(b.r, p.x + n.r);
    b.t = Math.min(b.t, p.y - n.r);
    b.b = Math.max(b.b, p.y + n.r + (showsLabel(n) ? 14 : 0));
  });

  return (
    <div className="cg cg-preview">
      <svg viewBox={`${(b.l + b.r - W) / 2} ${(b.t + b.b - H) / 2} ${W} ${H}`} className="cg-svg" preserveAspectRatio="xMidYMid meet">
        {g.edges.map((e, k) => {
          const a = g.pos[e.a];
          const c = g.pos[e.b];
          // 곡선 (카이랄 가닥 느낌)
          const mx = (a.x + c.x) / 2 + (c.y - a.y) * 0.12;
          const my = (a.y + c.y) / 2 - (c.x - a.x) * 0.12;
          return <path key={k} d={`M${a.x},${a.y} Q${mx},${my} ${c.x},${c.y}`} className={`cg-e t-${e.type} ${FLOW.has(e.type) ? 'flow' : ''}`} strokeWidth={0.6 + e.w * 1.6} />;
        })}
        {g.nodes.map((n, i) => {
          const c = chgOf(n);
          const glow = c != null ? Math.min(1, Math.abs(c) / 4) : 0;
          const r = n.r;
          return (
            <g key={n.id} className="cg-n" transform={`translate(${g.pos[i].x},${g.pos[i].y})`}>
              {c != null && glow > 0.2 && <circle r={r + 7 * glow} className={`cg-halo ${tone(c)}`} />}
              {n.kind === 'material' ? (
                <polygon points={hex(r)} fill={n.color} />
              ) : n.kind === 'outside' ? (
                <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={3} transform="rotate(45)" fill="none" stroke={n.color} strokeWidth={2} />
              ) : n.kind === 'sector' ? (
                <circle r={r} fill="none" stroke={n.color} strokeWidth={2} />
              ) : n.soon ? (
                <circle r={r} className="cg-soon" stroke={n.color} />
              ) : (
                <circle r={r} fill={n.color} />
              )}
              {showsLabel(n) && (
                <text y={r + 12} className={`cg-l l-${n.kind}`}>
                  {n.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function hex(r: number): string {
  return Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 3) * k + Math.PI / 6;
    return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');
}
