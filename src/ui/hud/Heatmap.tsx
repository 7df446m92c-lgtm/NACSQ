// 지수 히트맵 (finviz 지도처럼): 산업별로 묶고, 넓이는 시가총액(또는 거래대금), 색은 등락률
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX, type SectorCode } from '../../engine/data/companies';
import type { Quote } from '../../engine/engine';
import { useTheme } from '../toss/prefs';
import { COMMODITIES, commodityQuote, openCommodity } from '../commodity';
import type { EngineView } from '../useEngine';
import { big, pp, price, tone } from '../format';
import { PageTop } from './Nav';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Item {
  key: string;
  v: number;
}

/** 정사각형에 가깝게 나누는 트리맵 (squarified) */
function squarify(items: Item[], r: Rect): (Rect & { key: string })[] {
  const out: (Rect & { key: string })[] = [];
  const total = items.reduce((a, b) => a + b.v, 0);
  if (total <= 0 || r.w <= 0 || r.h <= 0) return out;
  const scale = (r.w * r.h) / total;
  const rest = [...items].sort((a, b) => b.v - a.v).map((it) => ({ ...it, a: it.v * scale }));
  let box = { ...r };
  while (rest.length) {
    const side = Math.min(box.w, box.h);
    const row: typeof rest = [];
    let worst = Infinity;
    while (rest.length) {
      const cand = [...row, rest[0]];
      const s = cand.reduce((a, b) => a + b.a, 0);
      const mx = Math.max(...cand.map((c) => c.a));
      const mn = Math.min(...cand.map((c) => c.a));
      const wr = Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
      if (wr > worst) break;
      worst = wr;
      row.push(rest.shift()!);
    }
    const s = row.reduce((a, b) => a + b.a, 0);
    if (box.w >= box.h) {
      const w = s / box.h;
      let y = box.y;
      for (const it of row) {
        const h = it.a / w;
        out.push({ key: it.key, x: box.x, y, w, h });
        y += h;
      }
      box = { x: box.x + w, y: box.y, w: box.w - w, h: box.h };
    } else {
      const h = s / box.w;
      let x = box.x;
      for (const it of row) {
        const w = it.a / h;
        out.push({ key: it.key, x, y: box.y, w, h });
        x += w;
      }
      box = { x: box.x, y: box.y + h, w: box.w, h: box.h - h };
    }
  }
  return out;
}

/** 한국식: 오르면 빨강, 내리면 파랑. 0 근처는 어두운 남색(밝은 화면은 옅은 회색) */
function colorOf(pct: number, light = false): string {
  const k = Math.max(-1, Math.min(1, pct / 3));
  const base = light ? [229, 232, 235] : [44, 44, 53];
  if (Math.abs(k) < 0.02) return `rgb(${base.join(',')})`;
  const a = Math.abs(k);
  const to = k > 0 ? (light ? [240, 68, 82] : [228, 52, 74]) : light ? [49, 130, 246] : [44, 110, 235];
  const m = (i: number) => Math.round(base[i] + (to[i] - base[i]) * Math.pow(a, 0.75));
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

const sectorOf = (t: string): SectorCode => COMPANIES[TICKER_INDEX[t]].sector;

export function Heatmap({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const light = useTheme()[0] === 'light';
  const [size, setSize] = useState<'cap' | 'value'>('cap');
  const box = useRef<HTMLDivElement>(null);
  const [dim, setDim] = useState({ w: 900, h: 560 });
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setDim({ w: r.width, h: r.width < 600 ? r.width * 1.5 : Math.max(420, Math.min(720, r.width * 0.56)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const val = (q: Quote) => Math.max(1, size === 'cap' ? q.cap : q.value);
  const layout = useMemo(() => {
    const groups = SECTOR_LIST.map((sc) => ({ sc, qs: snap.quotes.filter((q) => sectorOf(q.ticker) === sc) })).filter((g) => g.qs.length);
    const outer = squarify(
      groups.map((g) => ({ key: g.sc, v: g.qs.reduce((a, q) => a + val(q), 0) })),
      { x: 0, y: 0, w: dim.w, h: dim.h },
    );
    return outer.map((o) => {
      const g = groups.find((x) => x.sc === o.key)!;
      const head = o.h > 40 && o.w > 60 ? 16 : 0;
      const pad = 1;
      const cells = squarify(
        g.qs.map((q) => ({ key: q.ticker, v: val(q) })),
        { x: o.x + pad, y: o.y + head + pad, w: o.w - pad * 2, h: o.h - head - pad * 2 },
      );
      return { sector: o, head, cells };
    });
  }, [snap.quotes, dim, size]);

  // 산업별 등락 (시총 가중)
  const sectors = useMemo(
    () =>
      SECTOR_LIST.map((sc) => {
        const qs = snap.quotes.filter((q) => sectorOf(q.ticker) === sc);
        const cap = qs.reduce((a, q) => a + q.cap, 0);
        const chg = cap ? qs.reduce((a, q) => a + q.chgPct * q.cap, 0) / cap : 0;
        const best = [...qs].sort((a, b) => b.chgPct - a.chgPct)[0];
        return { sc, chg, cap, n: qs.length, best };
      })
        .filter((s) => s.n)
        .sort((a, b) => b.chg - a.chg),
    [snap.quotes],
  );

  const hq = hover ? snap.quotes[TICKER_INDEX[hover]] : null;

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="map" title="히트맵" sub={`넓이 = ${size === 'cap' ? '시가총액' : '거래대금'} · 색 = 오늘 등락률 (빨강 상승, 파랑 하락)`} />
      <div className="map-grid">
        <section className="hud-panel map-panel">
          <div className="map-tools">
            <div className="seg">
              <button className={size === 'cap' ? 'on' : ''} onClick={() => setSize('cap')}>
                시가총액
              </button>
              <button className={size === 'value' ? 'on' : ''} onClick={() => setSize('value')}>
                거래대금
              </button>
            </div>
            <div className="legend mono">
              {[-3, -2, -1, 0, 1, 2, 3].map((v) => (
                <span key={v} style={{ background: colorOf(v, light) }}>
                  {v > 0 ? `+${v}` : v}%
                </span>
              ))}
            </div>
          </div>
          <div className="treemap" ref={box} style={{ height: dim.h }}>
            {layout.map(({ sector, head }) => (
              <div key={sector.key} className="tm-sector" style={{ left: sector.x, top: sector.y, width: sector.w, height: sector.h }}>
                {head > 0 && <div className="tm-head">{SECTORS[sector.key as SectorCode]}</div>}
              </div>
            ))}
            {layout.flatMap(({ cells }) =>
              cells.map((c) => {
                const q = snap.quotes[TICKER_INDEX[c.key]];
                const small = c.w < 46 || c.h < 30;
                const fs = Math.max(9, Math.min(26, Math.sqrt(c.w * c.h) / 5.2));
                return (
                  <button
                    key={c.key}
                    className={`tm-cell ${hover === c.key ? 'hov' : ''}`}
                    style={{ left: c.x, top: c.y, width: c.w, height: c.h, background: colorOf(q.chgPct, light), color: light && Math.abs(q.chgPct) < 1.2 ? '#191f28' : '#fff' }}
                    onClick={() => open(c.key)}
                    onMouseEnter={() => setHover(c.key)}
                    onMouseLeave={() => setHover(null)}
                    title={`${c.key} ${pp(q.chgPct)}`}
                  >
                    {!small && (
                      <>
                        <b style={{ fontSize: fs }}>{c.key}</b>
                        <span style={{ fontSize: Math.max(9, fs * 0.6) }}>{pp(q.chgPct)}</span>
                      </>
                    )}
                  </button>
                );
              }),
            )}
            {hq && (
              <div className="tm-tip">
                <b>{COMPANIES[TICKER_INDEX[hq.ticker]].name}</b> <span className="mono">{hq.ticker}</span>
                <div className="mono">
                  {price(hq.price)} <span className={tone(hq.chgPct)}>{pp(hq.chgPct)}</span>
                </div>
                <div className="dim small">
                  시총 {big(hq.cap)} · 거래대금 {big(hq.value)}
                </div>
              </div>
            )}
          </div>
          <div className="map-cm" aria-label="원자재">
            <span className="map-cm-h">원자재</span>
            {COMMODITIES.map((c) => {
              const q = commodityQuote(snap, c.key);
              if (!q) return null;
              return (
                <button key={c.key} style={{ background: colorOf(q.chgPct, light), color: light && Math.abs(q.chgPct) < 1.2 ? '#191f28' : '#fff' }} onClick={() => openCommodity(c.key)}>
                  <b>{c.name}</b>
                  <span className="mono">
                    {price(q.price)} {pp(q.chgPct)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
        <aside className="hud-panel">
          <h3>
            지금 뜨는 산업 <span>시총 가중 등락</span>
          </h3>
          <ol className="rank sector-rank">
            {sectors.map((s, k) => (
              <li key={s.sc} onClick={() => s.best && open(s.best.ticker)}>
                <i>{k + 1}</i> <b>{SECTORS[s.sc]}</b>
                <span className="dim">
                  {s.n}종목 · {big(s.cap)}
                </span>
                <em className={`mono ${tone(s.chg)}`}>{pp(s.chg)}</em>
              </li>
            ))}
          </ol>
          <p className="dim small nux-note">칸을 누르면 종목 화면으로 가요.</p>
        </aside>
      </div>
    </div>
  );
}
