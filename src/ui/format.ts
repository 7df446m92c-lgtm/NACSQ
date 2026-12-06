// 숫자·시각 표기
import { formatKst } from '../engine/calendar';

const nf2 = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });

export const price = (v: number) => (Number.isFinite(v) ? nf2.format(v) : '—');
export const int = (v: number) => (Number.isFinite(v) ? nf0.format(v) : '—');

export function pct(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return '—';
  const s = (v * 100).toFixed(digits);
  return v > 0 ? `+${s}%` : `${s}%`;
}

/** 이미 % 단위인 값 (엔진의 chgPct 등) */
export function pp(v: number, digits = 2): string {
  return pct(v / 100, digits);
}

export function signed(v: number, f = price): string {
  if (!Number.isFinite(v)) return '—';
  return v > 0 ? `+${f(v)}` : f(v);
}

/** 큰 금액: 만·억·조 */
export function big(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  // 반올림하면 다음 단위가 되는 값(예: 9999.6만)은 다음 단위로 쓴다
  if (a >= 0.9995e12) return `${sign}${(a / 1e12).toFixed(2)}조`;
  if (a >= 0.9995e8) return `${sign}${(a / 1e8).toFixed(a >= 1e10 ? 0 : a >= 1e9 ? 1 : 2)}억`;
  if (a >= 1e4) return `${sign}${(a / 1e4).toFixed(a >= 1e6 ? 0 : 1)}만`;
  return `${sign}${nf0.format(a)}`;
}

/** 오르면 빨강, 내리면 파랑 (한국식) */
export const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : 'flat');

export function clock(t: number): string {
  return formatKst(t);
}

/** "14:32" (한국 시각) */
export function hm(t: number): string {
  const d = new Date(t + 9 * 3600_000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** "3분 전", "어제 14:32" */
export function ago(t: number, now: number): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${hm(t)}`;
}

/** 남은 시간 "2:14:05" */
export function countdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
}
