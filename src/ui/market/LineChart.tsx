// 지수·선물 선 차트: 점선 기준선, 아래로 옅어지는 색, 끝에 점. full이면 눈금과 마지막 값 이름표까지 그린다.
import { useEffect, useId, useRef, useState } from 'react';
import type { FutChart } from '../../engine/engine';

export function LineChart({ chart, live, up, height, full }: { chart: FutChart | null; live: number; up: boolean; height: number; full?: (v: number) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(120);
  const gid = 'g' + useId().replace(/[^a-zA-Z0-9]/g, '');
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(60, Math.round(e.contentRect.width))));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const bars = chart?.bars ?? [];
  const n = bars.length;
  const vals = bars.map((b, i) => (i === n - 1 ? live : b.close));
  const base = chart?.base ?? null;
  const right = full ? 68 : 5;
  const pw = w - right;
  const [top, bot] = full ? [12, 12] : [5, 5];
  let hi = Math.max(...vals);
  let lo = Math.min(...vals);
  // 기준선이 너무 멀면 선이 납작해지므로 가까울 때만 넣는다
  if (base && Math.abs(base / ((hi + lo) / 2) - 1) < 0.25) {
    hi = Math.max(hi, base);
    lo = Math.min(lo, base);
  }
  if (hi - lo < hi * 0.0006) {
    hi *= 1.0003;
    lo *= 0.9997;
  }
  const y = (v: number) => top + ((hi - v) / (hi - lo)) * (height - top - bot);
  // 하루 전체 길이를 알면 아직 지나지 않은 시간은 비워 둔다
  const win = chart?.window;
  const x = (i: number) => (win ? Math.min(1, Math.max(0, (Math.min(bars[i].time + 300, win[1]) - win[0]) / (win[1] - win[0]))) : n > 1 ? i / (n - 1) : 1) * pw;
  const path = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const col = up ? 'var(--tz-up)' : 'var(--tz-down)';
  const shownBase = base !== null && base <= hi && base >= lo ? base : null;
  // 색은 선과 기준선 사이를 채운다
  const floor = shownBase !== null && !full ? y(shownBase) : height - bot;
  return (
    <div ref={box} className="lc" style={{ height }}>
      {n > 0 ? (
        <svg width={w} height={height} aria-hidden>
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={col} stopOpacity={up || full ? 0.28 : 0.04} />
              <stop offset="1" stopColor={col} stopOpacity={up || full ? 0.02 : 0.24} />
            </linearGradient>
          </defs>
          {full && [0, 0.5, 1].map((f) => <line key={f} className="lc-grid" x1={0} x2={pw} y1={top + f * (height - top - bot)} y2={top + f * (height - top - bot)} />)}
          <path d={`${path}L${x(n - 1).toFixed(1)},${floor.toFixed(1)}L${x(0).toFixed(1)},${floor.toFixed(1)}Z`} fill={`url(#${gid})`} />
          {shownBase !== null && <line className="lc-base" x1={0} x2={pw} y1={y(shownBase)} y2={y(shownBase)} />}
          <path d={path} fill="none" stroke={col} strokeWidth={full ? 2 : 1.7} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(n - 1)} cy={y(live)} r={full ? 4 : 3.2} fill={col} />
          {full && (
            <g>
              <rect x={pw + 6} y={y(live) - 11} width={right - 6} height={22} rx={6} fill={col} />
              <text className="lc-tag" x={pw + 6 + (right - 6) / 2} y={y(live) + 4.5} textAnchor="middle">
                {full(live)}
              </text>
            </g>
          )}
        </svg>
      ) : (
        full && <p className="lc-empty">차트를 불러오고 있어요</p>
      )}
    </div>
  );
}
