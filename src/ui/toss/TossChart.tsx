// 토스증권식 종목 차트: 프리마켓·정규장 분리, 기간 탭(프리마켓 1일 1주 3달 1년 5년 전체),
// 캔들/선 전환, 전일 종가 점선, 최고·최저 표시, 회색 거래량 막대, 누르고 움직이면 그 시점 값.
import { offerOf } from '../../engine/data/etfs';
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { ChartBar, TossChart as TossData, TossRange } from '../../engine/engine';
import type { Session } from '../../engine/calendar';
import type { EngineView } from '../useEngine';
import { int, price } from '../format';
import { BASE_UNIT, fitCandles, type BarUnit } from './candles';

export const RANGES: { k: TossRange; label: string }[] = [
  { k: 'pre', label: '프리마켓' },
  { k: '1d', label: '1일' },
  { k: '1w', label: '1주' },
  { k: '3m', label: '3달' },
  { k: '1y', label: '1년' },
  { k: '5y', label: '5년' },
  { k: 'all', label: '전체' },
];

/** 차트 좌우 여백 */
const PADX = 4;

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
function dateLabel(sec: number, unit: BarUnit): string {
  const d = new Date(sec * 1000);
  const re = `RE${pad(d.getUTCFullYear() % 100)}`;
  if (unit === 'year') return `${re}년`;
  if (unit === 'half') return `${re}년 ${d.getUTCMonth() < 6 ? '상' : '하'}반기`;
  if (unit === 'quarter') return `${re}년 ${Math.floor(d.getUTCMonth() / 3) + 1}분기`;
  if (unit === 'month') return `${re}년 ${d.getUTCMonth() + 1}월`;
  if (unit === 'week') return `${re}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 주`;
  return `${re}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}
/** 누르고 있을 때 위쪽에 쓰는 시각 (토스처럼 2026.12.16 17:00) */
function crossTime(b: ChartBar, unit: BarUnit): string {
  const intraday = unit === 'min';
  const d = new Date(b.time * 1000 + (intraday ? 9 * 3600_000 : 0));
  const day = `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
  if (unit === 'year') return `${d.getUTCFullYear()}`;
  if (unit === 'half') return `${d.getUTCFullYear()} ${d.getUTCMonth() < 6 ? '상' : '하'}반기`;
  if (unit === 'quarter') return `${d.getUTCFullYear()} ${Math.floor(d.getUTCMonth() / 3) + 1}분기`;
  if (unit === 'month') return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}`;
  return intraday ? `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : unit === 'week' ? `${day} 주` : day;
}
function hoverLabel(b: ChartBar, range: TossRange, unit: BarUnit): string {
  if (range === 'pre' || range === '1d') return kstHm(b.time);
  if (range === '1w') return `${kstMd(b.time)} ${kstHm(b.time)}`;
  return dateLabel(b.time, unit);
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
  /** 기준가가 어느 날의 종가인가. 공모가나 ETF 출시 기준가면 null */
  baseDay: string | null;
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
  const [got, setGot] = useState<{ ticker: string; session: Session; chart: TossData } | null>(null);
  // 다른 종목의 봉에 이 종목 가격을 이어 붙이지 않는다
  const data = got?.ticker === ticker ? got.chart : null;
  const [loading, setLoading] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  // 크기는 CSS(.tc-box)가 정한다. 휴대폰에서는 기간 버튼까지 첫 화면에 들어오게 화면 높이에 맞춘다
  const [w, setW] = useState(600);
  const [H, setH] = useState(400);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => {
      setW(Math.max(280, Math.round(e.contentRect.width)));
      setH(Math.max(240, Math.round(e.contentRect.height)));
    });
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const load = () =>
      request({ kind: 'tchart', target: ticker, range }).then((r) => {
        if (!alive || r.kind !== 'tchart') return;
        setGot({ ticker, session, chart: r.chart });
        onBase?.({ ticker, range, base: r.chart.base, baseDay: r.chart.baseDay });
        setLoading(false);
      });
    void load();
    // 모든 기간을 같은 간격으로 새로 받아야 장중에 새로 찍은 고점이 기간마다 어긋나지 않는다
    const id = setInterval(load, 15_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
    // 장이 바뀌면 바로 새로 받는다
  }, [ticker, range, session, request, onBase]);

  // 지금 보고 있는 세션이 진행 중이면 마지막 봉을 실시간 가격으로
  // 기간이나 장이 막 바뀌어 아직 새 봉을 받기 전이면, 지난 봉에 지금 가격을 이어 붙이지 않는다
  const shownRange = data?.range ?? range;
  const liveNow =
    got?.session === session && ((shownRange === 'pre' && (session === 'day' || session === 'pre')) || (shownRange !== 'pre' && session === 'regular'));
  const { bars, unit, step } = useMemo(() => {
    if (!data) return { bars: [], unit: BASE_UNIT[range], step: 300 };
    const withLive = (b: ChartBar[]) => {
      if (!b.length || !liveNow || !Number.isFinite(live)) return b;
      const last = b[b.length - 1];
      return [...b.slice(0, -1), { ...last, close: live, high: Math.max(last.high, live), low: Math.min(last.low, live) }];
    };
    const all = withLive(data.bars);
    if (kind === 'line') return { bars: all, unit: BASE_UNIT[data.range], step: 300 };
    return fitCandles({ ...data, months: data.months && withLive(data.months) }, all, w - PADX * 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, liveNow, live, now, kind, w]);

  // 선 차트는 토스증권처럼 가격 선만 그린다
  const VOL_H = kind === 'candle' ? 44 : 0;
  // 가격과 거래량 사이. 최저가 글자가 들어갈 자리
  const GAP = 28;
  // 위쪽은 누르고 있을 때 시간·가격 두 줄이 들어갈 자리
  const TOP = 58;
  const BOT = 30;
  const plotH = H - TOP - BOT - VOL_H - GAP;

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
    let x: (i: number) => number;
    let bw: number;
    if (data.window) {
      const [w0, w1] = data.window;
      const span = w1 - w0;
      bw = Math.max(1, ((w - PADX * 2) * step) / span);
      x = (i: number) => PADX + ((bars[i].time - w0 + step / 2) / span) * (w - PADX * 2);
    } else {
      bw = (w - PADX * 2) / Math.max(n, 20);
      x = (i: number) => PADX + (i + 0.5) * bw;
    }
    const vmax = Math.max(1, ...bars.map((b) => b.volume));
    return { hi, lo, hiI, loI, y, x, bw, vmax };
  }, [bars, data, step, w, plotH]);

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
    onHover?.({ bar: bars[best], base, label: hoverLabel(bars[best], shownRange, unit) });
  };
  const leave = () => {
    setHover(null);
    onHover?.(null);
  };

  const hb = hover != null ? (bars[hover] ?? null) : null;
  // 봉 폭과 자리를 화면 픽셀에 맞춘다. 어긋나면 틈이 들쭉날쭉해져 어떤 봉은 붙어 보인다
  const dpr = window.devicePixelRatio || 1;
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const bodyW = geo ? Math.max(1 / dpr, Math.min(snap(geo.bw * 0.7), Math.floor((geo.bw - 1) * dpr) / dpr)) : 1;
  // 최고·최저 점: 캔들은 꼬리 끝에 붙고, 선은 꼬리 없이 실제 고가·저가 높이에 떠 있다
  const extX = (i: number) => (kind === 'candle' ? snap(geo!.x(i) - bodyW / 2) + bodyW / 2 : geo!.x(i));
  const extTone = kind === 'candle' ? '' : lineUp ? 'tc-up' : 'tc-down';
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
                    {data.range === '1w' ? kstMd(s.time).replace('월 ', '/').replace('일', '') : s.label}
                  </text>
                </g>
              );
            })}
            {/* 거래량 */}
            {kind === 'candle' && bars.map((b, i) => {
              const h = (b.volume / geo.vmax) * VOL_H;
              return <rect key={`v${i}`} className={`tc-vol ${hover === i ? 'on' : ''}`} x={geo.x(i) - Math.max(0.5, geo.bw * 0.36)} width={Math.max(1, geo.bw * 0.72)} y={volTop + VOL_H - h} height={Math.max(0.5, h)} />;
            })}
            {/* 가격 */}
            {kind === 'candle' ? (
              bars.map((b, i) => {
                // 토스증권처럼: 꼬리는 가는 회색, 몸통은 둥근 막대, 시가와 종가가 같으면 회색 가로선
                const cx = snap(geo.x(i) - bodyW / 2) + bodyW / 2;
                const y1 = geo.y(Math.max(b.open, b.close));
                const h = geo.y(Math.min(b.open, b.close)) - y1;
                const flat = price(b.open) === price(b.close);
                return (
                  <g key={i} className={flat ? 'tc-flat' : b.close > b.open ? 'tc-up' : 'tc-down'}>
                    <line className="tc-wick" x1={cx} x2={cx} y1={geo.y(b.high)} y2={geo.y(b.low)} />
                    <rect x={cx - bodyW / 2} width={bodyW} y={flat ? y1 - 0.5 : y1 - Math.max(0, 1.5 - h) / 2} height={flat ? 1 : Math.max(1.5, h)} rx={flat ? 0 : Math.min(3, bodyW / 4, Math.max(1.5, h) / 2)} />
                  </g>
                );
              })
            ) : (
              <path className={`tc-line ${lineUp ? 'tc-up' : 'tc-down'}`} d={bars.map((b, i) => `${i ? 'L' : 'M'}${geo.x(i).toFixed(1)},${geo.y(b.close).toFixed(1)}`).join('')} />
            )}
            {/* 전일 종가 점선. 봉 위에 겹쳐 그린다. 값(PrevLabel)은 맨 위에 따로 올린다 */}
            {data.prevClose != null && (
              <g className="tc-prev">
                <line x1={0} x2={w} y1={geo.y(data.prevClose)} y2={geo.y(data.prevClose)} />
              </g>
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
                <Extreme x={extX(geo.hiI)} y={geo.y(geo.hi)} w={w} label={`최고 ${price(geo.hi)}`} tone={extTone} above />
                <Extreme x={extX(geo.loI)} y={geo.y(geo.lo)} w={w} label={`최저 ${price(geo.lo)}`} tone={extTone} />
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
                    {crossTime(hb, unit)}
                  </text>
                  <text className="tc-cross-price" x={tx} y={42} textAnchor={anchor}>
                    {price(hb.close)}
                  </text>
                </g>
              );
            })()}
            {/* 전일 종가 값. 차트를 누르고 있을 때만 보인다 (토스증권처럼). 가려지지 않게 반드시 맨 나중에 그린다 */}
            {hb && data.prevClose != null && <PrevLabel right={w - 22} y={geo.y(data.prevClose)} label={price(data.prevClose)} />}
          </svg>
        ) : (
          <div className="tc-empty">
            {loading ? '차트를 불러오는 중…' : range === 'pre' ? '아직 프리마켓 기록이 없어요' : '아직 정규장 기록이 없어요'}
          </div>
        )}
      </div>
      <div className="tc-note">
        {data?.prevClose != null && (range === 'pre' || range === '1d') && (
          <>
          <i className="tc-dash" /> {data.baseDay ? '전일 종가' : offerOf(ticker) !== undefined ? '출시 기준가' : '공모가'} {price(data.prevClose)}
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

/** 전일 종가 값. 글자 뒤에 바탕색을 깔아 차트와 점선이 비치지 않게 한다 */
function PrevLabel({ right, y, label }: { right: number; y: number; label: string }) {
  // 12.5px 고정폭 숫자의 글자 폭. 쉼표와 점은 좁다
  const tw = [...label].reduce((a, ch) => a + (ch === ',' || ch === '.' ? 3.6 : 7.5), 0);
  return (
    <g className="tc-prev">
      <rect x={right - tw - 4} y={y - 9} width={tw + 8} height={18} />
      <text x={right} y={y + 4.5} textAnchor="end">
        {label}
      </text>
    </g>
  );
}

/** 최고·최저 표시. 점의 가운데가 실제 고가·저가 높이다 */
function Extreme({ x, y, w, label, tone, above }: { x: number; y: number; w: number; label: string; tone: string; above?: boolean }) {
  const anchor = x < 70 ? 'start' : x > w - 90 ? 'end' : 'middle';
  const tx = anchor === 'start' ? Math.max(2, x - 6) : anchor === 'end' ? Math.min(w - 2, x + 6) : x;
  return (
    <g className={`tc-ext ${tone}`}>
      <circle cx={x} cy={y} r={2} />
      <text x={tx} y={above ? y - 7 : y + 16} textAnchor={anchor}>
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
