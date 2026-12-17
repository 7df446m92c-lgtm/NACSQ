// 관계 그래프: 종목·업종·원자재·주요 기사·커뮤니티 이용자를 노드로, 관계(경쟁·공급·물류·금융…)와
// 기사 영향, 글 작성을 선으로 잇는다. 힘 시뮬레이션은 시드 고정이라 열 때마다 같은 모양.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX } from '../../engine/data/companies';
import { RELATIONS, type RelType } from '../../engine/data/world';
import type { Quote } from '../../engine/engine';
import type { NewsItem, Post } from '../../engine/types';
import { big, pp, price, tone } from '../format';

type Kind = 'stock' | 'sector' | 'commodity' | 'news' | 'user';
interface Node {
  id: string;
  kind: Kind;
  label: string;
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
}
interface Edge {
  a: number;
  b: number;
  kind: RelType | 'sector' | 'impact' | 'post' | 'commodity';
}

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
const KIND_COLOR: Record<Kind, string> = { stock: '#ff8a3d', sector: '#8b7fff', commodity: '#f5b83d', news: '#ff5d6c', user: '#6a5a8c' };
const REL_KO: Record<string, string> = {
  competition: '경쟁',
  supplier: '공급',
  logistics: '물류',
  credit: '금융',
  substitution: '대체',
  customer: '고객',
  risk_demand: '위기 수요',
  sector: '업종',
  impact: '기사 영향',
  post: '토론',
  commodity: '원자재 노출',
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export function RelGraph({ quotes, news, posts, open }: { quotes: Quote[]; news: NewsItem[]; posts: Post[]; open: (t: string) => void }) {
  const W = 900;
  const H = 520;
  const [sel, setSel] = useState<number | null>(null);
  const [labels, setLabels] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  // 화면 이동·확대 (k = 배율) 와 끌어서 옮긴 노드 위치
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const drag = useRef<{ mode: 'pan' | 'node'; i?: number; sx: number; sy: number; vx: number; vy: number; dist: number } | null>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  // 두 손가락: 시작 때 두 손가락 사이 거리·가운데(그래프 좌표)와 화면 상태
  const pinch = useRef<{ d: number; wx: number; wy: number; k: number } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const lastTap = useRef(0);

  /** 화면 좌표 → SVG viewBox 좌표 */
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
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 그래프에 넣을 기사·글 (분 단위로만 다시 만든다)
  const hotNews = useMemo(() => news.filter((n) => n.importance >= 2 && Object.keys(n.impact).length).slice(0, 8), [news.length && news[0]?.id]);
  const hotPosts = useMemo(() => posts.filter((p) => p.ticker).slice(0, 70), [posts.length && posts[0]?.id]);

  const graph = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    const idx = new Map<string, number>();
    const add = (id: string, kind: Kind, label: string, r: number, color: string) => {
      const a = hash(id) * Math.PI * 2;
      const d = kind === 'sector' ? 120 : kind === 'user' ? 300 : 200 + hash(id + 'd') * 80;
      idx.set(id, nodes.length);
      nodes.push({ id, kind, label, r, color, x: W / 2 + Math.cos(a) * d, y: H / 2 + Math.sin(a) * d * 0.6, vx: 0, vy: 0 });
      return nodes.length - 1;
    };
    SECTOR_LIST.forEach((s) => add(`sec:${s}`, 'sector', SECTORS[s], 7, SECTOR_COLOR[s]));
    const maxCap = Math.max(...COMPANIES.map((c) => c.capT));
    COMPANIES.forEach((c) => {
      const i = add(c.ticker, 'stock', c.ticker, 6 + Math.sqrt(c.capT / maxCap) * 12, SECTOR_COLOR[c.sector] ?? '#ff8a3d');
      const s = idx.get(`sec:${c.sector}`);
      if (s != null) edges.push({ a: i, b: s, kind: 'sector' });
    });
    const vib = add('VIB', 'commodity', 'VIB', 9, '#f5b83d');
    const uno = add('UNO', 'commodity', 'UNO', 9, '#f5b83d');
    COMPANIES.forEach((c) => {
      if (c.vib === '생산' || c.vib === '높음') edges.push({ a: idx.get(c.ticker)!, b: vib, kind: 'commodity' });
      if (c.uno === '생산' || c.uno === '높음') edges.push({ a: idx.get(c.ticker)!, b: uno, kind: 'commodity' });
    });
    RELATIONS.forEach((r) => {
      const a = idx.get(r.from);
      const b = idx.get(r.to);
      if (a != null && b != null) edges.push({ a, b, kind: r.type });
    });
    hotNews.forEach((n) => {
      const i = add(`news:${n.id}`, 'news', n.headline.length > 18 ? n.headline.slice(0, 18) + '…' : n.headline, 4.5, KIND_COLOR.news);
      Object.keys(n.impact)
        .slice(0, 4)
        .forEach((t) => idx.has(t) && edges.push({ a: i, b: idx.get(t)!, kind: 'impact' }));
    });
    hotPosts.forEach((p) => {
      const id = `user:${p.author}`;
      const i = idx.get(id) ?? add(id, 'user', p.author, 2.2, KIND_COLOR.user);
      if (p.ticker && idx.has(p.ticker)) edges.push({ a: i, b: idx.get(p.ticker)!, kind: 'post' });
    });
    // 힘 시뮬레이션
    for (let it = 0; it < 260; it++) {
      const k = 1 - it / 260;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          let d2 = dx * dx + dy * dy;
          if (d2 < 1) {
            dx = 1;
            dy = 0;
            d2 = 1;
          }
          const minD = a.r + b.r + 14;
          const f = (a.kind === 'user' || b.kind === 'user' ? 260 : 3200) / d2 + (d2 < minD * minD ? 0.6 : 0);
          const d = Math.sqrt(d2);
          a.vx += (dx / d) * f;
          a.vy += (dy / d) * f;
          b.vx -= (dx / d) * f;
          b.vy -= (dy / d) * f;
        }
      }
      for (const e of edges) {
        const a = nodes[e.a];
        const b = nodes[e.b];
        const L = e.kind === 'sector' ? 70 : e.kind === 'post' ? 46 : e.kind === 'impact' ? 80 : 110;
        const s = e.kind === 'sector' ? 0.02 : e.kind === 'post' ? 0.03 : 0.008;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        const f = (d - L) * s;
        a.vx += (dx / d) * f;
        a.vy += (dy / d) * f;
        b.vx -= (dx / d) * f;
        b.vy -= (dy / d) * f;
      }
      for (const n of nodes) {
        n.vx += (W / 2 - n.x) * 0.0016;
        n.vy += (H / 2 - n.y) * 0.004;
        n.x += n.vx * k;
        n.y += n.vy * k;
        n.vx *= 0.55;
        n.vy *= 0.55;
        n.x = Math.max(16, Math.min(W - 16, n.x));
        n.y = Math.max(16, Math.min(H - 16, n.y));
      }
    }
    return { nodes, edges, idx };
  }, [hotNews, hotPosts]);

  // 확대해도 글자 크기는 그대로, 노드는 조금만 커지게 위치만 변환한다
  const posOf = (n: Node) => {
    const p = moved[n.id] ?? n;
    return { x: p.x * view.k + view.x, y: p.y * view.k + view.y };
  };
  const rk = Math.sqrt(view.k);

  /** 두 손가락 시작: 가운데 점이 손가락을 따라오도록 그 점의 그래프 좌표를 기억한다 */
  const startPinch = () => {
    const [p1, p2] = [...pts.current.values()];
    const v = viewRef.current;
    const c = toSvg((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
    pinch.current = { d: Math.max(1, Math.hypot(p1.x - p2.x, p1.y - p2.y)), wx: (c.x - v.x) / v.k, wy: (c.y - v.y) / v.k, k: v.k };
    drag.current = null;
  };
  /** 한 손가락으로 화면 옮기기 시작 */
  const startPan = (cx: number, cy: number) => {
    const p = toSvg(cx, cy);
    const v = viewRef.current;
    drag.current = { mode: 'pan', sx: p.x, sy: p.y, vx: v.x, vy: v.y, dist: 0 };
  };

  const onDown = (e: React.PointerEvent, i?: number) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size >= 2) {
      startPinch();
      return;
    }
    // 빈 곳을 두 번 누르면 처음 모양으로
    if (i == null) {
      const t = performance.now();
      if (t - lastTap.current < 320) {
        lastTap.current = 0;
        reset();
        return;
      }
      lastTap.current = t;
    }
    if (i == null) startPan(e.clientX, e.clientY);
    else drag.current = { mode: 'node', i, sx: e.clientX, sy: e.clientY, vx: 0, vy: 0, dist: 0 };
  };
  const onMove = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pc = pinch.current;
    if (pc && pts.current.size >= 2) {
      // 두 손가락: 벌리면 확대, 모으면 축소, 같이 움직이면 이동
      const [p1, p2] = [...pts.current.values()];
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const c = toSvg((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      const k = Math.min(6, Math.max(0.5, (pc.k * d) / pc.d));
      setView({ k, x: c.x - pc.wx * k, y: c.y - pc.wy * k });
      return;
    }
    const g = drag.current;
    if (!g) return;
    if (g.mode === 'pan') {
      const p = toSvg(e.clientX, e.clientY);
      const dx = p.x - g.sx;
      const dy = p.y - g.sy;
      g.dist = Math.max(g.dist, Math.hypot(dx, dy));
      if (g.dist > 3) lastTap.current = 0;
      setView((v) => ({ ...v, x: g.vx + dx, y: g.vy + dy }));
    } else if (g.i != null) {
      g.dist = Math.max(g.dist, Math.hypot(e.clientX - g.sx, e.clientY - g.sy));
      const p = toSvg(e.clientX, e.clientY);
      const n = graph.nodes[g.i];
      const v = viewRef.current;
      setMoved((m) => ({ ...m, [n.id]: { x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k } }));
    }
  };
  const onUp = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    const g = drag.current;
    if (pinch.current) {
      if (pts.current.size < 2) pinch.current = null;
      // 한 손가락만 뗐으면 남은 손가락으로 이어서 옮긴다 (화면이 튀지 않게)
      if (pts.current.size === 1) {
        const [p] = [...pts.current.values()];
        startPan(p.x, p.y);
        lastTap.current = 0;
      } else drag.current = null;
      return;
    }
    drag.current = null;
    if (g?.mode === 'node' && g.i != null && g.dist < 5) setSel(g.i);
  };
  const reset = () => {
    setView({ x: 0, y: 0, k: 1 });
    setMoved({});
  };

  // 선택: 처음엔 시가총액 1위
  useEffect(() => {
    if (sel == null || sel >= graph.nodes.length) {
      const top = [...quotes].sort((a, b) => b.cap - a.cap)[0];
      setSel(graph.idx.get(top?.ticker ?? '') ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph]);

  const nb = useMemo(() => {
    const s = new Set<number>();
    if (sel != null) for (const e of graph.edges) if (e.a === sel || e.b === sel) s.add(e.a === sel ? e.b : e.a);
    return s;
  }, [sel, graph]);

  const node = sel != null ? graph.nodes[sel] : null;
  const q = node?.kind === 'stock' ? quotes[TICKER_INDEX[node.id]] : null;
  const rels = sel != null ? graph.edges.filter((e) => (e.a === sel || e.b === sel) && e.kind !== 'post') : [];
  const newsOf = node?.kind === 'news' ? hotNews.find((n) => `news:${n.id}` === node.id) : null;
  const nUsers = sel != null ? graph.edges.filter((e) => e.kind === 'post' && (e.a === sel || e.b === sel)).length : 0;

  return (
    <div className="rg" ref={box}>
      <div className="rg-bar mono">
        <b>관계 그래프</b>
        <span>{graph.nodes.length} 노드</span>
        <span>{graph.edges.length} 연결</span>
        <span>{SECTOR_LIST.length} 업종</span>
        <label>
          <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> 이름 표시
        </label>
      </div>
      <div className="rg-zoom mono" aria-hidden>
        {view.k !== 1 || Object.keys(moved).length ? <span>{Math.round(view.k * 100)}% · 빈 곳 두 번 눌러 원래대로</span> : <span>휠·두 손가락으로 확대 · 끌어서 이동</span>}
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className={`rg-svg ${drag.current?.mode === 'pan' ? 'panning' : ''}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={(e) => onDown(e)}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {graph.edges.map((e, k) => {
          const a = posOf(graph.nodes[e.a]);
          const b = posOf(graph.nodes[e.b]);
          const on = sel != null && (e.a === sel || e.b === sel);
          return <line key={k} className={`rg-e e-${e.kind} ${on ? 'on' : ''}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        })}
        {graph.nodes.map((n, i) => {
          const qq = n.kind === 'stock' ? quotes[TICKER_INDEX[n.id]] : null;
          const glow = qq ? Math.min(1, Math.abs(qq.chgPct) / 4) : 0;
          const dim = sel != null && i !== sel && !nb.has(i) && n.kind !== 'sector';
          return (
            <g
              key={n.id}
              className={`rg-n n-${n.kind} ${i === sel ? 'sel' : ''} ${dim ? 'dim' : ''}`}
              transform={`translate(${posOf(n).x},${posOf(n).y})`}
              onPointerDown={(e) => onDown(e, i)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              {qq && glow > 0.2 && <circle r={n.r * rk + 6 * glow} className={`rg-halo ${tone(qq.chgPct)}`} />}
              <circle r={n.r * rk} fill={n.color} stroke={n.color} />
              {i === sel && <circle r={n.r * rk + 5} className="rg-ring" />}
              {labels && (n.kind === 'stock' || n.kind === 'sector' || n.kind === 'commodity' || (n.kind === 'news' && (i === sel || nb.has(i)))) && (
                <text y={n.kind === 'sector' ? -n.r * rk - 5 : n.r * rk + 12} className={`rg-l l-${n.kind}`}>
                  {n.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="rg-legend mono">
        <b>ENTITY TYPES</b>
        {SECTOR_LIST.map((s) => (
          <span key={s}>
            <i style={{ background: SECTOR_COLOR[s] }} />
            {SECTORS[s]}
          </span>
        ))}
        <span>
          <i style={{ background: KIND_COLOR.commodity }} />
          원자재
        </span>
        <span>
          <i style={{ background: KIND_COLOR.news }} />
          주요 기사
        </span>
        <span>
          <i style={{ background: KIND_COLOR.user }} />
          커뮤니티 이용자
        </span>
      </div>
      {node && (
        <div className="rg-detail">
          <h4>
            노드 정보 <button onClick={() => setSel(null)} aria-label="닫기">×</button>
          </h4>
          <dl className="mono">
            <dt>이름</dt>
            <dd>{node.kind === 'stock' ? COMPANIES[TICKER_INDEX[node.id]].name : newsOf ? newsOf.headline : node.label}</dd>
            <dt>종류</dt>
            <dd>
              <i className="dot" style={{ background: node.color }} /> {{ stock: '종목', sector: '업종', commodity: '원자재', news: '기사', user: '이용자' }[node.kind]}
            </dd>
            {q && (
              <>
                <dt>가격</dt>
                <dd>
                  {price(q.price)} <span className={tone(q.chgPct)}>{pp(q.chgPct)}</span>
                </dd>
                <dt>시총</dt>
                <dd>{big(q.cap)}</dd>
                <dt>거래대금</dt>
                <dd>{big(q.value)}</dd>
              </>
            )}
            <dt>연결</dt>
            <dd>
              {rels.length}개{nUsers ? ` · 토론 ${nUsers}명` : ''}
            </dd>
          </dl>
          <div className="rg-rels">
            {rels.slice(0, 7).map((e, k) => {
              const o = graph.nodes[e.a === sel ? e.b : e.a];
              return (
                <button key={k} onClick={() => setSel(e.a === sel ? e.b : e.a)}>
                  <em>{REL_KO[e.kind]}</em> {o.kind === 'stock' ? o.id : o.label}
                </button>
              );
            })}
          </div>
          {q && (
            <button className="rg-open" onClick={() => open(node.id)}>
              {node.id} 종목 화면 열기 →
            </button>
          )}
        </div>
      )}
    </div>
  );
}
