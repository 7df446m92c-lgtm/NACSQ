// 터미널용 작은 차트 (선·면·캔들). 점선 기준선, 마지막 값 표시.
import { useEffect, useId, useRef, useState } from 'react';
import type { ChartBar } from '../../engine/engine';
import { price as fmt } from '../format';

export function MiniChart({
  bars,
  live,
  base,
  kind = 'area',
  height = 150,
  color,
  window: win,
  showLast = true,
  volume = false,
}: {
  bars: ChartBar[];
  live?: number;
  base?: number | null;
  kind?: 'area' | 'line' | 'candle';
  height?: number;
  color?: string;
  window?: [number, number] | null;
  showLast?: boolean;
  volume?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(300);
  const gid = 'g' + useId().replace(/[^a-zA-Z0-9]/g, '');
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(120, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const data = bars.length && live != null && Number.isFinite(live) ? [...bars.slice(0, -1), { ...bars[bars.length - 1], close: live, high: Math.max(bars[bars.length - 1].high, live), low: Math.min(bars[bars.length - 1].low, live) }] : bars;
  if (!data.length) return <div ref={box} className="mc-empty" style={{ height }}>데이터 수집 중…</div>;
  const H = height;
  const volH = volume ? 26 : 0;
  const top = 8;
  const bot = 6 + volH;
  let hi = -Infinity;
  let lo = Infinity;
  for (const b of data) {
    hi = Math.max(hi, kind === 'candle' ? b.high : b.close);
    lo = Math.min(lo, kind === 'candle' ? b.low : b.close);
  }
  if (base != null && Math.abs(base / ((hi + lo) / 2) - 1) < 0.2) {
    hi = Math.max(hi, base);
    lo = Math.min(lo, base);
  }
  if (hi - lo < hi * 0.001) {
    hi *= 1.0005;
    lo *= 0.9995;
  }
  const RIGHT = showLast ? 62 : 0;
  const PW = w - RIGHT;
  const y = (v: number) => top + ((hi - v) / (hi - lo)) * (H - top - bot);
  const n = data.length;
  const x = win ? (i: number) => ((data[i].time - win[0] + 150) / (win[1] - win[0])) * PW : (i: number) => ((i + 0.5) / n) * PW;
  const bw = win ? Math.max(1, (PW * 300) / (win[1] - win[0])) : PW / n;
  const last = data[n - 1].close;
  const up = base != null ? last >= base : last >= data[0].open;
  const col = color ?? (up ? 'var(--up)' : 'var(--down)');
  const path = data.map((b, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(b.close).toFixed(1)}`).join('');
  const vmax = Math.max(1, ...data.map((b) => b.volume));
  return (
    <div ref={box} className="mc">
      <svg width={w} height={H} className="mc-svg">
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={col} stopOpacity="0.32" />
            <stop offset="1" stopColor={col} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} className="mc-grid" x1={0} x2={PW} y1={top + f * (H - top - bot)} y2={top + f * (H - top - bot)} />
        ))}
        {base != null && <line className="mc-base" x1={0} x2={PW} y1={y(base)} y2={y(base)} />}
        {volume &&
          data.map((b, i) => <rect key={`v${i}`} className="mc-vol" x={x(i) - bw * 0.35} width={Math.max(1, bw * 0.7)} y={H - (b.volume / vmax) * volH} height={(b.volume / vmax) * volH} />)}
        {kind === 'candle' ? (
          data.map((b, i) => {
            const c = b.close >= b.open ? 'var(--up)' : 'var(--down)';
            const y1 = y(Math.max(b.open, b.close));
            const y2 = y(Math.min(b.open, b.close));
            return (
              <g key={i}>
                <line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke={c} strokeWidth={1} />
                <rect x={x(i) - Math.max(0.5, bw * 0.35)} width={Math.max(1, bw * 0.7)} y={y1} height={Math.max(1, y2 - y1)} fill={c} />
              </g>
            );
          })
        ) : (
          <>
            {kind === 'area' && <path d={`${path}L${x(n - 1).toFixed(1)},${H - bot}L${x(0).toFixed(1)},${H - bot}Z`} fill={`url(#${gid})`} />}
            <path d={path} fill="none" stroke={col} strokeWidth={1.6} strokeLinejoin="round" />
          </>
        )}
        {showLast && (
          <g className="mc-last">
            <line x1={x(n - 1)} x2={PW} y1={y(last)} y2={y(last)} stroke={col} strokeDasharray="2 3" />
            <rect x={PW + 2} y={y(last) - 9} width={RIGHT - 4} height={18} rx={2} fill={col} />
            <text x={PW + RIGHT / 2} y={y(last) + 4} textAnchor="middle">
              {fmt(last)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
