// Chiral Network 탭 (#/chiral): 공급망·기업 관계도를 크게 보고 만져 본다.
// 배치 두 가지: 관계망(힘 배치) / 공급망(원자재 → 상류 → 중류 → 하류 → 최종 고객 열).
import { useMemo, useState } from 'react';
import { ALL_COMPANIES, ALL_INDEX, SECTORS, SECTOR_LIST, TICKER_INDEX } from '../../engine/data/companies';
import { CHAIN_KO, MATERIALS, OUTSIDE, TIERS, TIER_KO } from '../../engine/data/chiral';
import { cmExposure } from '../../engine/futures';
import { listingOf } from '../../engine/listings';
import { STAGE_INFO } from '../../engine/listings/schedule';
import { commodityMoves, commodityQuote, openCommodity } from '../commodity';
import type { EngineView } from '../useEngine';
import { big, pp, price, tone } from '../format';
import { PageTop } from '../hud/Nav';
import { ChiralGraph, FLOW, SECTOR_COLOR, graphOnce, type GEdge, type Layout } from './ChiralGraph';
import './chiral.css';

const TYPE_GROUPS: { k: string; label: string; types: string[] }[] = [
  { k: 'raw', label: '원자재', types: ['raw'] },
  { k: 'supply', label: '부품·소재', types: ['supplier', 'jv'] },
  { k: 'logistics', label: '물류', types: ['logistics'] },
  { k: 'credit', label: '금융', types: ['credit'] },
  { k: 'gov', label: '정부·고객', types: ['gov', 'customer'] },
  { k: 'rival', label: '경쟁·대체', types: ['competition', 'substitution'] },
  { k: 'risk', label: '위기 수요', types: ['risk_demand'] },
  { k: 'sector', label: '업종 묶음', types: ['sector'] },
];

export function ChiralPage({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const g = graphOnce(snap.now);
  const [layout, setLayout] = useState<Layout>('net');
  const [sel, setSel] = useState<string | null>(null);
  const [offTypes, setOffTypes] = useState<Set<string>>(new Set());
  const [hideSec, setHideSec] = useState<Set<string>>(new Set());
  const [labels, setLabels] = useState(true);
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState(0);
  const pick = (id: string) => {
    setSel(id);
    setFocus((f) => f + 1);
  };

  const types = useMemo(() => new Set(TYPE_GROUPS.filter((t) => !offTypes.has(t.k)).flatMap((t) => t.types)), [offTypes]);
  const mats = commodityMoves(snap);
  const toggle = (s: Set<string>, k: string, set: (v: Set<string>) => void) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    set(n);
  };

  // 검색: 티커·이름·원자재·세력
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return g.nodes.filter((n) => n.kind !== 'sector' && (n.id.toLowerCase().includes(t) || n.name.toLowerCase().includes(t))).slice(0, 6);
  }, [q, g]);

  // 연결이 가장 많은 곳 (아무것도 고르지 않았을 때 요약)
  const hubs = useMemo(() => {
    const deg = new Map<number, number>();
    for (const e of g.edges) {
      if (e.type === 'sector') continue;
      deg.set(e.a, (deg.get(e.a) ?? 0) + 1);
      deg.set(e.b, (deg.get(e.b) ?? 0) + 1);
    }
    return [...deg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [g]);

  const nEdges = g.edges.filter((e) => e.type !== 'sector').length;

  return (
    <div className="hud page chiral-page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="chiral" title="카이랄 네트워크" sub={<>공급망·기업 관계도 · 노드 {g.nodes.length - SECTOR_LIST.length}개 · 연결 {nEdges}개</>} />

      <section className="hud-panel cp-board">
        <div className="cp-bar">
          <div className="cp-seg" role="tablist" aria-label="배치">
            <button className={layout === 'net' ? 'on' : ''} onClick={() => setLayout('net')}>
              관계망
            </button>
            <button className={layout === 'chain' ? 'on' : ''} onClick={() => setLayout('chain')}>
              공급망 단계
            </button>
          </div>
          <div className="cp-search">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="종목·원자재 찾기 (예: KUAT, 비브라늄)" aria-label="노드 찾기" />
            {hits.length > 0 && (
              <ul>
                {hits.map((n) => (
                  <li key={n.id}>
                    <button
                      onClick={() => {
                        pick(n.id);
                        setQ('');
                      }}
                    >
                      <b className="mono">{n.kind === 'stock' ? n.id : ''}</b> {n.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <label className="cp-lab">
            <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> 이름
          </label>
        </div>
        <div className="cp-chips" aria-label="연결 종류">
          {TYPE_GROUPS.map((t) => (
            <button key={t.k} className={`chip t-${t.k} ${offTypes.has(t.k) ? 'off' : 'on'}`} onClick={() => toggle(offTypes, t.k, setOffTypes)}>
              <i /> {t.label}
            </button>
          ))}
        </div>
        <div className="cp-chips sec" aria-label="업종">
          {SECTOR_LIST.map((s) => (
            <button key={s} className={`chip ${hideSec.has(s) ? 'off' : 'on'}`} onClick={() => toggle(hideSec, s, setHideSec)}>
              <i style={{ background: SECTOR_COLOR[s] }} /> {SECTORS[s]}
            </button>
          ))}
        </div>

        <div className="cp-main">
          <div className="cp-graph">
            <ChiralGraph now={snap.now} quotes={snap.quotes} mats={mats} layout={layout} sel={sel} onSel={setSel} types={types} hideSectors={hideSec} labels={labels} focus={focus} />
            <div className="cp-legend mono" aria-hidden>
              <span>
                <i className="lg-stock" /> 종목 (크기 = 시총)
              </span>
              {g.nodes.some((n) => n.soon) && (
                <span>
                  <i className="lg-soon" /> 상장 예정
                </span>
              )}
              <span>
                <i className="lg-mat" /> 원자재
              </span>
              <span>
                <i className="lg-out" /> 정부·기구 (비상장)
              </span>
              <span>
                <i className="lg-flow" /> 공급 방향
              </span>
            </div>
          </div>
          <aside className="cp-side">{sel ? <Detail id={sel} eng={eng} setSel={(id) => (id ? pick(id) : setSel(null))} open={open} /> : <Summary hubs={hubs} setSel={pick} eng={eng} />}</aside>
        </div>
      </section>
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

function Summary({ hubs, setSel, eng }: { hubs: [number, number][]; setSel: (id: string) => void; eng: EngineView }) {
  const snap = eng.snap!;
  const g = graphOnce(snap.now);
  const soon = g.nodes.filter((n) => n.soon);
  // 원자재마다 연결된 상장 종목 수
  const users = (id: string) => {
    const i = g.idx.get(id);
    if (i === undefined) return 0;
    const set = new Set<number>();
    for (const e of g.edges) if (e.type !== 'sector' && (e.a === i || e.b === i)) set.add(e.a === i ? e.b : e.a);
    return [...set].filter((k) => g.nodes[k].kind === 'stock' && !g.nodes[k].soon).length;
  };
  return (
    <div className="cp-detail">
      <h4>네트워크 한눈에</h4>
      <p className="dim small">노드를 누르면 그 회사의 위·아래 공급망(2단계)이 밝게 보이고, 오른쪽에 거래 상대가 나옵니다.</p>
      <h5>연결이 가장 많은 곳</h5>
      <ul className="cp-list">
        {hubs.map(([i, d]) => (
          <li key={i}>
            <button onClick={() => setSel(g.nodes[i].id)}>
              <b>{g.nodes[i].kind === 'stock' ? g.nodes[i].id : g.nodes[i].label}</b> <span>{g.nodes[i].kind === 'stock' ? g.nodes[i].name : ''}</span>
              <em className="mono">{d}</em>
            </button>
          </li>
        ))}
      </ul>
      <h5>원자재</h5>
      <ul className="cp-list">
        {MATERIALS.map((m) => {
          const mq = m.quoted ? commodityQuote(snap, m.quoted) : null;
          return (
          <li key={m.id}>
            <button onClick={() => setSel(m.id)}>
              <b>{m.name}</b> <span>{m.origin}</span>
              {mq ? (
                <i className={`mono ${tone(mq.chgPct)}`}>
                  {price(mq.price)} {pp(mq.chgPct)}
                </i>
              ) : (
                <em className="mono">종목 {users(m.id)}곳</em>
              )}
            </button>
          </li>
          );
        })}
      </ul>
      {soon.length > 0 && (
        <>
          <h5>상장 예정</h5>
          <ul className="cp-list">
            {soon.map((n) => (
              <li key={n.id}>
                <button onClick={() => setSel(n.id)}>
                  <b>{n.id}</b> <span>{n.name}</span>
                  <em>{SECTORS[n.sector!]}</em>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Detail({ id, eng, setSel, open }: { id: string; eng: EngineView; setSel: (id: string | null) => void; open: (t: string) => void }) {
  const snap = eng.snap!;
  const g = graphOnce(snap.now);
  const i = g.idx.get(id)!;
  const n = g.nodes[i];
  const c = n.kind === 'stock' ? ALL_COMPANIES[ALL_INDEX[n.id]] : null;
  const ipo = n.soon ? snap.ipos.find((v) => v.ticker === n.id) : undefined;
  const qv = n.kind === 'stock' ? snap.quotes[TICKER_INDEX[n.id]] : null;
  const mat = MATERIALS.find((m) => m.id === id);
  const out = OUTSIDE.find((o) => o.id === id);
  const matQ = mat?.quoted ? commodityQuote(snap, mat.quoted) : null;

  const rel = (pred: (e: GEdge) => boolean, other: (e: GEdge) => number) =>
    g.edges.filter((e) => e.type !== 'sector' && pred(e)).map((e) => ({ e, o: g.nodes[other(e)] }));
  const ups = rel((e) => FLOW.has(e.type) && e.b === i, (e) => e.a);
  const downs = rel((e) => FLOW.has(e.type) && e.a === i, (e) => e.b);
  const sides = rel((e) => !FLOW.has(e.type) && (e.a === i || e.b === i), (e) => (e.a === i ? e.b : e.a));

  const List = ({ title, items }: { title: string; items: { e: GEdge; o: (typeof g.nodes)[number] }[] }) =>
    items.length ? (
      <>
        <h5>
          {title} <span className="dim">{items.length}</span>
        </h5>
        <ul className="cp-list rel">
          {items
            .sort((a, b) => b.e.w - a.e.w)
            .map(({ e, o }, k) => {
              const oq = o.kind === 'stock' ? snap.quotes[TICKER_INDEX[o.id]] : null;
              return (
                <li key={k}>
                  <button onClick={() => setSel(o.id)}>
                    <em className={`ty t-${e.type}`}>{CHAIN_KO[e.type as keyof typeof CHAIN_KO] ?? e.type}</em>
                    <b>{o.kind === 'stock' ? o.id : o.label}</b>
                    <span>{e.label}</span>
                    {o.soon && <i className="dim">상장 예정</i>}
                    {oq && <i className={`mono ${tone(oq.chgPct)}`}>{pp(oq.chgPct)}</i>}
                    <u style={{ width: `${Math.round(e.w * 100)}%` }} aria-hidden />
                  </button>
                </li>
              );
            })}
        </ul>
      </>
    ) : null;

  return (
    <div className="cp-detail">
      <h4>
        <span>
          <i className="dot" style={{ background: n.color }} /> {n.kind === 'stock' ? `${n.id} · ${n.name}` : n.name}
        </span>
        <button onClick={() => setSel(null)} aria-label="닫기">
          ×
        </button>
      </h4>
      <dl className="mono">
        <dt>종류</dt>
        <dd>{{ stock: n.soon ? '상장 예정 회사' : '상장 종목', material: '원자재', outside: '비상장 세력', sector: '업종' }[n.kind]}</dd>
        {n.kind !== 'sector' && (
          <>
            <dt>단계</dt>
            <dd>{TIER_KO[n.tier]}</dd>
          </>
        )}
        {c && (
          <>
            <dt>업종</dt>
            <dd>
              {SECTORS[c.sector]}
              {c.sector2 ? ` · ${SECTORS[c.sector2]}` : ''}
            </dd>
            <dt>주력</dt>
            <dd>{TIERS[c.ticker]?.makes ?? c.role}</dd>
            <dt>원자재</dt>
            <dd>
              비브라늄 {c.vib} · 언옵테늄 {c.uno} · 원유 {oilLevel(c.ticker)}
            </dd>
          </>
        )}
        {ipo && (
          <>
            <dt>상장</dt>
            <dd>
              첫 거래 {kstDay(ipo.stages.find((s) => s.stage === 'cross')!.time)}
              {ipo.stage && <span className="dim"> · 지금 {STAGE_INFO[ipo.stage].name} 단계</span>}
            </dd>
          </>
        )}
        {ipo && (ipo.offer ?? ipo.range) && (
          <>
            <dt>공모가</dt>
            <dd>{ipo.offer ? `${price(ipo.offer)} NUD` : `희망 범위 ${ipo.range![0]}~${ipo.range![1]} NUD`}</dd>
          </>
        )}
        {qv && (
          <>
            <dt>가격</dt>
            <dd>
              {price(qv.price)} <span className={tone(qv.chgPct)}>{pp(qv.chgPct)}</span>
            </dd>
            <dt>시총</dt>
            <dd>{big(qv.cap)}</dd>
          </>
        )}
        {matQ && (
          <>
            <dt>시세</dt>
            <dd>
              {price(matQ.price)} <span className={tone(matQ.chgPct)}>{pp(matQ.chgPct)}</span>
            </dd>
          </>
        )}
        {(mat || out) && (
          <>
            <dt>설명</dt>
            <dd>{mat?.note ?? out?.note}</dd>
          </>
        )}
        {mat && (
          <>
            <dt>산지</dt>
            <dd>{mat.origin}</dd>
            <dt>거래</dt>
            <dd>{mat.market}</dd>
          </>
        )}
      </dl>
      <List title={n.kind === 'material' ? '공급하는 곳' : '받는 곳 (상류 · 공급사)'} items={ups} />
      <List title={n.kind === 'material' ? '쓰는 곳' : '주는 곳 (하류 · 고객)'} items={downs} />
      <List title="경쟁·대체·위기 수요" items={sides} />
      {c && (
        <button className="rg-open" onClick={() => open(c.ticker)}>
          {n.soon ? `${listingOf(c.ticker)!.nick} 상장 정보 보기 →` : `${c.ticker} 종목 화면 열기 →`}
        </button>
      )}
      {mat?.quoted && (
        <button className="rg-open" onClick={() => openCommodity(mat.quoted!)}>
          {mat.name} 차트 보기 →
        </button>
      )}
    </div>
  );
}
