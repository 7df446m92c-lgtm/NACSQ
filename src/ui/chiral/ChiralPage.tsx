// 카이랄 네트워크 탭 (#/chiral): 고른 회사를 가운데 놓고 위에 공급사, 아래에 고객, 양옆에 경쟁사를 보여 준다.
// 관계도의 노드를 누르면 그곳이 가운데로 온다.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ALL_COMPANIES, ALL_INDEX, SECTORS, SECTOR_LIST, TICKER_INDEX } from '../../engine/data/companies';
import { CHAIN_KO, MATERIALS, OUTSIDE, TIERS, TIER_KO } from '../../engine/data/chiral';
import { shortName } from '../../engine/data/nicknames';
import { cmExposure } from '../../engine/futures';
import { listingOf } from '../../engine/listings';
import { VENUES } from '../../engine/listings/venues';
import { STAGE_INFO } from '../../engine/listings/schedule';
import { commodityQuote, openCommodity } from '../commodity';
import type { Snapshot } from '../../engine/engine';
import type { EngineView } from '../useEngine';
import { big, pp, price, tone } from '../format';
import { PageTop } from '../hud/Nav';
import { graphOnce, type GNode } from './graph';
import { NodeIcon } from './NodeIcon';
import { relationsOf, type Relation, type Side } from './relations';
import './focus.css';

const SIDES: { k: Side; label: string; none: string }[] = [
  { k: 'in', label: '공급사', none: '공급사가 없어요' },
  { k: 'out', label: '고객', none: '고객이 없어요' },
  { k: 'rival', label: '경쟁', none: '경쟁 상대가 없어요' },
];
/** 목록에 처음 보이는 줄 수 (폰 / PC) */
const listSize = () => (matchMedia('(max-width: 900px)').matches ? 5 : 10);

const nick = (n: GNode) => (n.kind === 'stock' ? shortName(n.id, n.name) : n.label);
const firstSide = (r: Record<Side, Relation[]>): Side => SIDES.find((s) => r[s.k].length)?.k ?? 'in';

/** 시세가 있으면 가격과 등락 */
function quoteOf(snap: Snapshot, n: GNode): { price: number; chgPct: number } | null {
  if (n.kind === 'stock') return snap.quotes[TICKER_INDEX[n.id]] ?? null;
  const m = MATERIALS.find((x) => x.id === n.id);
  return m?.quoted ? commodityQuote(snap, m.quoted) : null;
}

function Change({ snap, n }: { snap: Snapshot; n: GNode }) {
  const q = quoteOf(snap, n);
  if (q) return <span className={`cf-chg tnum ${tone(q.chgPct)}`}>{pp(q.chgPct)}</span>;
  return <span className="cf-chg none">{n.soon ? '상장 예정' : n.kind === 'material' ? '원자재' : '비상장'}</span>;
}

export function ChiralPage({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const g = graphOnce(snap.now);

  // 연결된 곳이 많은 순서
  const hubs = useMemo(() => {
    const count = (n: GNode) => Object.values(relationsOf(g, n.id)).reduce((s, l) => s + l.length, 0);
    return g.nodes
      .filter((n) => n.kind === 'stock')
      .map((n) => ({ n, c: count(n) }))
      .sort((a, b) => b.c - a.c)
      .map((x) => x.n);
  }, [g]);

  // 지나온 곳. 맨 끝이 지금 가운데에 있는 곳
  const [trail, setTrail] = useState<string[]>([]);
  const sel = trail.length ? trail[trail.length - 1] : hubs[0].id;
  const prev = trail.length > 1 ? trail[trail.length - 2] : null;
  const node = g.nodes[g.idx.get(sel)!];
  const rel = useMemo(() => relationsOf(g, sel), [g, sel]);
  const [side, setSide] = useState<Side>(() => firstSide(rel));
  const [all, setAll] = useState(false);
  const [few] = useState(listSize);
  const listRef = useRef<HTMLElement>(null);

  const show = (next: string[]) => {
    setTrail(next);
    setSide(firstSide(relationsOf(g, next[next.length - 1])));
    setAll(false);
  };
  const pick = (id: string) => {
    if (id !== sel) show([...(trail.length ? trail : [sel]), id].slice(-20));
  };
  const more = (k: Side) => {
    setSide(k);
    setAll(true);
    listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const list = rel[side];
  const nEdges = g.edges.filter((e) => e.type !== 'sector').length;
  const quick = [...g.nodes.filter((n) => n.soon), ...hubs.filter((n) => !n.soon).slice(0, 8), ...g.nodes.filter((n) => n.kind === 'material')];

  return (
    <div className="hud page chiral-page">
      <div className="hud-bg" aria-hidden />
      <PageTop
        page="chiral"
        title="카이랄 네트워크"
        sub={
          <>
            누른 회사가 가운데로 와요 · {g.nodes.length - SECTOR_LIST.length}곳, 연결 {nEdges}개
          </>
        }
      />
      <div className="cf-top">
        <Search nodes={g.nodes} pick={pick} />
        <div className="cf-quick" aria-label="바로 보기">
          {quick.map((n) => (
            <button key={n.id} className={n.id === sel ? 'on' : ''} aria-pressed={n.id === sel} onClick={() => pick(n.id)}>
              <NodeIcon node={n} size={22} /> {nick(n)}
            </button>
          ))}
        </div>
      </div>

      <div className="cf-main">
        <section className="cf-card cf-map" aria-label="관계도">
          {prev && (
            <button className="cf-back" onClick={() => show(trail.slice(0, -1))}>
              <svg width="8" height="14" viewBox="0 0 8 14" aria-hidden>
                <path d="M7 1 1 7l6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {nick(g.nodes[g.idx.get(prev)!])}
            </button>
          )}
          <FocusGraph node={node} rel={rel} snap={snap} pick={pick} more={more} />
        </section>

        <section className="cf-card cf-links" ref={listRef}>
          <header>
            <h2>{node.name}</h2>
            <Change snap={snap} n={node} />
          </header>
          <div className="cf-seg" aria-label="관계 종류">
            {SIDES.map((s) => (
              <button
                key={s.k}
                className={`s-${s.k} ${side === s.k ? 'on' : ''}`}
                aria-pressed={side === s.k}
                onClick={() => {
                  setSide(s.k);
                  setAll(false);
                }}
              >
                {s.label} {rel[s.k].length}
              </button>
            ))}
          </div>
          {list.length === 0 && <p className="cf-none">{SIDES.find((s) => s.k === side)!.none}</p>}
          <ul className="cf-list">
            {(all ? list : list.slice(0, few)).map((r) => (
              <li key={r.node.id}>
                <button onClick={() => pick(r.node.id)}>
                  <NodeIcon node={r.node} size={44} />
                  <span className="cf-row">
                    <b>{r.node.name}</b>
                    <span>
                      {side === 'rival' && `${r.types.map((t) => CHAIN_KO[t]).join('·')} · `}
                      {r.labels.join(', ')}
                    </span>
                  </span>
                  <Change snap={snap} n={r.node} />
                </button>
              </li>
            ))}
          </ul>
          {!all && list.length > few && (
            <button className="cf-more" onClick={() => setAll(true)}>
              {list.length - few}곳 더 보기
            </button>
          )}
        </section>

        <Info node={node} snap={snap} open={open} />
      </div>
    </div>
  );
}

/** 티커·이름·약칭으로 찾기 */
function Search({ nodes, pick }: { nodes: GNode[]; pick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const hits = t ? nodes.filter((n) => n.kind !== 'sector' && [n.id, n.name, nick(n)].some((s) => s.toLowerCase().includes(t))).slice(0, 6) : [];
  const go = (id: string) => {
    pick(id);
    setQ('');
  };
  return (
    <form
      className="cf-search"
      onSubmit={(e) => {
        e.preventDefault();
        if (hits[0]) go(hits[0].id);
      }}
    >
      <label>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
          <circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12.3 12.3 16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="회사나 원자재 찾기" aria-label="회사나 원자재 찾기" />
      </label>
      {t && (
        <ul>
          {hits.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => go(n.id)}>
                <NodeIcon node={n} size={32} /> {n.name}
              </button>
            </li>
          ))}
          {hits.length === 0 && <li className="cf-none">찾는 곳이 없어요</li>}
        </ul>
      )}
    </form>
  );
}

const ROW_Y = 56;
const MID_Y = 230;
const LOW_Y = 398;
const GRAPH_H = 492;

/** 가운데 회사와 비중이 큰 상대들. 자리가 모자라면 나머지는 "+n"으로 묶는다 */
function FocusGraph({ node, rel, snap, pick, more }: { node: GNode; rel: Record<Side, Relation[]>; snap: Snapshot; pick: (id: string) => void; more: (k: Side) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(350);
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => setW(el.clientWidth || 350);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cx = w / 2;
  const slots = Math.min(7, Math.max(4, Math.floor(w / 66)));
  const lines: ReactNode[] = [];
  const spots: ReactNode[] = [];
  const spot = (key: string, x: number, y: number, icon: ReactNode, label: string, onClick: () => void, aria: string, cls = '') =>
    spots.push(
      <button key={key} className={`cf-node ${cls}`} style={{ left: x, top: y }} onClick={onClick} aria-label={aria}>
        {icon}
        <span>{label}</span>
      </button>,
    );

  (['in', 'out'] as const).forEach((k) => {
    const items = rel[k];
    const over = items.length > slots;
    const shown = items.slice(0, over ? slots - 1 : slots);
    const n = shown.length + (over ? 1 : 0);
    const gap = Math.min(92, w / Math.max(1, n));
    const y = k === 'in' ? ROW_Y : LOW_Y;
    const at = (i: number) => cx + (i - (n - 1) / 2) * gap;
    const curve = (x: number) => {
      const y1 = k === 'in' ? y + 46 : y - 28;
      const y2 = k === 'in' ? MID_Y - 40 : MID_Y + 86;
      const m = (y1 + y2) / 2;
      return `M${x} ${y1}C${x} ${m} ${cx} ${m} ${cx} ${y2}`;
    };
    shown.forEach((r, i) => {
      lines.push(<path key={`${k}${r.node.id}`} className={`l-${k}`} d={curve(at(i))} strokeWidth={1.5 + r.w * 3} />);
      spot(`${k}${r.node.id}`, at(i), y, <NodeIcon node={r.node} size={48} />, nick(r.node), () => pick(r.node.id), `${r.node.name}, ${r.labels.join(', ')}`);
    });
    if (over) {
      const rest = items.length - shown.length;
      lines.push(<path key={`${k}+`} className="l-rest" d={curve(at(n - 1))} strokeWidth={1.5} />);
      spot(`${k}+`, at(n - 1), y, <i className="cf-plus tnum">+{rest}</i>, '더 보기', () => more(k), `${SIDES.find((s) => s.k === k)!.label} ${rest}곳 더 보기`);
    }
  });
  rel.rival.slice(0, 2).forEach((r, i) => {
    const x = i ? cx + Math.min(cx - 34, 190) : cx - Math.min(cx - 34, 190);
    const d = i ? 1 : -1;
    lines.push(<path key={`r${r.node.id}`} className="l-rival" d={`M${cx + d * 44} ${MID_Y}L${x - d * 26} ${MID_Y}`} strokeWidth={1.5} />);
    spot(`r${r.node.id}`, x, MID_Y, <NodeIcon node={r.node} size={40} />, nick(r.node), () => pick(r.node.id), `${r.node.name}, ${r.labels.join(', ')}`, 'side');
  });

  const cap = (k: 'in' | 'out') => {
    const s = SIDES.find((x) => x.k === k)!;
    return rel[k].length ? `${s.label} ${rel[k].length}` : s.none;
  };
  return (
    <div className="cf-graph" ref={ref} style={{ height: GRAPH_H }}>
      <svg width={w} height={GRAPH_H} aria-hidden>
        {lines}
      </svg>
      <div className="cf-cap" style={{ top: 0 }}>
        {cap('in')}
      </div>
      {spots}
      <div className="cf-center" style={{ top: MID_Y }}>
        <NodeIcon node={node} size={72} />
        <b>{node.name.length > 14 ? nick(node) : node.name}</b>
        <Change snap={snap} n={node} />
      </div>
      <div className="cf-cap" style={{ top: GRAPH_H - 24 }}>
        {cap('out')}
      </div>
    </div>
  );
}

/** 원유 의존도: 유가가 움직일 때 실적이 얼마나 영향을 받는가 (비브라늄·언옵테늄과 같은 세 단계) */
function oilLevel(ticker: string): string {
  const x = Math.abs(cmExposure(ALL_INDEX[ticker]).CL ?? 0);
  return x >= 0.1 ? '높음' : x >= 0.05 ? '중간' : '낮음';
}

function kstDay(t: number): string {
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

/** 고른 곳의 기본 정보 */
function Info({ node: n, snap, open }: { node: GNode; snap: Snapshot; open: (t: string) => void }) {
  const c = n.kind === 'stock' ? ALL_COMPANIES[ALL_INDEX[n.id]] : null;
  const ipo = n.soon ? snap.ipos.find((v) => v.ticker === n.id) : undefined;
  const qv = n.kind === 'stock' ? snap.quotes[TICKER_INDEX[n.id]] : null;
  const mat = MATERIALS.find((m) => m.id === n.id);
  const out = OUTSIDE.find((o) => o.id === n.id);
  const q = quoteOf(snap, n);

  const rows: [string, ReactNode][] = [];
  if (q) rows.push(['가격', price(q.price)]);
  if (qv) rows.push(['시가총액', big(qv.cap)]);
  if (ipo) {
    rows.push(['상장', `첫 거래 ${kstDay(ipo.stages.find((s) => s.stage === 'cross')!.time)}${ipo.stage ? ` · 지금 ${STAGE_INFO[ipo.stage].name} 단계` : ''}`]);
    if (ipo.move) rows.push([`${VENUES[ipo.move.venue].short} 종가`, `${price(ipo.move.close)} NUD`]);
    if (ipo.offer) rows.push(['공모가', `${price(ipo.offer)} NUD`]);
    else if (ipo.range) rows.push(['공모가', `희망 범위 ${ipo.range[0]}~${ipo.range[1]} NUD`]);
  }
  if (c) {
    rows.push(['업종', `${SECTORS[c.sector]}${c.sector2 ? ` · ${SECTORS[c.sector2]}` : ''}`]);
    rows.push(['주력', TIERS[c.ticker]?.makes ?? c.role]);
  }
  rows.push(['단계', TIER_KO[n.tier]]);
  if (c) rows.push(['원자재 의존', `비브라늄 ${c.vib} · 언옵테늄 ${c.uno} · 원유 ${oilLevel(c.ticker)}`]);
  if (mat) rows.push(['산지', mat.origin], ['거래', mat.market]);
  if (mat || out) rows.push(['설명', mat?.note ?? out?.note]);

  return (
    <section className="cf-card cf-info">
      <h2>기본 정보</h2>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="tnum">{v}</dd>
          </div>
        ))}
      </dl>
      {c && (
        <button className="cf-open" onClick={() => open(c.ticker)}>
          {n.soon ? `${listingOf(c.ticker)!.nick} 상장 정보 보기` : `${nick(n)} 종목 화면 보기`}
        </button>
      )}
      {mat?.quoted && (
        <button className="cf-open" onClick={() => openCommodity(mat.quoted!)}>
          {mat.name} 차트 보기
        </button>
      )}
    </section>
  );
}
