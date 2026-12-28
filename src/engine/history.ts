// 과거 차트 생성 (엔진 5장). RE5 개장부터 첫 실행 직전 종가까지 일봉을 만든다.
//  1. 지수 키프레임 사이를 브라운 다리로 채운다.
//  2. 원자재(VIB·UNO)를 먼저 만든다.
//  3. 종목 = 베타 × 지수 + 섹터 + 원자재 노출 + 고유 노이즈 + 시대별 초과성장 + 사건 반응.
//  4. 끝점을 V5 기준가에 고정하고, 공통 보정으로 지수가 키프레임을 정확히 지나게 한다.

import { ALL_COMPANIES, COMPANIES, N, SECTOR_LIST, type Company, exposureCoefs, floatRatios, setListedCount, sharesOf, sectorLoadings, type SectorCode } from './data/companies';
import {
  HISTORY_EVENTS,
  HISTORY_VOL_WINDOWS,
  INDEX_AT_GENESIS,
  INDEX_KEYFRAMES,
  UNO_KEYFRAMES,
  UNO_START,
  VIB_KEYFRAMES,
  type Grade,
} from './data/world';
import { parseYmd, tradingDaysBetween, ymdKey, type YMD } from './calendar';
import { Rng, STREAM, strKey } from './rng';
import { LISTINGS, listedBy, listingOf } from './listings';
import { cappedWeights } from './indexCalc';

export interface DailySeries {
  open: Float32Array;
  high: Float32Array;
  low: Float32Array;
  close: Float32Array;
  volume: Float32Array;
  /** 상장 첫 날의 인덱스 (그 전 값은 0) */
  first: number;
}

export interface EventMarker {
  id: string;
  day: string;
  grade: Grade;
  title: string;
  summary: string;
  tickers: string[];
}

/** 종목 고유 난수. 옮겨 온 회사는 상장 순서가 바뀌어도 차트가 그대로이게 티커로 정한다 */
const ownKey = (c: Company, i: number) => (listingOf(c.ticker)?.transfer ? strKey(c.ticker) : i);
/** 차트가 시작하는 날: 옮겨 온 회사는 옛 거래소에 상장한 날 */
const chartFrom = (c: Company) => listingOf(c.ticker)?.transfer?.since ?? c.listed;

export interface HistoryData {
  days: string[];
  stocks: DailySeries[];
  index: DailySeries;
  vib: Float32Array;
  uno: Float32Array;
  events: EventMarker[];
  /** 공통 보정 폭 (검증용) */
  correctionRange: [number, number];
}

const HIST_START: YMD = { y: 2005, m: 1, d: 3 };

function dayIndexOf(days: string[], key: string, fallbackLast: number): number {
  // key 이후 첫 거래일 (없으면 마지막)
  let lo = 0;
  let hi = days.length - 1;
  if (key > days[hi]) return fallbackLast;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (days[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 키프레임 사이 브라운 다리 (로그). volMul은 날짜별 하루 변동성. */
function bridgePath(n: number, frames: [number, number][], vol: (d: number) => number, rng: Rng): Float64Array {
  const w = new Float64Array(n);
  for (let d = 1; d < n; d++) w[d] = w[d - 1] + vol(d) * rng.t4();
  const out = new Float64Array(n);
  out.fill(NaN);
  for (let k = 0; k + 1 < frames.length; k++) {
    const [a, la] = frames[k];
    const [b, lb] = frames[k + 1];
    if (b <= a) continue;
    for (let d = a; d <= b; d++) {
      const f = (d - a) / (b - a);
      out[d] = la + (lb - la) * f + (w[d] - w[a]) - f * (w[b] - w[a]);
    }
  }
  return out;
}

function framesFrom(days: string[], kf: [string, number][], lastValue?: number): [number, number][] {
  const last = days.length - 1;
  const lastKey = days[last];
  const out: [number, number][] = [];
  for (const [key, v] of kf) {
    if (key === 'GENESIS') continue;
    if (key > lastKey) continue;
    const i = dayIndexOf(days, key, last);
    if (out.length && out[out.length - 1][0] >= i) continue;
    out.push([i, Math.log(v)]);
  }
  const genesis = kf.find(([k]) => k === 'GENESIS');
  const endV = lastValue ?? (genesis ? genesis[1] : undefined);
  if (endV !== undefined) {
    if (out.length && out[out.length - 1][0] === last) out[out.length - 1][1] = Math.log(endV);
    else out.push([last, Math.log(endV)]);
  }
  return out;
}

function volWindowMul(days: string[]): Float64Array {
  const m = new Float64Array(days.length).fill(1);
  for (const [s, e, mul] of HISTORY_VOL_WINDOWS) {
    for (let d = 0; d < days.length; d++) if (days[d] >= s && days[d] <= e) m[d] = Math.max(m[d], mul);
  }
  return m;
}

function eraOf(day: string): 0 | 1 | 2 {
  if (day < '2015-01-01') return 0;
  if (day < '2021-01-01') return 1;
  return 2;
}

/** 과거 차트. 그 뒤에 공모 상장하는 회사는 빈 일봉으로 자리만 잡아 두고, 옮겨 올 회사는 옛 거래소 차트를 넣어 둔다 */
export function generateHistory(seed: number, lastDay: YMD): HistoryData {
  const now = N;
  setListedCount(ALL_COMPANIES.filter((c) => listedBy(c.ticker, ymdKey(lastDay))).length);
  try {
    const outside = new Map<string, DailySeries>();
    const h = buildHistory(seed, lastDay, outside);
    for (const c of ALL_COMPANIES.slice(h.stocks.length)) h.stocks.push(outside.get(c.ticker) ?? emptySeries(h.days.length, h.days.length));
    return h;
  } finally {
    setListedCount(now);
  }
}

function buildHistory(seed: number, lastDay: YMD, outside: Map<string, DailySeries>): HistoryData {
  const ymds = tradingDaysBetween(HIST_START, lastDay);
  const days = ymds.map(ymdKey);
  const n = days.length;
  const last = n - 1;
  const volMul = volWindowMul(days);

  // 1. 지수 목표 경로
  const idxFrames = framesFrom(days, INDEX_KEYFRAMES, days[last] > '2025-12-31' ? INDEX_AT_GENESIS : undefined);
  const T = bridgePath(n, idxFrames, (d) => 0.0085 * volMul[d], Rng.of(seed, STREAM.history, strKey('index')));
  // 키프레임이 끝까지 없으면(이론상) 마지막 값을 유지
  for (let d = 1; d < n; d++) if (Number.isNaN(T[d])) T[d] = T[d - 1];

  // 2. 원자재
  const V = bridgePath(n, framesFrom(days, VIB_KEYFRAMES), (d) => 0.017 * Math.sqrt(volMul[d]), Rng.of(seed, STREAM.history, strKey('vib')));
  const unoStart = dayIndexOf(days, UNO_START, last);
  const U = bridgePath(n, framesFrom(days, UNO_KEYFRAMES), (d) => 0.026 * Math.sqrt(volMul[d]), Rng.of(seed, STREAM.history, strKey('uno')));
  for (let d = 0; d < unoStart; d++) U[d] = U[unoStart];
  for (let d = 1; d < n; d++) {
    if (Number.isNaN(V[d])) V[d] = V[d - 1];
    if (Number.isNaN(U[d])) U[d] = U[d - 1];
  }

  // 장기 추세(로그 직선)와 그 둘레의 흔들림을 나눈다. 베타는 흔들림에만 곱한다.
  // 그래야 장기 성장률은 이익 성장(시대별 초과성장)이 정하고, 베타는 단기 민감도만 뜻한다.
  const trend = new Float64Array(n);
  for (let d = 0; d < n; d++) trend[d] = T[0] + ((T[last] - T[0]) * d) / last;

  // 3. 섹터 경로 (평균 회귀, 끝점 0)
  const sectorPath: Partial<Record<SectorCode, Float64Array>> = {};
  for (const s of [...SECTOR_LIST, 'FIN' as SectorCode]) {
    const rng = Rng.of(seed, STREAM.history, STREAM.sector, strKey(s));
    sectorPath[s] = ouPinned(n, 0.0055, 504, volMul, rng);
  }

  // 4. 종목 원경로 (로그)
  const rawPath = (c: Company, i: number): Float64Array => {
    const past = listingOf(c.ticker)?.transfer?.past;
    const e = exposureCoefs(c);
    const loads = sectorLoadings(c);
    const rng = Rng.of(seed, STREAM.history, STREAM.idio, ownKey(c, i));
    const p = new Float64Array(n);
    // 고유 노이즈 (평균 회귀, 끝점 0)
    const iw = ouPinned(n, c.idio / Math.sqrt(252), 252, volMul, rng);
    // 시대별 초과성장 (끝에서 거꾸로 누적)
    const alpha = new Float64Array(n);
    for (let d = last - 1; d >= 0; d--) alpha[d] = alpha[d + 1] - c.eraAlpha[eraOf(days[d + 1])] / 252;
    // 사건 초과 반응
    const ev = new Float64Array(n);
    for (const h of HISTORY_EVENTS) {
      const r = h.reactions[c.ticker] ?? past?.[h.id];
      if (r === undefined) continue;
      const excess = Math.log(1 + r) - Math.log(1 + h.rest);
      const s = dayIndexOf(days, h.start, last);
      const en = Math.max(s, dayIndexOf(days, h.end, last));
      const rec = h.recoverDays?.[c.ticker];
      for (let d = 0; d < n; d++) {
        let ramp = d < s ? 0 : d >= en ? 1 : (d - s + 1) / (en - s + 1);
        if (rec && d > en) ramp *= Math.max(0, 1 - (d - en) / rec);
        ev[d] += excess * ramp;
      }
    }
    const lnBase = Math.log(c.price);
    for (let d = 0; d < n; d++) {
      let sec = 0;
      for (const [s, g] of Object.entries(loads)) sec += (g ?? 0) * sectorPath[s as SectorCode]![d];
      p[d] =
        lnBase +
        (trend[d] - trend[last]) +
        c.beta * (T[d] - trend[d] - (T[last] - trend[last])) +
        e.vib * (V[d] - V[last]) +
        e.uno * (U[d] - U[last]) +
        sec +
        iw[d] +
        alpha[d] +
        (ev[d] - ev[last]);
    }
    return p;
  };
  const lnP = COMPANIES.map(rawPath);
  const first = COMPANIES.map((c) => dayIndexOf(days, c.listed, last));

  // 5. 원경로로 지수를 만들고, 키프레임과의 차이를 모든 종목에 공통으로 보정한다.
  const fr = floatRatios();
  const shares = COMPANIES.map(sharesOf);
  const lnIraw = new Float64Array(n);
  lnIraw[0] = Math.log(1000);
  for (let d = 1; d < n; d++) {
    const caps: number[] = [];
    for (let i = 0; i < N; i++) caps.push(first[i] <= d - 1 ? shares[i] * fr[i] * Math.exp(lnP[i][d - 1]) : 0);
    const w = cappedWeights(caps, 0.1);
    let ratio = 0;
    for (let i = 0; i < N; i++) if (w[i] > 0) ratio += w[i] * Math.exp(lnP[i][d] - lnP[i][d - 1]);
    lnIraw[d] = lnIraw[d - 1] + Math.log(ratio);
  }
  const corr = new Float64Array(n);
  const endGap = T[last] - lnIraw[last];
  let cmin = Infinity;
  let cmax = -Infinity;
  for (let d = 0; d < n; d++) {
    corr[d] = T[d] - lnIraw[d] - endGap;
    cmin = Math.min(cmin, corr[d]);
    cmax = Math.max(cmax, corr[d]);
  }
  for (let i = 0; i < N; i++) for (let d = 0; d < n; d++) lnP[i][d] += corr[d];

  // 6. 일봉 OHLCV
  const candles = (c: Company, i: number, ln: Float64Array): DailySeries => {
    const rng = Rng.of(seed, STREAM.history, STREAM.volume, ownKey(c, i));
    const from = dayIndexOf(days, chartFrom(c), last);
    const all = sharesOf(c);
    const s = emptySeries(n, from);
    const sdDay = Math.sqrt(c.beta * c.beta * 0.16 * 0.16 + c.idio * c.idio) / Math.sqrt(252);
    for (let d = from; d < n; d++) {
      const close = round2(Math.exp(ln[d]));
      const prev = d > from ? s.close[d - 1] : close * Math.exp(0.004 * rng.normal());
      const open = round2(prev * Math.exp(0.25 * sdDay * volMul[d] * rng.normal()));
      const hi = Math.max(open, close) * Math.exp(Math.abs(rng.normal()) * 0.45 * sdDay * volMul[d]);
      const lo = Math.min(open, close) * Math.exp(-Math.abs(rng.normal()) * 0.45 * sdDay * volMul[d]);
      const ret = Math.abs(Math.log(close / prev));
      const turnover = 0.004 * (1 + 25 * ret) * Math.exp(0.35 * rng.normal()) * (volMul[d] > 1 ? 1.6 : 1);
      s.open[d] = open;
      s.close[d] = close;
      s.high[d] = round2(Math.max(hi, open, close));
      s.low[d] = round2(Math.min(lo, open, close));
      s.volume[d] = Math.round(all * turnover);
    }
    // 마지막 종가는 정확히 기준가
    s.close[last] = c.price;
    s.high[last] = Math.max(s.high[last], c.price);
    s.low[last] = Math.min(s.low[last], c.price);
    return s;
  };
  const stocks = COMPANIES.map((c, i) => candles(c, i, lnP[i]));
  // 아직 옛 거래소에 있는 회사: 지수에는 넣지 않고 차트만 만든다
  for (const { company: c, transfer } of LISTINGS) if (transfer && !COMPANIES.includes(c)) outside.set(c.ticker, candles(c, 0, rawPath(c, 0).map((v, d) => v + corr[d])));

  const index = emptySeries(n, 0);
  {
    const rng = Rng.of(seed, STREAM.history, strKey('index-ohlc'));
    for (let d = 0; d < n; d++) {
      const close = Math.exp(T[d]);
      const prev = d > 0 ? index.close[d - 1] : 1000;
      const open = d === 0 ? 1000 : prev * Math.exp(0.002 * volMul[d] * rng.normal());
      const sd = 0.0085 * volMul[d];
      index.close[d] = round2(close);
      index.open[d] = round2(open);
      index.high[d] = round2(Math.max(open, close) * Math.exp(Math.abs(rng.normal()) * 0.4 * sd));
      index.low[d] = round2(Math.min(open, close) * Math.exp(-Math.abs(rng.normal()) * 0.4 * sd));
      let vol = 0;
      for (let i = 0; i < N; i++) vol += stocks[i].volume[d] * stocks[i].close[d];
      index.volume[d] = vol;
    }
  }

  const vib = new Float32Array(n);
  const uno = new Float32Array(n);
  for (let d = 0; d < n; d++) {
    vib[d] = Math.round(Math.exp(V[d]));
    uno[d] = d < unoStart ? 0 : Math.round(Math.exp(U[d]));
  }

  const events: EventMarker[] = HISTORY_EVENTS.filter((h) => h.start <= days[last]).map((h) => ({
    id: h.id,
    day: days[dayIndexOf(days, h.start, last)],
    grade: h.grade,
    title: h.title,
    summary: h.summary,
    tickers: Object.keys(h.reactions),
  }));

  return { days, stocks, index, vib, uno, events, correctionRange: [cmin, cmax] };
}

/** 평균 회귀 노이즈. 끝점이 0이 되도록 끝에서부터 줄어드는 보정을 뺀다. */
function ouPinned(n: number, sd: number, halfLifeDays: number, volMul: Float64Array, rng: Rng): Float64Array {
  const k = Math.LN2 / halfLifeDays;
  const x = new Float64Array(n);
  for (let d = 1; d < n; d++) x[d] = x[d - 1] * (1 - k) + sd * Math.sqrt(volMul[d]) * rng.t4();
  const end = x[n - 1];
  for (let d = 0; d < n; d++) x[d] -= end * Math.exp(-k * (n - 1 - d));
  return x;
}

function emptySeries(n: number, first: number): DailySeries {
  return {
    open: new Float32Array(n),
    high: new Float32Array(n),
    low: new Float32Array(n),
    close: new Float32Array(n),
    volume: new Float32Array(n),
    first,
  };
}

export function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

export { parseYmd };
