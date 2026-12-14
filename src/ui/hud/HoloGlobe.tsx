// 금색 홀로그램 지구. 육지 점, 위경선, 파편처럼 흩어진 빛줄기, 기업 노드, 뉴스가 뜰 때 퍼지는 신호.
import { useEffect, useRef } from 'react';
import { COMPANIES } from '../../engine/data/companies';
import type { Quote } from '../../engine/engine';
import type { NewsItem } from '../../engine/types';
import { LAND } from './land';
import { PLACES } from './geo';

interface Props {
  quotes: Quote[];
  /** 가장 최근 기사 (새로 들어오면 신호를 쏜다) */
  latest: NewsItem[];
  onPick: (ticker: string) => void;
}

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
const TILT = 0.38;

interface Pulse {
  i: number;
  j: number | null;
  t0: number;
  up: boolean;
}

function vec(lat: number, lon: number): [number, number, number] {
  const la = lat * D2R;
  const lo = lon * D2R;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}

export function HoloGlobe({ quotes, latest, onPick }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const qRef = useRef(quotes);
  const pulses = useRef<Pulse[]>([]);
  const seen = useRef<Set<string>>(new Set());
  const hits = useRef<{ x: number; y: number; r: number; t: string }[]>([]);
  qRef.current = quotes;

  // 새 기사 → 신호
  useEffect(() => {
    const now = performance.now();
    const first = seen.current.size === 0;
    for (const n of latest.slice(0, 12)) {
      if (seen.current.has(n.id)) continue;
      seen.current.add(n.id);
      if (first) continue;
      const ts = [...new Set([...n.tickers, ...Object.keys(n.impact)])].map((t) => COMPANIES.findIndex((c) => c.ticker === t)).filter((i) => i >= 0);
      if (!ts.length) continue;
      const up = (Object.values(n.impact)[0] ?? 0) >= 0;
      pulses.current.push({ i: ts[0], j: ts[1] ?? null, t0: now, up });
      for (let k = 2; k < Math.min(5, ts.length); k++) pulses.current.push({ i: ts[0], j: ts[k], t0: now + k * 180, up });
    }
    if (pulses.current.length > 40) pulses.current.splice(0, pulses.current.length - 40);
  }, [latest]);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const small = window.matchMedia('(max-width: 900px)').matches;

    // 육지 점
    const land: [number, number, number][] = [];
    for (let k = 0; k < LAND.length; k += 2) land.push(vec(LAND[k] / 10, LAND[k + 1] / 10));
    // 파편 빛줄기 (위도 방향 짧은 호)
    const streaks = Array.from({ length: small ? 90 : 170 }, (_, k) => {
      const r = Math.sin(k * 12.9898) * 43758.5453;
      const u = r - Math.floor(r);
      const r2 = Math.sin(k * 78.233) * 12543.123;
      const v = r2 - Math.floor(r2);
      return { lat: (Math.asin(2 * u - 1) / D2R) * 0.95, lon: v * 360 - 180, len: 6 + ((k * 37) % 28), rr: 1.02 + ((k * 13) % 9) / 100 };
    });
    // 내부 입자 구름
    const cloud = Array.from({ length: small ? 260 : 520 }, (_, k) => {
      const a = Math.sin(k * 3.17) * 9999.1;
      const b = Math.sin(k * 7.91) * 5555.7;
      const c = Math.sin(k * 1.73) * 3333.3;
      const fr = (x: number) => x - Math.floor(x);
      const lat = Math.asin(2 * fr(a) - 1) / D2R;
      const rad = 0.25 + 0.7 * Math.cbrt(fr(c));
      const p = vec(lat, fr(b) * 360);
      return [p[0] * rad, p[1] * rad, p[2] * rad] as [number, number, number];
    });

    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      const r = cv.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width;
      h = r.height;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    let raf = 0;
    const start = performance.now();
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden) return;
      const t = (now - start) / 1000;
      const rot = t * 0.12;
      const R = Math.min(w, h) * 0.34;
      const cx = w / 2;
      const cy = h / 2;
      const cr = Math.cos(rot);
      const sr = Math.sin(rot);
      const ct = Math.cos(TILT);
      const st = Math.sin(TILT);
      // 회전(y축) 후 기울기(x축). 반환: 화면 x, y, 깊이 z(+가 앞)
      const proj = (p: [number, number, number], s = 1): [number, number, number] => {
        const x = p[0] * cr + p[2] * sr;
        const z0 = -p[0] * sr + p[2] * cr;
        const y = p[1] * ct - z0 * st;
        const z = p[1] * st + z0 * ct;
        return [cx + x * R * s, cy - y * R * s, z];
      };

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';

      // 바깥 빛무리
      const glow = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.5);
      glow.addColorStop(0, 'rgba(255,190,80,0.30)');
      glow.addColorStop(0.45, 'rgba(255,150,40,0.11)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // 내부 입자
      for (const p of cloud) {
        const [x, y, z] = proj(p);
        const a = 0.18 + 0.32 * (z + 1) * 0.5;
        ctx.fillStyle = `rgba(255,200,110,${a})`;
        ctx.fillRect(x, y, 1.2, 1.2);
      }

      // 위경선
      ctx.lineWidth = 0.7;
      for (let lon = 0; lon < 180; lon += 20) {
        ctx.beginPath();
        let pen = false;
        for (let lat = -90; lat <= 90; lat += 6) {
          const [x, y, z] = proj(vec(lat, lon));
          if (z < -0.05) {
            pen = false;
            continue;
          }
          if (!pen) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          pen = true;
        }
        ctx.strokeStyle = 'rgba(255,190,90,0.16)';
        ctx.stroke();
        ctx.beginPath();
        pen = false;
        for (let lat = -90; lat <= 90; lat += 6) {
          const [x, y, z] = proj(vec(lat, lon + 180));
          if (z < -0.05) {
            pen = false;
            continue;
          }
          if (!pen) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          pen = true;
        }
        ctx.stroke();
      }
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let pen = false;
        for (let lon = 0; lon <= 360; lon += 6) {
          const [x, y, z] = proj(vec(lat, lon));
          if (z < -0.05) {
            pen = false;
            continue;
          }
          if (!pen) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          pen = true;
        }
        ctx.strokeStyle = lat === 0 ? 'rgba(255,210,120,0.35)' : 'rgba(255,190,90,0.14)';
        ctx.stroke();
      }

      // 육지
      for (const p of land) {
        const [x, y, z] = proj(p);
        if (z < -0.15) {
          ctx.fillStyle = 'rgba(255,170,60,0.06)';
          ctx.fillRect(x, y, 1, 1);
          continue;
        }
        const a = 0.35 + 0.65 * z;
        ctx.fillStyle = `rgba(255,${185 + Math.round(45 * z)},${80 + Math.round(70 * z)},${a})`;
        const s = 1.4 + z * 1.4;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }

      // 파편 빛줄기
      ctx.lineWidth = 1.3;
      for (let k = 0; k < streaks.length; k++) {
        const s = streaks[k];
        const flick = 0.5 + 0.5 * Math.sin(t * (0.8 + (k % 7) * 0.3) + k);
        ctx.beginPath();
        let pen = false;
        let zsum = 0;
        for (let d = 0; d <= s.len; d += 3) {
          const [x, y, z] = proj(vec(s.lat, s.lon + d), s.rr);
          zsum += z;
          if (!pen) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          pen = true;
        }
        const z = zsum / (s.len / 3 + 1);
        ctx.strokeStyle = `rgba(255,${200 + Math.round(30 * z)},120,${(z > 0 ? 0.75 : 0.15) * flick})`;
        ctx.stroke();
      }

      // 궤도 고리
      const qs = qRef.current;
      const orbitR = [1.32, 1.55];
      ctx.lineWidth = 0.8;
      for (let ring = 0; ring < 2; ring++) {
        ctx.beginPath();
        for (let a = 0; a <= 360; a += 4) {
          const ang = a * D2R;
          const [x, y] = proj([Math.cos(ang) * orbitR[ring], Math.sin(ang) * 0.18 * (ring ? -1 : 1), Math.sin(ang) * orbitR[ring]]);
          if (a === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = 'rgba(255,200,110,0.22)';
        ctx.stroke();
      }

      // 기업 노드
      const pts: [number, number, number][] = [];
      const nodeHits: typeof hits.current = [];
      const labels: [number, number][] = [];
      PLACES.forEach((pl, i) => {
        let p: [number, number, number];
        if (pl.kind === 'earth') p = proj(vec(pl.lat, pl.lon), 1.01);
        else {
          const ang = pl.angle + t * (pl.ring ? 0.05 : 0.09);
          const r = orbitR[pl.ring];
          p = proj([Math.cos(ang) * r, Math.sin(ang) * 0.18 * (pl.ring ? -1 : 1), Math.sin(ang) * r]);
        }
        pts.push(p);
        const q = qs[i];
        const chg = q ? q.chgPct : 0;
        const [x, y, z] = p;
        const front = z > -0.1;
        const base = 1.6 + Math.sqrt(COMPANIES[i].capT) * 0.9;
        const col = chg > 0 ? [255, 96, 110] : chg < 0 ? [90, 160, 255] : [255, 220, 150];
        const a = front ? 0.95 : 0.25;
        const beat = Math.abs(chg) > 2 ? 1 + 0.35 * Math.sin(t * 5 + i) : 1;
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${a})`;
        ctx.beginPath();
        ctx.arc(x, y, base * 0.6 * beat, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${a * 0.5})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(x, y, base * 1.6 * beat, 0, TAU);
        ctx.stroke();
        if (front) {
          nodeHits.push({ x, y, r: Math.max(14, base * 2), t: COMPANIES[i].ticker });
          const lx = x + base + 3;
          const ly = y - 3;
          const free = !labels.some(([ax, ay]) => Math.abs(ax - lx) < 34 && Math.abs(ay - ly) < 11);
          if (free && z > 0.1 && (!small || COMPANIES[i].capT >= 5 || Math.abs(chg) >= 3)) {
            labels.push([lx, ly]);
            ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.fillStyle = `rgba(255,230,180,${0.35 + 0.6 * Math.max(0, z)})`;
            ctx.fillText(COMPANIES[i].ticker, lx, ly);
          }
        }
      });
      hits.current = nodeHits;

      // 뉴스 신호: 노드에서 핵으로, 또는 노드 사이 호
      pulses.current = pulses.current.filter((p) => now - p.t0 < 2600);
      for (const p of pulses.current) {
        const k = (now - p.t0) / 2600;
        if (k < 0) continue;
        const a = pts[p.i];
        const b = p.j !== null ? pts[p.j] : [cx, cy, 1];
        const mx = (a[0] + b[0]) / 2 + (cy - (a[1] + b[1]) / 2) * 0.25;
        const my = (a[1] + b[1]) / 2 - R * 0.35;
        const col = p.up ? '255,110,120' : '110,170,255';
        ctx.strokeStyle = `rgba(${col},${0.5 * (1 - k)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.quadraticCurveTo(mx, my, b[0], b[1]);
        ctx.stroke();
        const u = Math.min(1, k * 1.6);
        const px = (1 - u) * (1 - u) * a[0] + 2 * (1 - u) * u * mx + u * u * b[0];
        const py = (1 - u) * (1 - u) * a[1] + 2 * (1 - u) * u * my + u * u * b[1];
        ctx.fillStyle = `rgba(255,240,200,${1 - k})`;
        ctx.beginPath();
        ctx.arc(px, py, 2.4, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = `rgba(${col},${0.8 * (1 - k)})`;
        ctx.beginPath();
        ctx.arc(a[0], a[1], 4 + k * 26, 0, TAU);
        ctx.stroke();
      }

      // 핵
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.22);
      core.addColorStop(0, 'rgba(255,250,230,0.95)');
      core.addColorStop(0.25, 'rgba(255,210,120,0.45)');
      core.addColorStop(1, 'rgba(255,160,40,0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.22 * (1 + 0.06 * Math.sin(t * 2.2)), 0, TAU);
      ctx.fill();

      // 가로 섬광
      const flare = ctx.createLinearGradient(cx - R * 1.8, cy, cx + R * 1.8, cy);
      flare.addColorStop(0, 'rgba(120,190,255,0)');
      flare.addColorStop(0.5, 'rgba(200,230,255,0.35)');
      flare.addColorStop(1, 'rgba(120,190,255,0)');
      ctx.fillStyle = flare;
      ctx.fillRect(cx - R * 1.8, cy - 0.75, R * 3.6, 1.5);
      ctx.globalCompositeOperation = 'source-over';
    };
    raf = requestAnimationFrame(draw);

    const click = (ev: MouseEvent) => {
      const r = cv.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      let best: { d: number; t: string } | null = null;
      for (const hh of hits.current) {
        const d = Math.hypot(hh.x - x, hh.y - y);
        if (d <= hh.r && (!best || d < best.d)) best = { d, t: hh.t };
      }
      if (best) onPickRef.current(best.t);
    };
    cv.addEventListener('click', click);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener('click', click);
    };
  }, []);

  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  return <canvas ref={ref} className="holo-canvas" aria-label="NUCA 시장 홀로그램 지구. 점을 누르면 종목으로 들어갑니다" />;
}
