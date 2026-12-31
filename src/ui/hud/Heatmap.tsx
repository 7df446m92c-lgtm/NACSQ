// 지수 히트맵 (finviz 지도처럼): 산업별로 묶고, 넓이는 시가총액(또는 거래대금), 색은 고른 기간의 등락률.
// 두 손가락으로 벌리거나 마우스 휠을 굴리면 확대된다. 칸이 커지면 작은 종목도 티커 → 등락률 순으로 글자가 나타난다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX, type SectorCode } from '../../engine/data/companies';
import type { MapPeriod, Quote } from '../../engine/engine';
import { useTheme, useUpDown, type UpDown } from '../toss/prefs';
import { COMMODITIES, commodityQuote, openCommodity } from '../commodity';
import type { EngineView } from '../useEngine';
import { big, pp, price, tone } from '../format';
import { useKept } from '../kept';
import { PageTop } from './Nav';
import { PERIODS, capChange, chgFrom, fullOf, usePeriodBases } from './mapPeriod';
import { MAX_ZOOM, useZoom } from './useZoom';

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

/** 한국식은 오르면 빨강·내리면 파랑, 미국식은 오르면 초록·내리면 빨강. 0 근처는 어두운 남색(밝은 화면은 옅은 회색). full = 색이 가장 진해지는 등락률 */
export function colorOf(pct: number, light = false, ud: UpDown = 'kr', full = 3): string {
  const k = Math.max(-1, Math.min(1, pct / full));
  const base = light ? [229, 232, 235] : [44, 44, 53];
  if (Math.abs(k) < 0.02) return `rgb(${base.join(',')})`;
  const a = Math.abs(k);
  const red = light ? [240, 68, 82] : [228, 52, 74];
  const blue = light ? [49, 130, 246] : [44, 110, 235];
  const green = light ? [18, 161, 100] : [22, 150, 92];
  const to = ud === 'us' ? (k > 0 ? green : red) : k > 0 ? red : blue;
  const m = (i: number) => Math.round(base[i] + (to[i] - base[i]) * Math.pow(a, 0.75));
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

/** 칸 위 글자색: 밝은 화면의 옅은 칸에서는 검정, 진한 칸에서는 흰색 */
export const inkOf = (pct: number, light: boolean, full = 3) => (light && Math.abs(pct) < (full * 2) / 3 ? '#191f28' : '#fff');

/** 업종 사이 간격과 종목 칸 사이 간격 (px) */
const SECTOR_GAP = 10;
const CELL_GAP = 3;

/** 바깥쪽 여백 없이 칸 사이에만 간격이 생기게, 사방을 반씩 줄인다 */
const inset = <T extends Rect>(r: T, d: number): T => ({ ...r, x: r.x + d, y: r.y + d, w: Math.max(0, r.w - d * 2), h: Math.max(0, r.h - d * 2) });

/** 업종 이름 줄의 높이. 칸이 작으면 이름을 뺀다 */
const headOf = (o: Rect) => (o.h > 44 && o.w > 56 ? 22 : 0);

/** 손가락으로 쓰는 화면인지 (안내 글만 바꾼다) */
const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

const sectorOf = (t: string): SectorCode => COMPANIES[TICKER_INDEX[t]].sector;

export function Heatmap({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const light = useTheme()[0] === 'light';
  const ud = useUpDown()[0];
  const [size, setSize] = useKept<'cap' | 'value'>('map.size', 'cap');
  const [period, setPeriod] = useKept<MapPeriod>('map.period', '1d');
  const bases = usePeriodBases(eng.request, snap);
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

  const { z, to, onClickCapture } = useZoom('map.zoom', box, dim, SECTOR_GAP / 2);

  const today = snap.session === 'closed' ? '마지막 거래일' : '오늘';
  // 1일은 다른 화면과 같은 전일 대비 등락률을 그대로 쓴다
  const pb = period === '1d' ? null : bases?.[period];
  const chgOf = (q: Quote): number | null => (period === '1d' ? q.chgPct : chgFrom(q.price, pb?.base[q.ticker]));
  const full = fullOf(pb?.days ?? 1);
  const label = PERIODS.find((p) => p.k === period)!.label;
  const when = period === '1d' ? today : period === 'ytd' ? '올해' : label;
  const since = pb ? ` · ${pb.day.replaceAll('-', '.')} 종가와 비교` : '';
  const val = (q: Quote) => Math.max(1, size === 'cap' ? q.cap : q.value);
  const layout = useMemo(() => {
    const groups = SECTOR_LIST.map((sc) => ({ sc, qs: snap.quotes.filter((q) => sectorOf(q.ticker) === sc) })).filter((g) => g.qs.length);
    const outer = squarify(
      groups.map((g) => ({ key: g.sc, v: g.qs.reduce((a, q) => a + val(q), 0) })),
      { x: -SECTOR_GAP / 2, y: -SECTOR_GAP / 2, w: dim.w + SECTOR_GAP, h: dim.h + SECTOR_GAP },
    );
    // 종목 칸은 업종 칸 안의 비율로 적어 둔다. 업종 이름 줄은 확대해도 같은 높이라서, 비율로 두면 확대한 뒤에도 칸이 어긋나지 않는다
    return outer.map((r) => {
      const o = inset(r, SECTOR_GAP / 2);
      const g = groups.find((x) => x.sc === o.key)!;
      const h = Math.max(1, o.h - headOf(o));
      const w = Math.max(1, o.w);
      const cells = squarify(
        g.qs.map((q) => ({ key: q.ticker, v: val(q) })),
        { x: 0, y: 0, w, h },
      ).map((c) => ({ key: c.key, x: c.x / w, y: c.y / h, w: c.w / w, h: c.h / h }));
      return { r, cells };
    });
  }, [snap.quotes, dim, size]);

  // 지금 배율로 놓은 칸. 화면 밖은 그리지 않는다
  const view = useMemo(() => {
    const p = SECTOR_GAP / 2;
    const seen = (c: Rect) => c.x < dim.w && c.y < dim.h && c.x + c.w > 0 && c.y + c.h > 0;
    return layout
      .map(({ r, cells }) => {
        const o = inset({ key: r.key, x: (r.x + p) * z.k - p + z.x, y: (r.y + p) * z.k - p + z.y, w: r.w * z.k, h: r.h * z.k }, p);
        const head = headOf(o);
        const b = { x: o.x - CELL_GAP / 2, y: o.y + head - CELL_GAP / 2, w: o.w + CELL_GAP, h: o.h - head + CELL_GAP };
        return { sector: o, head, cells: cells.map((c) => inset({ key: c.key, x: b.x + c.x * b.w, y: b.y + c.y * b.h, w: c.w * b.w, h: c.h * b.h }, CELL_GAP / 2)).filter(seen) };
      })
      .filter((s) => seen(s.sector));
  }, [layout, z, dim]);

  // 산업별 등락 (시총 가중)
  const sectors = useMemo(
    () =>
      SECTOR_LIST.map((sc) => {
        const qs = snap.quotes.filter((q) => sectorOf(q.ticker) === sc);
        const cap = qs.reduce((a, q) => a + q.cap, 0);
        const chg = capChange(qs, chgOf);
        const best = [...qs].sort((a, b) => (chgOf(b) ?? 0) - (chgOf(a) ?? 0))[0];
        return { sc, chg, cap, n: qs.length, best };
      })
        .filter((s) => s.n)
        .sort((a, b) => b.chg - a.chg),
    [snap.quotes, period, pb],
  );

  const hq = hover ? snap.quotes[TICKER_INDEX[hover]] : null;
  const hc = hq && chgOf(hq);

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="map" title="히트맵" sub={`넓이 = ${size === 'cap' ? '시가총액' : `${today} 거래대금`} · 색 = ${when} 등락률 (${ud === 'us' ? '초록 상승, 빨강 하락' : '빨강 상승, 파랑 하락'})${since}`} />
      <div className="map-grid">
        <section className="hud-panel map-panel">
          <div className="map-tools">
            <div className="hm-seg hm-period" role="group" aria-label="등락률 기간">
              {PERIODS.map((p) => (
                <button key={p.k} className={period === p.k ? 'on' : ''} aria-pressed={period === p.k} onClick={() => setPeriod(p.k)}>
                  {p.label}
                </button>
              ))}
            </div>
            <div className="hm-seg" role="group" aria-label="넓이 기준">
              <button className={size === 'cap' ? 'on' : ''} aria-pressed={size === 'cap'} onClick={() => setSize('cap')}>
                시가총액
              </button>
              <button className={size === 'value' ? 'on' : ''} aria-pressed={size === 'value'} onClick={() => setSize('value')}>
                거래대금
              </button>
            </div>
            <div className="hm-scale mono" aria-label={`색 기준: ${when} 등락률`}>
              <span>-{full}%</span>
              <i style={{ background: `linear-gradient(90deg, ${[-3, -2, -1, 0, 1, 2, 3].map((v) => colorOf((v / 3) * full, light, ud, full)).join(', ')})` }} />
              <span>+{full}%</span>
            </div>
          </div>
          <div className="hm-zoom">
            <span>{z.k > 1.01 ? touch ? '밀어서 옮겨 보세요' : '휠로 확대·축소하고 끌어서 옮겨 보세요' : touch ? '두 손가락으로 벌려 확대해 보세요' : '마우스 휠을 굴려 확대해 보세요'}</span>
            <div role="group" aria-label="확대와 축소">
              {z.k > 1.01 && (
                <button className="txt" onClick={() => to(1)}>
                  전체 보기
                </button>
              )}
              <button onClick={() => to(z.k / 1.6)} disabled={z.k <= 1.01} aria-label="축소">
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                  <path d="M3.5 9h11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              </button>
              <button onClick={() => to(z.k * 1.6)} disabled={z.k >= MAX_ZOOM - 0.01} aria-label="확대">
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                  <path d="M3.5 9h11M9 3.5v11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>
          <div className={`hm-map ${z.k > 1.01 ? 'zoomed' : ''}`} ref={box} style={{ height: dim.h }} onClickCapture={onClickCapture}>
            {view.map(({ sector: o, head }) => {
              if (!head) return null;
              const s = sectors.find((x) => x.sc === o.key)!;
              return (
                <div key={o.key} className="hm-head" style={{ left: Math.max(0, o.x), top: o.y, width: Math.min(dim.w, o.x + o.w) - Math.max(0, o.x), height: head }}>
                  <b>{SECTORS[o.key as SectorCode]}</b>
                  {o.w > 150 && <span className={`mono ${tone(s.chg)}`}>{pp(s.chg)}</span>}
                </div>
              );
            })}
            {view.flatMap(({ cells }) =>
              cells.map((c) => {
                const q = snap.quotes[TICKER_INDEX[c.key]];
                const chg = chgOf(q);
                const txt = chg === null ? '' : pp(chg, Math.abs(chg) >= 100 ? 0 : 2);
                // 글자는 칸 폭에 맞춘다. 두 줄이 안 들어가면 티커만, 그것도 안 되면 비운다
                const fs = Math.min(26, Math.sqrt(c.w * c.h) / 5.2, (c.w - 8) / (c.key.length * 0.72));
                const two = fs >= 10 && c.h >= fs * 1.1 + 18 && c.w >= 46;
                const one = fs >= 9 && c.h >= 14;
                return (
                  <button
                    key={c.key}
                    className={`hm-cell ${hover === c.key ? 'hov' : ''}`}
                    style={{ left: c.x, top: c.y, width: c.w, height: c.h, borderRadius: Math.min(14, Math.min(c.w, c.h) * 0.2), background: colorOf(chg ?? 0, light, ud, full), color: inkOf(chg ?? 0, light, full) }}
                    onClick={() => open(c.key)}
                    onMouseEnter={() => setHover(c.key)}
                    onMouseLeave={() => setHover(null)}
                    aria-label={`${COMPANIES[TICKER_INDEX[c.key]].name} ${txt}`}
                  >
                    {(one || two) && <b style={{ fontSize: fs }}>{c.key}</b>}
                    {two && <span style={{ fontSize: Math.max(11, fs * 0.6) }}>{txt}</span>}
                  </button>
                );
              }),
            )}
            {hq && (
              <div className="hm-tip">
                <b>{COMPANIES[TICKER_INDEX[hq.ticker]].name}</b>
                <div className="mono">
                  {price(hq.price)} {hc !== null && <span className={tone(hc)}>{pp(hc)}</span>}
                </div>
                <small className="mono">
                  시총 {big(hq.cap)} · 거래대금 {big(hq.value)}
                </small>
              </div>
            )}
          </div>
          <h4 className="hm-sub">원자재</h4>
          <div className="hm-cm">
            {COMMODITIES.map((c) => {
              const q = commodityQuote(snap, c.key);
              if (!q) return null;
              const chg = period === '1d' ? q.chgPct : chgFrom(q.price, pb?.base[c.key]);
              return (
                <button key={c.key} onClick={() => openCommodity(c.key)}>
                  <span>{c.name}</span>
                  <b className="mono">{price(q.price)}</b>
                  {chg !== null && <em className={`mono ${tone(chg)}`}>{pp(chg)}</em>}
                </button>
              );
            })}
          </div>
        </section>
        <aside className="hud-panel">
          <h3>
            {period === '1d' ? '지금 뜨는 산업' : `${period === 'ytd' ? when : `${when} 동안`} 뜬 산업`} <span>시총 가중 등락</span>
          </h3>
          <ol className="hm-rank">
            {sectors.map((s, k) => (
              <li key={s.sc}>
                <button onClick={() => s.best && open(s.best.ticker)}>
                  <i>{k + 1}</i>
                  <span>
                    <b>{SECTORS[s.sc]}</b>
                    <small>
                      {s.n}종목 · {big(s.cap)}
                    </small>
                  </span>
                  <em className={`mono ${tone(s.chg)}`}>{pp(s.chg)}</em>
                </button>
              </li>
            ))}
          </ol>
          <p className="dim small nux-note">산업을 누르면 그중 가장 많이 오른 종목으로 가요.</p>
        </aside>
      </div>
    </div>
  );
}
