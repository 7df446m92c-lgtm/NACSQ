import { useEffect, useRef, useState } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type MouseEventParams,
  type SeriesMarker,
  type Time,
  TickMarkType,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { ChartBar, ChartMarker, Timeframe } from '../../engine/engine';
import { useTheme } from '../toss/prefs';
import type { EngineView } from '../useEngine';
import { price as fmtPrice, pct, tone } from '../format';

const TF: { k: Timeframe; label: string }[] = [
  { k: '5m', label: '5분' },
  { k: '1h', label: '1시간' },
  { k: '1d', label: '일' },
  { k: '1w', label: '주' },
];

const UP = '#ff5d6c';
const DOWN = '#4c8dff';
const GOLD = '#f2c46d';

const pad = (n: number) => String(n).padStart(2, '0');
function fmtTime(t: number, intraday: boolean): string {
  const d = new Date(t * 1000);
  const base = `RE${pad(d.getUTCFullYear() % 100)}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
  return intraday ? `${base} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : base;
}

export interface ChartTarget {
  key: string;
  label: string;
  /** 지금 가격 (마지막 봉 실시간 갱신용) */
  live: number;
}

export function ChartPanel({ target, request, now }: { target: ChartTarget; request: EngineView['request']; now: number }) {
  const [tf, setTf] = useState<Timeframe>('1d');
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const main = useRef<ISeriesApi<'Candlestick'> | ISeriesApi<'Area'> | null>(null);
  const vol = useRef<ISeriesApi<'Histogram'> | null>(null);
  const markersApi = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const bars = useRef<ChartBar[]>([]);
  const markers = useRef<ChartMarker[]>([]);
  const [hover, setHover] = useState<{ bar: ChartBar | null; marker: ChartMarker | null }>({ bar: null, marker: null });
  const [loaded, setLoaded] = useState(0);
  const isLine = target.key === 'VIB' || target.key === 'UNO';
  const intraday = tf === '5m' || tf === '1h';
  const [theme] = useTheme();

  // 차트 만들기 (대상 종류·주기가 바뀌면 다시)
  useEffect(() => {
    if (!box.current) return;
    const c = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#bfae8a', fontFamily: 'inherit', attributionLogo: false },
      grid: { vertLines: { color: 'rgba(242,196,109,0.06)' }, horzLines: { color: 'rgba(242,196,109,0.06)' } },
      rightPriceScale: { borderColor: 'rgba(242,196,109,0.2)' },
      timeScale: {
        borderColor: 'rgba(242,196,109,0.2)',
        timeVisible: intraday,
        secondsVisible: false,
        tickMarkFormatter: (t: Time, type: TickMarkType) => {
          const d = new Date((t as number) * 1000);
          if (type === TickMarkType.Year) return `RE${pad(d.getUTCFullYear() % 100)}`;
          if (type === TickMarkType.Month) return `${d.getUTCMonth() + 1}월`;
          if (type === TickMarkType.DayOfMonth) return `${d.getUTCDate()}일`;
          return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
        },
      },
      localization: { locale: 'ko-KR', timeFormatter: (t: Time) => fmtTime(t as number, intraday), priceFormatter: (p: number) => fmtPrice(p) },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: 'rgba(242,196,109,0.4)' }, horzLine: { color: 'rgba(242,196,109,0.4)' } },
    });
    chart.current = c;
    if (isLine) {
      main.current = c.addSeries(AreaSeries, { lineColor: GOLD, topColor: 'rgba(242,196,109,0.35)', bottomColor: 'rgba(242,196,109,0.02)', lineWidth: 2 });
    } else {
      main.current = c.addSeries(CandlestickSeries, { upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN });
    }
    vol.current = c.addSeries(HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    c.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    main.current.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });
    markersApi.current = createSeriesMarkers(main.current as ISeriesApi<'Candlestick'>, []);
    const onMove = (p: MouseEventParams) => {
      if (!p.time) return setHover({ bar: null, marker: null });
      const t = p.time as number;
      const b = bars.current.find((x) => x.time === t) ?? null;
      const m = markers.current.find((x) => x.time === t) ?? null;
      setHover({ bar: b, marker: m });
    };
    c.subscribeCrosshairMove(onMove);
    return () => {
      c.unsubscribeCrosshairMove(onMove);
      c.remove();
      chart.current = null;
      main.current = null;
      vol.current = null;
      markersApi.current = null;
    };
  }, [isLine, intraday]);

  // 밝은/어두운 모드에 맞춘 글자·눈금 색
  useEffect(() => {
    const light = theme === 'light';
    const line = light ? 'rgba(90,70,30,' : 'rgba(242,196,109,';
    chart.current?.applyOptions({
      layout: { textColor: light ? '#6b5a36' : '#bfae8a' },
      grid: { vertLines: { color: `${line}0.08)` }, horzLines: { color: `${line}0.08)` } },
      rightPriceScale: { borderColor: `${line}0.2)` },
      timeScale: { borderColor: `${line}0.2)` },
      crosshair: { vertLine: { color: `${line}0.4)` }, horzLine: { color: `${line}0.4)` } },
    });
  }, [theme, isLine, intraday]);

  // 데이터 불러오기
  useEffect(() => {
    let alive = true;
    let first = true;
    const load = async () => {
      const r = await request({ kind: 'chart', target: target.key, tf });
      if (!alive || r.kind !== 'chart' || !main.current) return;
      bars.current = r.bars;
      markers.current = r.markers;
      if (isLine) (main.current as ISeriesApi<'Area'>).setData(r.bars.map((b) => ({ time: b.time as UTCTimestamp, value: b.close })));
      else (main.current as ISeriesApi<'Candlestick'>).setData(r.bars.map((b) => ({ time: b.time as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close })));
      vol.current?.setData(
        isLine ? [] : r.bars.map((b) => ({ time: b.time as UTCTimestamp, value: b.volume, color: b.close >= b.open ? 'rgba(255,93,108,0.35)' : 'rgba(76,141,255,0.35)' })),
      );
      const ms: SeriesMarker<Time>[] = r.markers.map((m) => ({
        time: m.time as UTCTimestamp,
        position: 'aboveBar',
        shape: m.grade === 'S' ? 'arrowDown' : 'circle',
        color: m.grade === 'S' ? '#ffd27a' : m.grade === 'A' ? '#d9a441' : '#8f7a52',
        text: m.grade === 'S' || m.grade === 'A' ? m.title : '',
        size: m.grade === 'S' ? 1.4 : 1,
      }));
      markersApi.current?.setMarkers(ms);
      if (first) {
        const n = r.bars.length;
        const span = tf === '5m' ? 160 : tf === '1h' ? 120 : tf === '1d' ? 260 : 400;
        if (n > span) chart.current?.timeScale().setVisibleLogicalRange({ from: n - span, to: n + 3 });
        else chart.current?.timeScale().fitContent();
        first = false;
      }
      setLoaded((x) => x + 1);
    };
    void load();
    const every = intraday ? 20_000 : 120_000;
    const id = setInterval(load, every);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [target.key, tf, request, isLine, intraday]);

  // 마지막 봉 실시간 갱신
  useEffect(() => {
    const b = bars.current[bars.current.length - 1];
    if (!b || !main.current || !Number.isFinite(target.live)) return;
    const close = target.live;
    if (isLine) (main.current as ISeriesApi<'Area'>).update({ time: b.time as UTCTimestamp, value: close });
    else (main.current as ISeriesApi<'Candlestick'>).update({ time: b.time as UTCTimestamp, open: b.open, high: Math.max(b.high, close), low: Math.min(b.low, close), close });
  }, [now, target.live, isLine, loaded]);

  const hb = hover.bar ?? bars.current[bars.current.length - 1];
  return (
    <section className="panel chart-panel">
      <div className="panel-head">
        <h2>{target.label}</h2>
        <div className="seg">
          {TF.map((x) => (
            <button key={x.k} className={tf === x.k ? 'on' : ''} onClick={() => setTf(x.k)}>
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <div className="chart-legend mono">
        {hb && (
          <>
            <span className="muted">{fmtTime(hb.time, intraday)}</span>
            {!isLine && (
              <>
                <span>시 {fmtPrice(hb.open)}</span>
                <span>고 {fmtPrice(hb.high)}</span>
                <span>저 {fmtPrice(hb.low)}</span>
              </>
            )}
            <span>
              종 {fmtPrice(hover.bar ? hb.close : target.live)}{' '}
              <span className={tone(hb.close - hb.open)}>{!isLine && hb.open ? pct((hover.bar ? hb.close : target.live) / hb.open - 1) : ''}</span>
            </span>
          </>
        )}
      </div>
      {hover.marker && (
        <div className="chart-event">
          <span className={`grade g-${hover.marker.grade}`}>{hover.marker.grade}</span>
          <b>{hover.marker.title}</b>
          <p>{hover.marker.text}</p>
        </div>
      )}
      <div className="chart-box" ref={box} />
    </section>
  );
}
