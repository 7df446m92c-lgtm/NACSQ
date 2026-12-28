// 13F 공시: 분기 마지막 거래일의 보유 주식을 45일 안에 공개한다 (현실 미국 규칙).
// 보유 주식은 (시드, 기관, 종목, 분기)와 분기 말 종가, 클론 전쟁 여부로만 정해진다. 저장하지 않고 볼 때마다 계산한다.
// 공시가 나올 때의 기사와 주가 반응은 filingNews.ts가 맡는다.
import { addDays, etToUtc, isTradingDay, ymdKey, type YMD } from './calendar';
import { ALL_COMPANIES, ALL_INDEX, BASE_N, floatRatios, sharesOf } from './data/companies';
import { FILING_MIN, GOV_STAKE, INSTITUTIONS, LATER_VENTURES, OTHERS_OF_FLOAT, PUT_TARGETS, VENTURES, institutionOf, type InstType, type Institution } from './data/institutions';
import { listedBy, listingOf } from './listings';
import { Rng, strKey } from './rng';

/** 분기 번호 = 연도 × 4 + (0~3) */
export type Quarter = number;
export const quarterOf = (ymd: YMD): Quarter => ymd.y * 4 + Math.floor((ymd.m - 1) / 3);
export const quarterName = (q: Quarter) => `${Math.floor(q / 4)}년 ${(q % 4) + 1}분기`;

/** 분기 마지막 날 (달력 날짜) */
export function quarterEnd(q: Quarter): YMD {
  const m = (q % 4) * 3 + 3;
  return { y: Math.floor(q / 4), m, d: m === 3 || m === 12 ? 31 : 30 };
}

/** 마감일: 분기 끝에서 45일. 주말이나 휴장일이면 다음 거래일 */
export function deadline(q: Quarter): YMD {
  let d = addDays(quarterEnd(q), 45);
  while (!isTradingDay(d)) d = addDays(d, 1);
  return d;
}

/** 캘린더의 마감 일정 번호. 정리 기사와 이어진다 */
export const filingEventId = (q: Quarter) => `f13-${ymdKey(deadline(q))}`;

const TAG = strKey('13f');

/** 이 기관이 q분기 보유 내역을 내는 시각. 정규장이 끝난 뒤에 낸다 */
export function filedAt(seed: number, inst: Institution, q: Quarter): number {
  const r = Rng.of(seed, TAG, strKey(inst.key), q, 1);
  let day = deadline(q);
  if (!inst.late) for (let k = 3 + Math.floor(r.next() * 11); k > 0; ) if (isTradingDay((day = addDays(day, -1)))) k--;
  return etToUtc(day, 16 * 60 + 5 + Math.floor(r.next() * 85));
}

/** t 시각에 볼 수 있는 가장 새 분기 */
export function latestFiled(seed: number, inst: Institution, t: number): Quarter {
  const d = new Date(t);
  let q = quarterOf({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
  while (filedAt(seed, inst, q) > t) q--;
  return q;
}

/** 분기 말 종가 (ALL_COMPANIES 순서). 상장 전이면 0. war는 그 시각에 클론 전쟁 중인지 */
export type CloseAt = ((q: Quarter) => readonly number[]) & { war?: (t: number) => boolean };

/** 기사와 주가 반응, 상장사의 새 투자가 시작되는 분기 (2026년 4분기 공시부터) */
export const FIRST_QUARTER: Quarter = 2026 * 4 + 3;

/** 상장사의 새 투자: 어느 회사가 누구 지분을 언제부터 언제 전까지 갖나 */
export interface Venture {
  corp: string;
  ticker: string;
  field: string;
  own: number;
  from: Quarter;
  until: Quarter;
}
const ventureCache = new Map<string, Venture | null>();
/** from 분기에 시작한 투자. 없는 분기도 있다 */
function ventureOf(seed: number, from: Quarter): Venture | null {
  if (from < FIRST_QUARTER) return null;
  const key = `${seed}|${from}`;
  let v = ventureCache.get(key);
  if (v === undefined) {
    const r = Rng.of(seed, TAG, strKey('venture'), from);
    v = null;
    if (r.chance(0.65)) {
      // 요 몇 년 사이 이미 고른 짝은 뺀다
      const used = Array.from({ length: LONGEST }, (_, k) => ventureOf(seed, from - 1 - k)).map((x) => x && `${x.corp}|${x.ticker}`);
      const [corp, ticker, field] = r.pick((from >= LATER_FROM ? [...VENTURES, ...LATER_VENTURES] : VENTURES).filter(([a, b]) => !used.includes(`${a}|${b}`)));
      v = { corp, ticker, field, own: Math.round(r.range(8, 30)) / 1000, from, until: from + r.int(3, LONGEST) };
    }
    ventureCache.set(key, v);
  }
  return v;
}
const LONGEST = 8;
const LATER_FROM: Quarter = 2027 * 4;
/** q분기 말에 이 상장사가 갖고 있는 새 투자 */
export function venturesAt(seed: number, corp: string, q: Quarter): Venture[] {
  return Array.from({ length: LONGEST }, (_, k) => ventureOf(seed, q - k)).filter((v): v is Venture => v !== null && v.corp === corp && q < v.until);
}

/** 클론 전쟁이 이어지는 동안 군수·조선 주식을 늘리는 곳 */
const WAR_BUYERS = new Set(['republic', 'clan']);
const WAR_STOCKS = new Set(ALL_COMPANIES.filter((c) => c.sector === 'DEF' || c.ticker === 'KUAT').map((c) => c.ticker));

/** 정해 둔 유통 주식 비율. 새로 상장한 회사는 공모 물량 기준 */
const FLOAT = floatRatios();

/** 첫 실행 직전 기준가로 잡은 주식 수 */
const baseCache = new Map<string, Float64Array>();
function baseShares(inst: Institution): Float64Array {
  const hit = baseCache.get(inst.key);
  if (hit) return hit;
  const out = new Float64Array(ALL_COMPANIES.length);
  const weight = ALL_COMPANIES.map((c, i) => {
    if (inst.picks) return inst.picks[c.ticker] ?? 0;
    if (!inst.tilt) return 0;
    const { names, sectors, rest } = inst.tilt;
    return c.capT * FLOAT[i] * (names?.[c.ticker] ?? sectors?.[c.sector] ?? rest ?? 1);
  });
  // 비중은 처음부터 있던 회사로 맞춘다. 그래야 새 회사가 상장해도 다른 종목 수가 그대로다
  const sum = weight.slice(0, BASE_N).reduce((a, b) => a + b, 0);
  ALL_COMPANIES.forEach((c, i) => {
    const founder = listingOf(c.ticker)?.s1.holders.find(([n]) => n === inst.name)?.[1];
    if (founder) out[i] = founder * sharesOf(c);
    else if (inst.stakes) out[i] = (inst.stakes[c.ticker] ?? 0) * sharesOf(c);
    else if (sum > 0) out[i] = (inst.sizeT * 1e12 * weight[i]) / sum / c.price;
  });
  baseCache.set(inst.key, out);
  return out;
}

/** 이어지는 표준정규 값. 한 분기에 30%씩 새 값으로 바뀐다 */
function mood(seed: number, inst: string, ticker: string, q: Quarter): number {
  let s = 0;
  for (let j = 0, w = 1; j < 10; j++, w *= 0.7) s += w * Rng.of(seed, TAG, strKey(inst), strKey(ticker), q - j).normal();
  return s * Math.sqrt(1 - 0.49);
}

/** q분기 말 보유 주식 수 (ALL_COMPANIES 순서) */
export function sharesAt(seed: number, inst: Institution, q: Quarter, closeAt: CloseAt): number[] {
  const base = baseShares(inst);
  const now = closeAt(q);
  const before = closeAt(q - 1);
  const moves = now.map((p, i) => (p > 0 && before[i] > 0 ? Math.log(p / before[i]) : NaN));
  const known = moves.filter(Number.isFinite);
  const avg = known.reduce((a, b) => a + b, 0) / Math.max(1, known.length);
  const war = WAR_BUYERS.has(inst.key) && !!closeAt.war?.(etToUtc(quarterEnd(q), 16 * 60));
  const extra = inst.type === '상장사' ? venturesAt(seed, inst.key, q) : [];
  return ALL_COMPANIES.map((c, i) => {
    const v = extra.find((x) => x.ticker === c.ticker);
    if (v && now[i] > 0) return Math.round(v.own * sharesOf(c));
    if (!base[i] || !(now[i] > 0)) return 0;
    const m = mood(seed, inst.key, c.ticker, q);
    if (inst.exit !== undefined && m < inst.exit) return 0;
    const rel = Number.isFinite(moves[i]) ? Math.max(-0.5, Math.min(0.5, moves[i] - avg)) : 0;
    let x = inst.turn * m + inst.chase * rel;
    if (war && WAR_STOCKS.has(c.ticker)) x += 0.3;
    if (inst.step) x = Math.round(x / inst.step) * inst.step;
    return Math.round(base[i] * Math.exp(x));
  });
}

export interface OptionLine {
  ticker: string;
  side: 'call' | 'put';
  /** 기초 주식 수 */
  shares: number;
  /** 기초 주식 평가액 */
  value: number;
}

export function optionsAt(seed: number, inst: Institution, q: Quarter, closeAt: CloseAt): OptionLine[] {
  const px = closeAt(q);
  const line = (ticker: string, side: OptionLine['side'], value: number): OptionLine => {
    const p = px[ALL_INDEX[ticker]];
    const shares = Math.round(value / p / 100) * 100;
    return { ticker, side, shares, value: shares * p };
  };
  if (inst.options === 'puts') {
    // 표적 셋을 두 분기쯤 들고 간다. 바뀌는 때는 서로 어긋난다
    const out: string[] = [];
    for (let k = 0; k < 3; k++) {
      const pool = PUT_TARGETS.filter((_, j) => j % 3 === k);
      out.push(pool[Math.floor(Rng.of(seed, TAG, strKey('put'), k, Math.floor((q + k) / 2)).next() * pool.length)]);
    }
    return out.filter((t) => px[ALL_INDEX[t]] > 0).map((t, k) => line(t, 'put', inst.sizeT * 1e12 * [0.45, 0.33, 0.22][k] * Math.exp(inst.turn * mood(seed, inst.key, t, q))));
  }
  if (inst.options === 'mm') {
    const sh = sharesAt(seed, inst, q, closeAt);
    const top = sh.map((n, i) => ({ i, v: n * px[i] })).sort((a, b) => b.v - a.v).slice(0, 5);
    return top.flatMap(({ i, v }) =>
      (['call', 'put'] as const).map((side) => line(ALL_COMPANIES[i].ticker, side, v * 0.4 * Math.exp(0.3 * mood(seed, `${inst.key}-${side}`, ALL_COMPANIES[i].ticker, q)))),
    );
  }
  return [];
}

// ── 화면에 보내는 모양 ──
export type Change = 'new' | 'add' | 'cut' | 'same';
export interface InstRow {
  key: string;
  name: string;
  type: InstType;
  about: string;
  quarter: Quarter;
  filed: number;
  /** 주식 평가액 (옵션 제외). 분기 말 종가 */
  value: number;
  prevValue: number;
  /** 옵션 기초 주식 평가액 */
  optionValue: number;
  count: number;
  /** 가장 많이 가진 종목 셋 */
  top: string[];
}
export interface FilingBoard {
  rows: InstRow[];
  /** 가장 많은 기관이 이미 낸 분기 */
  quarter: Quarter;
  /** 기관이 늘린·줄인 종목. 지수·호가·초단타처럼 의견이 없는 곳은 뺀다 */
  moves: { ticker: string; up: number; down: number }[];
  next: { quarter: Quarter; deadline: number; filed: number; total: number };
}
export interface HoldingLine {
  ticker: string;
  shares: number;
  prevShares: number;
  value: number;
  /** 이 기관 주식 평가액에서 차지하는 비중 */
  weight: number;
  /** 회사 전체 주식에서 차지하는 비율 */
  own: number;
  change: Change;
}
export interface InstView {
  row: InstRow;
  holdings: HoldingLine[];
  sold: { ticker: string; prevShares: number; prevValue: number }[];
  options: OptionLine[];
  /** 최근 6개 분기 평가액 */
  past: { quarter: Quarter; value: number }[];
}
export interface HolderLine {
  key: string;
  name: string;
  type: InstType;
  quarter: Quarter;
  shares: number;
  value: number;
  own: number;
  prevShares: number;
  change: Change;
}
export interface HoldersView {
  ticker: string;
  holders: HolderLine[];
  /** 다 판 기관 */
  left: { key: string; name: string; type: InstType }[];
  /** 13F를 낸 기관 전체의 지분 (이름을 적지 않는 기관 포함) */
  total: number;
  gov: number;
  puts: { key: string; name: string; value: number }[];
}

export const changeOf = (now: number, before: number): Change => (!before ? (now ? 'new' : 'same') : now > before * 1.002 ? 'add' : now < before * 0.998 ? 'cut' : 'same');
const NO_VIEW: InstType[] = ['패시브', '마켓메이커', '퀀트', 'ETF'];
const total = (sh: readonly number[], px: readonly number[]) => sh.reduce((s, n, i) => s + n * px[i], 0);

function rowOf(seed: number, inst: Institution, q: Quarter, closeAt: CloseAt): InstRow {
  const px = closeAt(q);
  const sh = sharesAt(seed, inst, q, closeAt);
  const opt = optionsAt(seed, inst, q, closeAt);
  const by = sh.map((n, i) => ({ t: ALL_COMPANIES[i].ticker, v: n * px[i] })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  return {
    key: inst.key,
    name: inst.name,
    type: inst.type,
    about: inst.about,
    quarter: q,
    filed: filedAt(seed, inst, q),
    value: total(sh, px),
    prevValue: total(sharesAt(seed, inst, q - 1, closeAt), closeAt(q - 1)),
    optionValue: opt.reduce((s, o) => s + o.value, 0),
    count: by.length,
    top: (by.length ? by.map((x) => x.t) : opt.map((o) => o.ticker)).slice(0, 3),
  };
}

export function filingBoard(seed: number, now: number, closeAt: CloseAt): FilingBoard {
  const rows = INSTITUTIONS.map((x) => rowOf(seed, x, latestFiled(seed, x, now), closeAt)).filter((r) => r.value + r.optionValue >= FILING_MIN);
  const seen = new Map<Quarter, number>();
  for (const r of rows) seen.set(r.quarter, (seen.get(r.quarter) ?? 0) + 1);
  const quarter = [...seen].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  const moves = ALL_COMPANIES.map((c) => ({ ticker: c.ticker, up: 0, down: 0 }));
  for (const r of rows) {
    if (r.quarter !== quarter || NO_VIEW.includes(r.type)) continue;
    const inst = institutionOf(r.key)!;
    const a = sharesAt(seed, inst, quarter, closeAt);
    const b = sharesAt(seed, inst, quarter - 1, closeAt);
    a.forEach((n, i) => {
      if (n > b[i] * 1.002) moves[i].up++;
      else if (n < b[i] * 0.998) moves[i].down++;
    });
  }
  // 지금 접수 중이거나 다음에 접수할 분기
  let nq = Math.min(...rows.map((r) => r.quarter));
  while (INSTITUTIONS.every((x) => filedAt(seed, x, nq) <= now)) nq++;
  const next = { quarter: nq, deadline: etToUtc(deadline(nq), 17 * 60 + 30), filed: INSTITUTIONS.filter((x) => filedAt(seed, x, nq) <= now).length, total: INSTITUTIONS.length };
  return { rows: rows.sort((a, b) => (b.value || b.optionValue) - (a.value || a.optionValue)), quarter, moves: moves.filter((m) => m.up || m.down), next };
}

export function institutionView(seed: number, key: string, now: number, closeAt: CloseAt): InstView | null {
  const inst = institutionOf(key);
  if (!inst) return null;
  const q = latestFiled(seed, inst, now);
  const px = closeAt(q);
  const pp = closeAt(q - 1);
  const sh = sharesAt(seed, inst, q, closeAt);
  const pv = sharesAt(seed, inst, q - 1, closeAt);
  const sum = total(sh, px);
  const holdings = sh
    .map((n, i): HoldingLine => ({ ticker: ALL_COMPANIES[i].ticker, shares: n, prevShares: pv[i], value: n * px[i], weight: sum ? (n * px[i]) / sum : 0, own: n / sharesOf(ALL_COMPANIES[i]), change: changeOf(n, pv[i]) }))
    .filter((h) => h.shares > 0)
    .sort((a, b) => b.value - a.value);
  const sold = pv.map((n, i) => ({ ticker: ALL_COMPANIES[i].ticker, prevShares: n, prevValue: n * pp[i], now: sh[i] })).filter((x) => x.prevShares > 0 && !x.now).map(({ now: _, ...x }) => x);
  const past = Array.from({ length: 6 }, (_, k) => q - 5 + k).map((k) => ({ quarter: k, value: total(sharesAt(seed, inst, k, closeAt), closeAt(k)) || optionsAt(seed, inst, k, closeAt).reduce((s, o) => s + o.value, 0) }));
  return { row: rowOf(seed, inst, q, closeAt), holdings, sold, options: optionsAt(seed, inst, q, closeAt), past };
}

export function holdersOf(seed: number, ticker: string, now: number, closeAt: CloseAt): HoldersView | null {
  const i = ALL_INDEX[ticker];
  if (i === undefined) return null;
  const all = sharesOf(ALL_COMPANIES[i]);
  const holders: HolderLine[] = [];
  const left: HoldersView['left'] = [];
  const puts: HoldersView['puts'] = [];
  for (const inst of INSTITUTIONS) {
    const q = latestFiled(seed, inst, now);
    const n = sharesAt(seed, inst, q, closeAt)[i];
    const b = sharesAt(seed, inst, q - 1, closeAt)[i];
    const id = { key: inst.key, name: inst.name, type: inst.type };
    if (n) holders.push({ ...id, quarter: q, shares: n, value: n * closeAt(q)[i], own: n / all, prevShares: b, change: changeOf(n, b) });
    else if (b) left.push(id);
    if (inst.options === 'puts') for (const o of optionsAt(seed, inst, q, closeAt)) if (o.ticker === ticker) puts.push({ key: inst.key, name: inst.name, value: o.value });
  }
  holders.sort((a, b) => b.shares - a.shares);
  const gov = GOV_STAKE[ticker] ?? 0;
  const others = holders.length ? Math.min(FLOAT[i], 1 - gov) * OTHERS_OF_FLOAT : 0;
  return { ticker, holders, left, total: holders.reduce((s, h) => s + h.own, 0) + others, gov, puts };
}

/** 과거 일봉과 실행 뒤 일봉에서 분기 말 종가를 찾는다 */
export function closeFinder(days: readonly string[], hist: readonly { close: ArrayLike<number>; first: number }[], live: readonly (readonly { day: string; c: number }[] | undefined)[]): CloseAt {
  const cache = new Map<Quarter, number[]>();
  return (q) => {
    const hit = cache.get(q);
    if (hit) return hit;
    const end = ymdKey(quarterEnd(q));
    let d = days.length - 1;
    while (d >= 0 && days[d] > end) d--;
    const out = ALL_COMPANIES.map((c, i) => {
      if (!listedBy(c.ticker, end)) return 0;
      const bars = live[i] ?? [];
      for (let k = bars.length - 1; k >= 0; k--) if (bars[k].day <= end) return bars[k].c;
      return hist[i] && d >= hist[i].first ? hist[i].close[d] : 0;
    });
    cache.set(q, out);
    return out;
  };
}
