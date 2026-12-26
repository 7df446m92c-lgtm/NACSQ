// 토스증권식 종목 차트: 프리마켓·정규장 분리, 기간 탭(프리마켓 1일 1주 3달 1년 5년 전체),
// 캔들/선 전환, 전일 종가 점선, 최고·최저 표시, 회색 거래량 막대, 누르고 움직이면 그 시점 값.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { ChartBar, TossChart as TossData, TossRange } from '../../engine/engine';
import type { Session } from '../../engine/calendar';
import type { EngineView } from '../useEngine';
import { int, price } from '../format';

export const RANGES: { k: TossRange; label: string }[] = [
  { k: 'pre', label: '프리마켓' },
  { k: '1d', label: '1일' },
  { k: '1w', label: '1주' },
  { k: '3m', label: '3달' },
  { k: '1y', label: '1년' },
  { k: '5y', label: '5년' },
  { k: 'all', label: '전체' },
];

export type ChartKind = 'candle' | 'line';

const pad = (n: number) => String(n).padStart(2, '0');
function kstHm(sec: number): string {
  const d = new Date(sec * 1000 + 9 * 3600_000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
function kstMd(sec: number): string {
  const d = new Date(sec * 1000 + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}
function dateLabel(sec: number, range: TossRange): string {
  const d = new Date(sec * 1000);
  const re = `RE${pad(d.getUTCFullYear() % 100)}`;
  if (range === 'all') return `${re}년 ${d.getUTCMonth() + 1}월`;
  if (range === '5y') return `${re}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 주`;
  return `${re}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}
/** 누르고 있을 때 위쪽에 쓰는 시각 (토스처럼 2026.12.16 17:00) */
function crossTime(b: ChartBar, range: TossRange): string {
  const intraday = range === 'pre' || range === '1d' || range === '1w';
  const d = new Date(b.time * 1000 + (intraday ? 9 * 3600_000 : 0));
  const day = `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
  if (range === 'all') return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}`;
  return intraday ? `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : range === '5y' ? `${day} 주` : day;
}
function hoverLabel(b: ChartBar, range: TossRange): string {
  if (range === 'pre' || range === '1d') return kstHm(b.time);
  if (range === '1w') return `${kstMd(b.time)} ${kstHm(b.time)}`;
  return dateLabel(b.time, range);
}

/** 등락 앞에 붙는 말: 무엇보다 올랐나 (모두 정규장 종가 기준) */
export const VS_LABEL: Record<TossRange, string> = {
  pre: '지난 정규장보다',
  '1d': '지난 정규장보다',
  '1w': '1주 전보다',
  '3m': '3달 전보다',
  '1y': '1년 전보다',
  '5y': '5년 전보다',
  all: '처음보다',
};

export interface ChartBase {
  ticker: string;
  range: TossRange;
  base: number | null;
}

export function defaultRange(session: Session): TossRange {
  return session === 'day' || session === 'pre' ? 'pre' : '1d';
}

interface Props {
  ticker: string;
  request: EngineView['request'];
  live: number;
  now: number;
  session: Session;
  range: TossRange;
  setRange: (r: TossRange) => void;
  kind: ChartKind;
  setKind: (k: ChartKind) => void;
  /** 누르고 있는 지점 (머리 가격을 바꾸는 데 쓴다) */
  /** 고른 기간의 등락 기준가 (머리의 등락 표시에 쓴다) */
  onBase?: (b: ChartBase) => void;
  onHover?: (h: { bar: ChartBar; base: number | null; label: string } | null) => void;
}

export function TossChart({ ticker, request, live, now, session, range, setRange, kind, setKind, onBase, onHover }: Props) {
  const [data, setData] = useState<TossData | null>(null);
  const [loading, setLoading] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const load = () =>
      request({ kind: 'tchart', target: ticker, range }).then((r) => {
        if (!alive || r.kind !== 'tchart') return;
        setData(r.chart);
        onBase?.({ ticker, range, base: r.chart.base });
        setLoading(false);
      });
    void load();
    // 모든 기간을 같은 간격으로 새로 받아야 장중에 새로 찍은 고점이 기간마다 어긋나지 않는다
    const id = setInterval(load, 15_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [ticker, range, request, onBase]);

  // 지금 보고 있는 세션이 진행 중이면 마지막 봉을 실시간 가격으로
  const liveNow =
    (range === 'pre' && (session === 'day' || session === 'pre')) || (range !== 'pre' && session === 'regular');
  const bars = useMemo(() => {
    if (!data) return [];
    const b = data.bars;
    if (!b.length || !liveNow || !Number.isFinite(live)) return b;
    const last = b[b.length - 1];
    return [...b.slice(0, -1), { ...last, close: live, high: Math.max(last.high, live), low: Math.min(last.low, live) }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, liveNow, live, now]);

  const H = w < 560 ? 300 : 360;
  const VOL_H = 44;
  // 위쪽은 누르고 있을 때 시간·가격 두 줄이 들어갈 자리
  const TOP = 58;
  const BOT = 30;
  const plotH = H - TOP - BOT - VOL_H - 14;

  const geo = useMemo(() => {
    if (!bars.length || !data) return null;
    let hi = -Infinity;
    let lo = Infinity;
    let hiI = 0;
    let loI = 0;
    bars.forEach((b, i) => {
      // 선 차트도 최고·최저는 봉의 고가·저가로 센다. 종가로 세면 캔들과, 또 기간(일·주·월봉)마다 값이 달라진다
      if (b.high > hi) {
        hi = b.high;
        hiI = i;
      }
      if (b.low < lo) {
        lo = b.low;
        loI = i;
      }
    });
    const ref = data.prevClose;
    let yHi = hi;
    let yLo = lo;
    if (ref != null && Math.abs(ref / ((hi + lo) / 2) - 1) < 0.25) {
      yHi = Math.max(yHi, ref);
      yLo = Math.min(yLo, ref);
    }
    if (yHi - yLo < yHi * 0.002) {
      yHi += yHi * 0.001;
      yLo -= yLo * 0.001;
    }
    const y = (v: number) => TOP + ((yHi - v) / (yHi - yLo)) * plotH;
    const n = bars.length;
    const PADX = 4;
    let x: (i: number) => number;
    let bw: number;
    if (data.window) {
      const [w0, w1] = data.window;
      const span = w1 - w0;
      const step = 300;
      bw = Math.max(1, ((w - PADX * 2) * step) / span);
      x = (i: number) => PADX + ((bars[i].time - w0 + step / 2) / span) * (w - PADX * 2);
    } else {
      bw = (w - PADX * 2) / Math.max(n, 20);
      x = (i: number) => PADX + (i + 0.5) * bw;
    }
    const vmax = Math.max(1, ...bars.map((b) => b.volume));
    return { hi, lo, hiI, loI, y, x, bw, vmax };
  }, [bars, data, kind, w, plotH]);

  const base = data?.base ?? (bars.length ? bars[0].open : null);
  const lastClose = bars.length ? bars[bars.length - 1].close : null;
  const lineUp = lastClose != null && base != null ? lastClose >= base : true;

  const pick = (e: RPointerEvent<SVGSVGElement>) => {
    if (!geo || !bars.length) return;
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < bars.length; i++) {
      const d = Math.abs(geo.x(i) - px);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    setHover(best);
    onHover?.({ bar: bars[best], base, label: hoverLabel(bars[best], range) });
  };
  const leave = () => {
    setHover(null);
    onHover?.(null);
  };

  const hb = hover != null ? bars[hover] : null;
  const volTop = H - BOT - VOL_H;

  return (
    <div className="tc">
      <div className="tc-box" ref={box}>
        {geo && data ? (
          <svg width={w} height={H} className="tc-svg" onPointerMove={pick} onPointerDown={pick} onPointerLeave={leave} onPointerUp={(e) => e.pointerType !== 'mouse' && leave()}>
            {/* 세션·날짜 이름 (아래쪽 글자만. 세로 경계선은 그리지 않는다) */}
            {data.splits.map((s, k) => {
              const xs = data.window ? 4 + ((s.time - data.window[0]) / (data.window[1] - data.window[0])) * (w - 8) : geo.x(bars.findIndex((b) => b.time === s.time));
              if (!Number.isFinite(xs)) return null;
              return (
                <g key={k} className="tc-split">
                  <text x={xs + 4} y={H - 8}>
                    {range === '1w' ? kstMd(s.time).replace('월 ', '/').replace('일', '') : s.label}
                  </text>
                </g>
              );
            })}
            {/* 전일 종가 점선. 값은 차트를 누르고 있을 때만 오른쪽 끝에 보인다 (토스증권처럼) */}
            {data.prevClose != null && (() => {
              const yy = geo.y(data.prevClose);
              const label = price(data.prevClose);
              const lw = label.length * 7.6 + 10;
              return (
                <g className="tc-prev">
                  {hb ? (
                    <>
                      <line x1={0} x2={w - lw - 6} y1={yy} y2={yy} />
                      <line x1={w - 4} x2={w} y1={yy} y2={yy} />
                      <text x={w - 8} y={yy + 4.5} textAnchor="end">
                        {label}
                      </text>
                    </>
                  ) : (
                    <line x1={0} x2={w} y1={yy} y2={yy} />
                  )}
                </g>
              );
            })()}
            {/* 거래량 */}
            {bars.map((b, i) => {
              const h = (b.volume / geo.vmax) * VOL_H;
              return <rect key={`v${i}`} className={`tc-vol ${hover === i ? 'on' : ''}`} x={geo.x(i) - Math.max(0.5, geo.bw * 0.36)} width={Math.max(1, geo.bw * 0.72)} y={volTop + VOL_H - h} height={Math.max(0.5, h)} />;
            })}
            {/* 가격 */}
            {kind === 'candle' ? (
              bars.map((b, i) => {
                const up = b.close >= b.open;
                const cx = geo.x(i);
                const bw = Math.max(1, geo.bw * 0.7);
                const y1 = geo.y(Math.max(b.open, b.close));
                const y2 = geo.y(Math.min(b.open, b.close));
                return (
                  <g key={i} className={up ? 'tc-up' : 'tc-down'}>
                    <line x1={cx} x2={cx} y1={geo.y(b.high)} y2={geo.y(b.low)} />
                    <rect x={cx - bw / 2} width={bw} y={y1} height={Math.max(1, y2 - y1)} rx={bw > 4 ? 1 : 0} />
                  </g>
                );
              })
            ) : (
              <path className={`tc-line ${lineUp ? 'tc-up' : 'tc-down'}`} d={bars.map((b, i) => `${i ? 'L' : 'M'}${geo.x(i).toFixed(1)},${geo.y(b.close).toFixed(1)}`).join('')} />
            )}
            {kind === 'line' && lastClose != null && liveNow && (
              <g className={lineUp ? 'tc-up' : 'tc-down'}>
                {/* 토스증권처럼: 점에서 원이 퍼져 나가며 사라진다 */}
                <circle className="tc-pulse" cx={geo.x(bars.length - 1)} cy={geo.y(lastClose)} r={16} />
                <circle className="tc-dot" cx={geo.x(bars.length - 1)} cy={geo.y(lastClose)} r={5} />
              </g>
            )}
            {/* 최고·최저 */}
            {!hb && (
              <>
                <Extreme x={geo.x(geo.hiI)} y={geo.y(geo.hi)} from={kind === 'line' ? geo.y(bars[geo.hiI].close) : undefined} w={w} label={`최고 ${price(geo.hi)}`} above />
                <Extreme x={geo.x(geo.loI)} y={geo.y(geo.lo)} from={kind === 'line' ? geo.y(bars[geo.loI].close) : undefined} w={w} label={`최저 ${price(geo.lo)}`} />
              </>
            )}
            {/* 누르고 있는 지점 */}
            {hb && hover != null && (() => {
              const cx = geo.x(hover);
              const anchor = cx < 70 ? 'start' : cx > w - 70 ? 'end' : 'middle';
              const tx = Math.min(w - 4, Math.max(4, cx));
              return (
                <g className="tc-cross">
                  <line x1={cx} x2={cx} y1={TOP - 4} y2={volTop + VOL_H} />
                  {kind === 'line' && <circle cx={cx} cy={geo.y(hb.close)} r={4.5} />}
                  <text className="tc-cross-time" x={tx} y={16} textAnchor={anchor}>
                    {crossTime(hb, range)}
                  </text>
                  <text className="tc-cross-price" x={tx} y={42} textAnchor={anchor}>
                    {price(hb.close)}
                  </text>
                </g>
              );
            })()}
          </svg>
        ) : (
          <div className="tc-empty" style={{ height: H }}>
            {loading ? '차트를 불러오는 중…' : range === 'pre' ? '아직 프리마켓 기록이 없어요' : '아직 정규장 기록이 없어요'}
          </div>
        )}
      </div>
      <div className="tc-note">
        {data?.prevClose != null && (range === 'pre' || range === '1d') && (
          <>
          <i className="tc-dash" /> {data.baseDay ? '전일 종가' : '공모가'} {price(data.prevClose)}
          {data.day && <span> · {range === 'pre' ? '데이·프리마켓' : '정규장'} {kstMd(Date.parse(data.day + 'T12:00:00Z') / 1000)}</span>}
          </>
        )}
        {data?.baseDay && range !== 'pre' && range !== '1d' && (
          <span>
            기준 {data.baseDay.replaceAll('-', '.')} 정규장 종가 {price(data.base!)}
          </span>
        )}
        {hb && (
          <span className="tc-vol-note">
            {' '}
            · 고가 {price(hb.high)} · 저가 {price(hb.low)} · 거래량 {int(hb.volume)}주
          </span>
        )}
      </div>
      <div className="tc-tabs">
        {RANGES.map((r) => (
          <button key={r.k} className={`${range === r.k ? 'on' : ''} ${r.k === 'pre' ? 'sun' : ''}`} onClick={() => setRange(r.k)} title={r.k === 'pre' ? '데이·프리마켓 차트' : undefined} aria-label={r.label}>
            {r.k === 'pre' ? <SunIcon /> : r.label}
          </button>
        ))}
        <button className="tc-kind" onClick={() => setKind(kind === 'candle' ? 'line' : 'candle')} aria-label={kind === 'candle' ? '선 차트로 보기' : '캔들 차트로 보기'} title={kind === 'candle' ? '선 차트로 보기' : '캔들 차트로 보기'}>
          {kind === 'candle' ? <LineIcon /> : <CandleIcon />}
        </button>
      </div>
    </div>
  );
}

/** from: 선 차트에서 그 봉의 종가 높이. 선과 실제 고가·저가 사이를 가는 줄로 잇는다 */
function Extreme({ x, y, from = y, w, label, above }: { x: number; y: number; from?: number; w: number; label: string; above?: boolean }) {
  const anchor = x < 70 ? 'start' : x > w - 90 ? 'end' : 'middle';
  const tx = anchor === 'start' ? Math.max(2, x - 6) : anchor === 'end' ? Math.min(w - 2, x + 6) : x;
  return (
    <g className="tc-ext">
      <line x1={x} x2={x} y1={from} y2={above ? y - 8 : y + 8} />
      <circle cx={x} cy={above ? y - 8 : y + 8} r={2.2} />
      <text x={tx} y={above ? y - 14 : y + 22} textAnchor={anchor}>
        {label}
      </text>
    </g>
  );
}

function SunIcon() {
  return (
    <svg width="26" height="18" viewBox="0 0 26 18" aria-hidden>
      <path d="M5 15a8 8 0 0 1 16 0z" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <line x1="13" y1="1.5" x2="13" y2="4" />
        <line x1="3.5" y1="5.5" x2="5.2" y2="7.2" />
        <line x1="22.5" y1="5.5" x2="20.8" y2="7.2" />
        <line x1="1" y1="16.5" x2="25" y2="16.5" />
      </g>
    </svg>
  );
}

function LineIcon() {
  return (
    <svg width="26" height="18" viewBox="0 0 26 18" aria-hidden>
      <path d="M2 15 L9 8 L14 12 L24 3" fill="none" stroke="var(--t-up)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CandleIcon() {
  return (
    <svg width="26" height="18" viewBox="0 0 26 18" aria-hidden>
      <line x1="7" y1="1" x2="7" y2="17" stroke="var(--t-up)" strokeWidth="1.4" />
      <rect x="4" y="4" width="6" height="9" rx="1" fill="var(--t-up)" />
      <line x1="18" y1="2" x2="18" y2="16" stroke="var(--t-down)" strokeWidth="1.4" />
      <rect x="15" y="6" width="6" height="6" rx="1" fill="var(--t-down)" />
    </svg>
  );
}
