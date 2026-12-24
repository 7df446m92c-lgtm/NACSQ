// Chiral Network 그래프: 종목·원자재·비상장 세력(정부·기구)을 노드로, 공급망·물류·금융·경쟁·정부 조달을 선으로 잇는다.
// 미리보기(메인 화면)는 그리기만 하고 누르면 탭으로 간다. 탭 화면에서는 끌어서 이동, 노드 끌기,
// 두 손가락 벌리기/모으기·휠로 확대 축소, 빈 곳 두 번 눌러 원래대로.
// 배치는 시드 고정이라 열 때마다 같은 모양이다.
import { useEffect, useMemo, useRef, useState } from 'react';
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
export type Layout = 'net' | 'chain';

/** 흐름이 있는 연결 (공급하는 쪽 → 받는 쪽) */
export const FLOW: Set<string> = new Set(['raw', 'supplier', 'logistics', 'credit', 'customer', 'gov', 'jv']);

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export const W = 1000;
export const H = 640;
const TIER_X: Record<Tier, number> = { raw: 70, up: 280, mid: 500, down: 720, end: 930 };

/** 노드·연결과 두 가지 배치를 만든다. soon은 상장을 앞둔 회사 */
export function buildGraph(soon: Company[] = []): { nodes: GNode[]; edges: GEdge[]; idx: Map<string, number>; pos: Record<Layout, { x: number; y: number }[]> } {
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

  // 1) 관계망 배치: 힘 시뮬레이션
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
  const net = P.map((p) => ({ x: p.x, y: p.y }));

  // 2) 공급망 배치: 단계별 열, 열 안에서는 업종 순
  const cols: Record<Tier, number[]> = { raw: [], up: [], mid: [], down: [], end: [] };
  nodes.forEach((n, i) => n.kind !== 'sector' && cols[n.tier].push(i));
  const secOrder = (i: number) => (nodes[i].sector ? SECTOR_LIST.indexOf(nodes[i].sector!) : -1);
  const chain = nodes.map(() => ({ x: W / 2, y: -200 }));
  (Object.keys(cols) as Tier[]).forEach((t) => {
    const list = cols[t].sort((a, b) => secOrder(a) - secOrder(b) || nodes[a].id.localeCompare(nodes[b].id));
    const gap = (H - 80) / Math.max(1, list.length);
    list.forEach((i, k) => (chain[i] = { x: TIER_X[t] + (k % 2 ? 26 : -26) * (list.length > 9 ? 1 : 0), y: 60 + gap * (k + 0.5) }));
  });
  // 업종 노드는 공급망 배치에서 숨긴다 (화면 밖)
  return { nodes, edges, idx, pos: { net, chain } };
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
  mats?: Record<string, number>;
  preview?: boolean;
  layout?: Layout;
  sel?: string | null;
  onSel?: (id: string | null) => void;
  /** 보이는 연결 종류 (없으면 전부) */
  types?: Set<string>;
  /** 숨길 업종 */
  hideSectors?: Set<string>;
  labels?: boolean;
  /** 바뀔 때마다 고른 노드를 화면 가운데로 (검색·목록에서 고를 때) */
  focus?: number;
}

/** 좁은 화면 (폰) */
function useNarrow(): boolean {
  const q = '(max-width: 900px)';
  const [m, setM] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}

export function ChiralGraph({ now, quotes, mats = {}, preview, layout = 'net', sel = null, onSel, types, hideSectors, labels = true, focus = 0 }: Props) {
  const narrow = useNarrow();
  const g = graphOnce(now);
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const drag = useRef<{ mode: 'pan' | 'node'; i?: number; sx: number; sy: number; vx: number; vy: number; dist: number } | null>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; wx: number; wy: number; k: number } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const lastTap = useRef(0);

  // 배치를 바꾸면 옮긴 노드와 화면을 처음으로
  useEffect(() => {
    setMoved({});
    setView({ x: 0, y: 0, k: 1 });
  }, [layout]);

  const toSvg = (cx: number, cy: number) => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return { x: cx, y: cy };
    const inv = m.inverse();
    return { x: inv.a * cx + inv.c * cy + inv.e, y: inv.b * cx + inv.d * cy + inv.f };
  };
  const zoomAt = (px: number, py: number, f: number) =>
    setView((v) => {
      const k = Math.min(6, Math.max(0.5, v.k * f));
      const r = k / v.k;
      return { k, x: px - (px - v.x) * r, y: py - (py - v.y) * r };
    });
  useEffect(() => {
    const el = svgRef.current;
    if (!el || preview) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview]);

  const base = g.pos[layout];
  // 검색·목록에서 고른 노드를 가운데로 (배율은 그대로, 폰에서는 조금 확대)
  useEffect(() => {
    if (!focus || !sel || preview) return;
    const i = g.idx.get(sel);
    if (i == null) return;
    const p = moved[sel] ?? base[i];
    setView((v) => {
      const k = narrow ? Math.max(v.k, 1.4) : v.k;
      return { k, x: W / 2 - p.x * k, y: H / 2 - p.y * k };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
  const hidden = (i: number) => {
    const n = g.nodes[i];
    if (layout === 'chain' && n.kind === 'sector') return true;
    if (n.sector && hideSectors?.has(n.sector)) return true;
    return false;
  };
  const posOf = (i: number) => {
    const n = g.nodes[i];
    const p = moved[n.id] ?? base[i];
    return { x: p.x * view.k + view.x, y: p.y * view.k + view.y };
  };
  const rk = Math.sqrt(view.k);
  const selIdx = sel != null ? g.idx.get(sel) ?? null : null;

  const edgeOn = (e: GEdge) => !hidden(e.a) && !hidden(e.b) && (e.type === 'sector' ? layout === 'net' && (!types || types.has('sector')) : !types || types.has(e.type));

  // 선택한 노드의 위·아래 공급망 (2단계)과 직접 이웃
  const lit = useMemo(() => {
    const s = new Set<number>();
    const es = new Set<number>();
    if (selIdx == null) return { s, es };
    s.add(selIdx);
    const walk = (start: number, dir: 'up' | 'down', depth: number) => {
      let front = [start];
      for (let d = 0; d < depth; d++) {
        const next: number[] = [];
        g.edges.forEach((e, k) => {
          if (!FLOW.has(e.type) || !edgeOn(e)) return;
          for (const f of front) {
            if (dir === 'down' && e.a === f && !s.has(e.b)) {
              s.add(e.b);
              es.add(k);
              next.push(e.b);
            } else if (dir === 'down' && e.a === f) es.add(k);
            if (dir === 'up' && e.b === f && !s.has(e.a)) {
              s.add(e.a);
              es.add(k);
              next.push(e.a);
            } else if (dir === 'up' && e.b === f) es.add(k);
          }
        });
        front = next;
      }
    };
    walk(selIdx, 'up', 2);
    walk(selIdx, 'down', 2);
    g.edges.forEach((e, k) => {
      if (!edgeOn(e)) return;
      if (e.a === selIdx || e.b === selIdx) {
        es.add(k);
        s.add(e.a);
        s.add(e.b);
      }
    });
    return { s, es };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, selIdx, layout, types, hideSectors]);

  // ── 손가락·마우스 ──
  const startPinch = () => {
    const [p1, p2] = [...pts.current.values()];
    const v = viewRef.current;
    const c = toSvg((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
    pinch.current = { d: Math.max(1, Math.hypot(p1.x - p2.x, p1.y - p2.y)), wx: (c.x - v.x) / v.k, wy: (c.y - v.y) / v.k, k: v.k };
    drag.current = null;
  };
  const startPan = (cx: number, cy: number) => {
    const p = toSvg(cx, cy);
    const v = viewRef.current;
    drag.current = { mode: 'pan', sx: p.x, sy: p.y, vx: v.x, vy: v.y, dist: 0 };
  };
  const reset = () => {
    setView({ x: 0, y: 0, k: 1 });
    setMoved({});
  };
  const onDown = (e: React.PointerEvent, i?: number) => {
    if (preview) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size >= 2) {
      startPinch();
      return;
    }
    if (i == null) {
      const t = performance.now();
      if (t - lastTap.current < 320) {
        lastTap.current = 0;
        reset();
        return;
      }
      lastTap.current = t;
      startPan(e.clientX, e.clientY);
    } else drag.current = { mode: 'node', i, sx: e.clientX, sy: e.clientY, vx: 0, vy: 0, dist: 0 };
  };
  const onMove = (e: React.PointerEvent) => {
    if (preview || !pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pc = pinch.current;
    if (pc && pts.current.size >= 2) {
      const [p1, p2] = [...pts.current.values()];
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const c = toSvg((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      const k = Math.min(6, Math.max(0.5, (pc.k * d) / pc.d));
      setView({ k, x: c.x - pc.wx * k, y: c.y - pc.wy * k });
      return;
    }
    const gd = drag.current;
    if (!gd) return;
    if (gd.mode === 'pan') {
      const p = toSvg(e.clientX, e.clientY);
      const dx = p.x - gd.sx;
      const dy = p.y - gd.sy;
      gd.dist = Math.max(gd.dist, Math.hypot(dx, dy));
      if (gd.dist > 3) lastTap.current = 0;
      setView((v) => ({ ...v, x: gd.vx + dx, y: gd.vy + dy }));
    } else if (gd.i != null) {
      gd.dist = Math.max(gd.dist, Math.hypot(e.clientX - gd.sx, e.clientY - gd.sy));
      if (gd.dist < 4) return;
      const p = toSvg(e.clientX, e.clientY);
      const v = viewRef.current;
      setMoved((m) => ({ ...m, [g.nodes[gd.i!].id]: { x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k } }));
    }
  };
  const onUp = (e: React.PointerEvent) => {
    if (preview) return;
    pts.current.delete(e.pointerId);
    const gd = drag.current;
    if (pinch.current) {
      if (pts.current.size < 2) pinch.current = null;
      if (pts.current.size === 1) {
        const [p] = [...pts.current.values()];
        startPan(p.x, p.y);
        lastTap.current = 0;
      } else drag.current = null;
      return;
    }
    drag.current = null;
    if (gd?.mode === 'node' && gd.i != null && gd.dist < 5) onSel?.(g.nodes[gd.i].id === sel ? null : g.nodes[gd.i].id);
    if (gd?.mode === 'pan' && gd.dist < 3 && sel) onSel?.(null);
  };

  const chgOf = (n: GNode): number | null => {
    if (n.kind === 'stock') return quotes[TICKER_INDEX[n.id]]?.chgPct ?? null;
    if (n.kind === 'material' && n.id in mats) return mats[n.id];
    return null;
  };

  // 미리보기에서 이름을 붙일 노드 (큰 종목·원자재)
  const bigOnes = useMemo(() => new Set([...COMPANIES].sort((a, b) => b.capT - a.capT).slice(0, 10).map((c) => c.ticker)), [quotes.length]);

  const showsLabel = (n: GNode) => labels && (preview ? bigOnes.has(n.id) || !!n.soon || n.kind === 'material' : n.kind !== 'sector' || layout === 'net');
  // 미리보기는 그림이 실제로 차지하는 범위의 가운데를 화면 가운데에 맞춘다 (모양·크기는 그대로)
  let vx = 0;
  let vy = 0;
  if (preview) {
    const b = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
    g.nodes.forEach((n, i) => {
      if (hidden(i)) return;
      const p = base[i];
      b.l = Math.min(b.l, p.x - n.r);
      b.r = Math.max(b.r, p.x + n.r);
      b.t = Math.min(b.t, p.y - n.r);
      b.b = Math.max(b.b, p.y + n.r + (showsLabel(n) ? 14 : 0));
    });
    vx = (b.l + b.r - W) / 2;
    vy = (b.t + b.b - H) / 2;
  }

  return (
    <div className={`cg ${preview ? 'cg-preview' : 'cg-full'}`}>
      {!preview && (
        <div className="cg-zoom mono" aria-hidden>
          {view.k !== 1 || Object.keys(moved).length ? <span>{Math.round(view.k * 100)}% · 빈 곳 두 번 눌러 원래대로</span> : <span>두 손가락·휠로 확대 · 끌어서 이동 · 노드 끌어 옮기기</span>}
        </div>
      )}
      {!preview && (
        <div className="cg-zbtn">
          <button aria-label="확대" onClick={() => zoomAt(W / 2, H / 2, 1.3)}>
            +
          </button>
          <button aria-label="축소" onClick={() => zoomAt(W / 2, H / 2, 1 / 1.3)}>
            −
          </button>
          <button aria-label="원래대로" onClick={reset}>
            ⟲
          </button>
        </div>
      )}
      <svg
        ref={svgRef}
        viewBox={`${vx} ${vy} ${W} ${H}`}
        className="cg-svg"
        preserveAspectRatio={narrow && !preview ? 'xMidYMid slice' : 'xMidYMid meet'}
        onPointerDown={(e) => onDown(e)}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <defs>
          <marker id="cg-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0,0 L8,4 L0,8 z" className="cg-arrowhead" />
          </marker>
        </defs>
        {layout === 'chain' &&
          (['raw', 'up', 'mid', 'down', 'end'] as Tier[]).map((t) => (
            <text key={t} x={TIER_X[t] * view.k + view.x} y={26 * view.k + view.y} className="cg-tier">
              {{ raw: '원자재', up: '상류', mid: '중류', down: '하류', end: '최종 고객' }[t]}
            </text>
          ))}
        {g.edges.map((e, k) => {
          if (!edgeOn(e)) return null;
          const a = posOf(e.a);
          const b = posOf(e.b);
          const on = lit.es.has(k);
          const dim = selIdx != null && !on;
          const flow = FLOW.has(e.type);
          // 곡선 (카이랄 가닥 느낌)
          const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.12;
          const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.12;
          return (
            <path
              key={k}
              d={`M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`}
              className={`cg-e t-${e.type} ${on ? 'on' : ''} ${dim ? 'dim' : ''} ${flow && (on || preview) ? 'flow' : ''}`}
              strokeWidth={(0.6 + e.w * 1.6) * (on ? 1.4 : 1)}
              markerEnd={flow && on && !preview ? 'url(#cg-arrow)' : undefined}
            />
          );
        })}
        {g.nodes.map((n, i) => {
          if (hidden(i)) return null;
          const p = posOf(i);
          const c = chgOf(n);
          const glow = c != null ? Math.min(1, Math.abs(c) / 4) : 0;
          const dim = selIdx != null && !lit.s.has(i);
          const r = n.r * rk;
          return (
            <g key={n.id} className={`cg-n n-${n.kind} ${i === selIdx ? 'sel' : ''} ${dim ? 'dim' : ''}`} transform={`translate(${p.x},${p.y})`} onPointerDown={(e) => onDown(e, i)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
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
              {i === selIdx && <circle r={r + 6} className="cg-ring" />}
              {showsLabel(n) && (
                <text y={n.kind === 'sector' ? -r - 5 : r + 12} className={`cg-l l-${n.kind}`}>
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
