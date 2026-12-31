// ETF 시세. 기초자산(지수·종목 묶음·선물·국채·NVX)에서 가격을 계산해 보여 준다.
//  - 하루 단위로 쌓는다: 오늘 가격 = 전 거래일 종가 × (1 + 배수 × 기초자산의 하루 수익률) × (1 − 하루 보수).
//    그래서 레버리지·인버스는 매일 배수를 다시 맞추고, 오르내림이 반복되면 손실이 저절로 쌓인다.
//  - 종목 묶음은 지수와 같은 날(3·6·9·12월 셋째 금요일 마감 뒤) 비중을 다시 맞추고, 그 사이에는 주식 수를 그대로 둔다.
//    새로 상장한 회사는 석 달(63거래일)이 지난 뒤 첫 정기 변경부터 담을 수 있다.
//  - 가격은 분배금을 뺀 값이다. 국채 이자와 커버드콜 옵션 수익은 분배율로만 보여 준다.
//  - 예전부터 있던 상품은 상장일부터 과거 차트를 만든다. 새해에 나오는 상품은 2026-12-31 종가를 기준가로 삼아 2027-01-04 정규장부터 거래하고(etfPlan.ts), 그전에는 기준가와 담을 종목만 보여 준다.
//  - 시장 상태에 저장하지 않는다. 배수 ETF가 마감 전에 종목을 밀어 내는 몫은 etfNews.ts가 따로 계산한다.
import { nvxAt, realizedVol } from './brief';
import { parseYmd } from './calendar';
import { ALL_COMPANIES, ALL_INDEX, floatRatios, sharesOf } from './data/companies';
import { EARN_STYLE } from './data/earningsStyle';
import { ETFS, ETF_INDEX, isNew, type EtfDef } from './data/etfs';
import { ETF_BASE_DAY, ETF_LAUNCH, etfDays, etfHeat, etfShare, etfSize, usualValue } from './etfPlan';
import { FUT_KEYS, type FutKey } from './futures';
import type { HistoryData } from './history';
import { cappedWeights } from './indexCalc';
import { listedBy } from './listings';
import { Rng, strKey } from './rng';
import type { Bar, DailyBar } from './types';

/** 돈을 빌리거나 맡길 때의 금리 (배수를 맞추는 비용) */
const RATE = 0.04;
/** 새로 상장한 회사를 담기까지 기다리는 거래일 */
const SEASON = 63;
const YEAR = 252;
/** 첫날은 데이마켓·프리마켓 몫까지 정규장에 몰린다. 하루를 더하면 일봉의 거래대금과 비슷해진다 */
const DEBUT = 1.2;

export interface EtfQuote {
  ticker: string;
  price: number;
  prev: number;
  chgPct: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  value: number;
  /** 순자산 (NUD) */
  aum: number;
  /** 거래를 시작했나. 아니면 가격은 출시 기준가다 */
  listed: boolean;
  /** 새해에 나온 상품의 출시 기준가. 예전부터 있던 상품은 null */
  offer: number | null;
  /** 1년(250거래일) 전 종가. 아직 1년이 안 됐으면 null */
  yearAgo: number | null;
  halted: boolean;
  /** 평소 대비 거래 배수 (평소 = 1). 종목의 heat와 같은 뜻 */
  heat: number;
}

export interface EtfHolding {
  ticker: string;
  weight: number;
}

export interface EtfReturn {
  key: '1w' | '1m' | '3m' | '1y' | '5y' | 'all';
  etf: number;
  /** 같은 기간 기초자산 (배수를 곱하지 않은 값) */
  base: number;
}

export interface EtfView {
  ticker: string;
  holdings: EtfHolding[];
  /** 비중을 마지막으로 맞춘 날(출시 전이면 null)과 다음 정기 변경일 */
  rebalanced: string | null;
  next: string | null;
  returns: EtfReturn[];
  /** 최근 1년 분배율 (연, 추정). 없으면 0 */
  yield: number;
}

/** 어느 한 순간의 시장 값 */
interface Slice {
  px(i: number): number;
  index: number;
  fut(k: FutKey): number;
  nvx: number;
}

/** 엔진이 넘겨 주는 자료 */
export interface EtfFeed {
  seed: number;
  history: HistoryData;
  futHist: Record<FutKey, Float32Array> | null;
  /** 시작한 뒤의 일봉 */
  index: DailyBar[];
  stock(i: number): DailyBar[];
  fut: [string, number[]][];
}

export interface EtfLive {
  now: number;
  /** 지금 거래일 */
  day: string | null;
  /** 오늘 시장 전체 거래대금 */
  value: number;
  /** 시장 전체 거래가 평소의 몇 배인가 */
  heat: number;
  halted: (i: number) => boolean;
}

/** 엔진의 5분봉. side = 그 시각의 선물과 NVX, value = 그 봉의 시장 전체 거래대금 */
export interface EtfBars {
  index: Bar[];
  stock(i: number): Bar[];
  dayOf(t: number): string | null;
  side(b: Bar, day: string): Pick<Slice, 'fut' | 'nvx'>;
  value(t: number): number;
}

interface Basket {
  d: number;
  units: [number, number][];
}

interface Series {
  def: EtfDef;
  /** 차트가 시작하는 날의 번호. 새 상품은 기준가를 잰 날이고, 아직이면 -1 */
  first: number;
  o: number[];
  h: number[];
  l: number[];
  c: number[];
  /** 기초자산을 이어 붙인 값 (배수 없음) */
  base: number[];
  flow: number;
  /** 정기 변경 기록. 뒤가 최신이고, 과거 차트를 만든 뒤에는 최근 몇 개만 남긴다 */
  baskets: Basket[];
}

export function isRebalanceDay(day: string): boolean {
  const { y, m, d } = parseYmd(day);
  return m % 3 === 0 && d === thirdFriday(y, m);
}
const thirdFriday = (y: number, m: number) => 15 + ((5 - new Date(Date.UTC(y, m - 1, 15)).getUTCDay() + 7) % 7);

function nextRebalance(day: string): string {
  let { y, m } = parseYmd(day);
  for (;;) {
    if (m % 3 === 0) {
      const k = `${y}-${String(m).padStart(2, '0')}-${thirdFriday(y, m)}`;
      if (k > day) return k;
    }
    if (++m > 12) (m = 1), y++;
  }
}

const cdf = (x: number) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const p = 0.3989423 * Math.exp((-x * x) / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
};
/** 콜옵션 값 (금리 0) */
function call(s: number, k: number, vol: number, years: number): number {
  const sd = vol * Math.sqrt(years);
  if (sd < 1e-6) return Math.max(0, s - k);
  const d1 = Math.log(s / k) / sd + sd / 2;
  return s * cdf(d1) - k * cdf(d1 - sd);
}
/** 달이 얼마나 남았나 (장 마감 기준, 1 → 0) */
function monthLeft(day: string): number {
  const { y, m, d } = parseYmd(day);
  return 1 - d / new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export class EtfDesk {
  private days: string[];
  private readonly hist: number;
  private index: { o: number[]; h: number[]; l: number[]; c: number[] };
  /** 하루 거래대금 합 */
  private market: number[];
  private nvx: number[];
  private series: Series[];
  private readonly shares: number[];
  /** 최근 석 달 하루 평균 거래대금. 회전율을 시장 거래대금 비율로 바꿀 때 쓴다 */
  private readonly usual: number;

  constructor(private feed: EtfFeed) {
    const h = feed.history;
    this.hist = h.days.length;
    this.days = [...h.days];
    this.index = { o: Array.from(h.index.open), h: Array.from(h.index.high), l: Array.from(h.index.low), c: Array.from(h.index.close) };
    this.market = Array.from(h.index.volume);
    this.nvx = this.index.c.map((_, k) => nvxAt(this.index.c, k));
    this.usual = usualValue(this.market);
    const fr = floatRatios();
    this.shares = ALL_COMPANIES.map((c, i) => sharesOf(c) * fr[i]);
    this.series = ETFS.map((def) => ({ def, first: isNew(def) ? h.days.indexOf(ETF_BASE_DAY) : Math.max(1, h.days.findIndex((d) => d >= def.since)), o: [], h: [], l: [], c: [], base: [], flow: 0, baskets: [] }));
    for (const s of this.series) {
      if (s.first >= 0) for (let d = s.first; d < this.hist; d++) this.step(s, d);
      s.baskets = s.baskets.slice(-3);
      if (isNew(s.def)) continue;
      // 과거 차트의 끝이 시작할 때의 가격이 되게 맞춘다
      const f = s.def.price / s.c[s.c.length - 1];
      for (const a of [s.o, s.h, s.l, s.c]) for (let k = 0; k < a.length; k++) a[k] *= f;
    }
  }

  /** 끝난 거래일을 이어 붙인다. 엔진이 부르고, 새 날이 없으면 아무 일도 하지 않는다 */
  sync(feed: EtfFeed): void {
    this.feed = feed;
    for (let k = this.days.length - this.hist; k < feed.index.length; k++) {
      const b = feed.index[k];
      this.days.push(b.day);
      this.index.o.push(b.o);
      this.index.h.push(b.h);
      this.index.l.push(b.l);
      this.index.c.push(b.c);
      this.nvx.push(nvxAt(this.index.c, this.index.c.length - 1));
      const d = this.days.length - 1;
      let v = 0;
      for (let i = 0; i < ALL_COMPANIES.length; i++) {
        const x = listedBy(ALL_COMPANIES[i].ticker, b.day) ? this.bar(i, d) : null;
        if (x) v += x.v * x.c;
      }
      this.market.push(v);
      for (const s of this.series) {
        if (b.day === ETF_BASE_DAY && isNew(s.def)) s.first = d;
        if (s.first < 0) continue;
        this.step(s, d);
        if (d === s.first) continue;
        const r = s.c[s.c.length - 1] / s.c[s.c.length - 2] - 1;
        const n = Rng.of(feed.seed, strKey('etf-flow'), strKey(s.def.ticker), strKey(b.day)).normal();
        // 테마는 오른 뒤에 돈이 몰리고, 레버리지·인버스는 내린 뒤에 산다
        s.flow += 0.0002 + 0.003 * n + (s.def.group === 'theme' ? 0.12 : s.def.lev !== 1 ? -0.15 : 0.02) * Math.max(-0.1, Math.min(0.1, r));
        s.baskets = s.baskets.slice(-3);
      }
    }
  }

  get lastDay(): string {
    return this.days[this.days.length - 1];
  }

  // ── 하루 값 읽기 ──
  private bar(i: number, d: number): DailyBar | null {
    const arr = this.feed.stock(i);
    // 뒤에서부터 같은 거리만큼 떨어진 자리에 있다. 정지 등으로 어긋났으면 찾는다
    const want = arr[arr.length - (this.hist + this.feed.index.length - d)];
    return want?.day === this.days[d] ? want : (arr.find((b) => b.day === this.days[d]) ?? null);
  }

  private stockAt(i: number, d: number, f: 'open' | 'high' | 'low' | 'close'): number {
    if (d < this.hist) return this.feed.history.stocks[i][f][d];
    const b = this.bar(i, d);
    return b ? b[f[0] as 'o' | 'h' | 'l' | 'c'] : 0;
  }

  private futAt(k: FutKey, d: number): number {
    if (d < this.hist) return this.feed.futHist?.[k][d] ?? 0;
    const rows = this.feed.fut;
    const row = rows[rows.length - (this.hist + this.feed.index.length - d)];
    return (row?.[0] === this.days[d] ? row : rows.find((r) => r[0] === this.days[d]))?.[1][FUT_KEYS.indexOf(k)] ?? 0;
  }

  private close(d: number): Slice {
    return { px: (i) => this.stockAt(i, d, 'close'), index: this.index.c[d], fut: (k) => this.futAt(k, d), nvx: this.nvx[d] };
  }

  // ── 종목 묶음 ──
  private choose(s: Series, d: number): [number, number][] {
    const tr = s.def.track;
    if (tr.t !== 'basket') return [];
    const px = (i: number) => this.stockAt(i, d, 'close');
    const old = Math.max(0, d - SEASON);
    const ok = ALL_COMPANIES.map((_, i) => i).filter((i) => listedBy(ALL_COMPANIES[i].ticker, this.days[old]) && px(i) > 0 && this.stockAt(i, old, 'close') > 0);
    const cap = (i: number) => px(i) * this.shares[i];
    let rows: [number, number][];
    const p = tr.pick;
    if (p.by === 'sector') rows = ok.filter((i) => p.sectors.includes(ALL_COMPANIES[i].sector)).map((i) => [i, cap(i)]);
    else if (p.by === 'equal') rows = ok.map((i) => [i, 1]);
    else if (p.by === 'top') rows = ok.map((i): [number, number] => [i, px(i) * sharesOf(ALL_COMPANIES[i])]).sort((a, b) => b[1] - a[1]).slice(0, p.n);
    else if (p.by === 'dividend') rows = ok.map((i): [number, number] => [i, EARN_STYLE[ALL_COMPANIES[i].ticker]?.dividend ?? 0]).filter((r) => r[1] >= p.min).map(([i, y]) => [i, y * Math.sqrt(cap(i))]);
    else rows = ok.filter((i) => p.names[ALL_COMPANIES[i].ticker]).map((i) => [i, p.names[ALL_COMPANIES[i].ticker] * Math.sqrt(cap(i))]);
    const w = cappedWeights(rows.map((r) => r[1]), Math.max(tr.cap, 1.02 / Math.max(1, rows.length)));
    return rows.map(([i], k) => [i, w[k] / px(i)]);
  }

  private basketAt(s: Series, d: number): Basket | undefined {
    for (let k = s.baskets.length - 1; k >= 0; k--) if (s.baskets[k].d <= d) return s.baskets[k];
    return s.baskets[0];
  }

  // ── 하루 등락 ──
  /** d일 종가에서 지금 값까지 기초자산의 수익률 (배수 전). day = 지금 거래일 */
  private move(s: Series, d: number, a: Slice, b: Slice, day: string): number {
    const tr = s.def.track;
    const ratio = (x: number, y: number) => (x > 0 && y > 0 ? y / x - 1 : 0);
    switch (tr.t) {
      case 'index':
        return ratio(a.index, b.index);
      case 'stock': {
        const i = ALL_INDEX[tr.ticker];
        return ratio(a.px(i), b.px(i));
      }
      case 'fut':
        return ratio(a.fut(tr.key), b.fut(tr.key));
      case 'bond':
        return a.fut(tr.key) > 0 && b.fut(tr.key) > 0 ? (-tr.dur * (b.fut(tr.key) - a.fut(tr.key))) / 100 : 0;
      case 'nvx':
        return Math.max(-0.25, Math.min(0.6, tr.beta * ratio(a.nvx, b.nvx)));
      case 'basket': {
        let x = 0;
        let y = 0;
        for (const [i, u] of this.basketAt(s, d)?.units ?? []) {
          const p0 = a.px(i);
          x += u * p0;
          y += u * (b.px(i) || p0);
        }
        return ratio(x, y);
      }
      case 'call': {
        const m = this.monthOf(d, day);
        const val = (idx: number, left: number) => idx / m.s0 - tr.cover * (call(idx / m.s0, 1 + tr.otm, m.vol, left / 12) - m.prem * left);
        return val(b.index, monthLeft(day)) / (m.fresh ? 1 : val(a.index, monthLeft(this.days[d]))) - 1;
      }
    }
  }

  /** 커버드콜: 이번 달 첫 거래일 전날의 지수와, 그날 판 콜옵션 값 (지수 대비) */
  private monthOf(d: number, day: string): { s0: number; vol: number; prem: number; fresh: boolean } {
    let k = d;
    while (k > 0 && this.days[k].slice(0, 7) === day.slice(0, 7)) k--;
    const vol = Math.max(0.12, realizedVol(this.index.c.slice(Math.max(0, k - 20), k + 1)));
    const otm = (ETFS[ETF_INDEX.NACY].track as { otm: number }).otm;
    return { s0: this.index.c[k], vol, prem: call(1, 1 + otm, vol, 1 / 12), fresh: k === d };
  }

  /** 하루 비용: 보수 + 배수를 맞추려고 빌린 돈의 이자 + 선물을 갈아타는 비용 */
  private cost(e: EtfDef): number {
    const roll = e.track.t === 'fut' || e.track.t === 'nvx' ? e.track.roll * Math.abs(e.lev) : 0;
    return (e.fee + (e.lev === 1 ? 0 : (e.lev - 1) * RATE) + roll) / YEAR;
  }

  private grow(s: Series, r: number): number {
    return Math.max(0.03, 1 + s.def.lev * r) * (1 - this.cost(s.def));
  }

  /** d일을 이어 붙인다 */
  private step(s: Series, d: number): void {
    if (d === s.first) {
      const p = s.def.price;
      s.o.push(p);
      s.h.push(p);
      s.l.push(p);
      s.c.push(p);
      s.base.push(1);
      s.baskets.push({ d, units: this.choose(s, d) });
      return;
    }
    const e = s.def;
    const day = this.days[d];
    const a = this.close(d - 1);
    const b = this.close(d);
    const prev = s.c[s.c.length - 1];
    const r = this.move(s, d - 1, a, b, day);
    const c = prev * this.grow(s, r);
    let o: number;
    let hi: number;
    let lo: number;
    if (e.track.t === 'index' || e.track.t === 'basket' || e.track.t === 'stock') {
      const at = (f: 'open' | 'high' | 'low'): Slice => ({ ...b, index: this.index[f[0] as 'o' | 'h' | 'l'][d], px: (i) => this.stockAt(i, d, f) });
      const ro = this.move(s, d - 1, a, at('open'), day);
      // 담은 종목이 같은 순간에 고점을 찍지는 않는다
      const k = e.track.t === 'basket' ? 0.55 : 1;
      const rh = Math.max(ro, r) + k * (this.move(s, d - 1, a, at('high'), day) - Math.max(ro, r));
      const rl = Math.min(ro, r) + k * (this.move(s, d - 1, a, at('low'), day) - Math.min(ro, r));
      o = prev * this.grow(s, ro);
      hi = prev * this.grow(s, e.lev > 0 ? rh : rl);
      lo = prev * this.grow(s, e.lev > 0 ? rl : rh);
    } else {
      // 하루 끝 값만 있는 자료: 하루 폭만큼 시가와 꼬리를 만든다
      const rng = Rng.of(this.feed.seed, strKey('etf-ohlc'), strKey(e.ticker), strKey(day));
      const w = Math.abs(c / prev - 1) + 0.002;
      o = prev * (1 + (c / prev - 1) * 0.4 * rng.next());
      hi = Math.max(o, c) * (1 + 0.4 * w * rng.next());
      lo = Math.min(o, c) * (1 - 0.4 * w * rng.next());
    }
    s.o.push(o);
    s.h.push(Math.max(hi, o, c));
    s.l.push(Math.min(lo, o, c));
    s.c.push(c);
    s.base.push(s.base[s.base.length - 1] * (1 + r));
    if (e.track.t === 'basket' && isRebalanceDay(day)) s.baskets.push({ d, units: this.choose(s, d) });
  }

  // ── 거래대금·순자산 ──
  private aum(s: Series, price: number): number {
    return s.def.aumT * 1e12 * (isNew(s.def) ? etfSize(Math.max(0, s.c.length - 1)) : 1) * (price / s.def.price) * Math.exp(s.flow);
  }

  private share(s: Series, day: string): number {
    return etfShare(this.feed.seed, s.def, day, this.usual);
  }

  /** 옛날에는 ETF가 덜 거래됐다 */
  private early(d: number): number {
    return Math.exp((-0.11 * Math.max(0, this.hist - 1 - d)) / YEAR);
  }

  // ── 밖에서 쓰는 것 ──
  private get(ticker: string): Series {
    return this.series[ETF_INDEX[ticker]];
  }

  /** 끝난 거래일의 일봉 (날짜 순) */
  daily(ticker: string): DailyBar[] {
    const s = this.get(ticker);
    // 새 상품의 첫 자리는 기준가를 잰 날이라 뺀다
    const skip = isNew(s.def) ? 1 : 0;
    return s.c.slice(skip).map((c, j) => {
      const k = j + skip;
      const d = s.first + k;
      const close = round2(c);
      return { day: this.days[d], t: 0, o: round2(s.o[k]), h: round2(s.h[k]), l: round2(s.l[k]), c: close, v: Math.round((this.market[d] * this.share(s, this.days[d]) * this.early(d)) / close) };
    });
  }

  /** day 거래일의 어느 순간 가격 */
  private priceAt(ticker: string, day: string, at: Slice): number {
    const s = this.get(ticker);
    let d = this.days.length - 1;
    while (d > s.first && this.days[d] >= day) d--;
    return round2(s.c[d - s.first] * this.grow(s, this.move(s, d, this.close(d), at, day)));
  }

  /**
   * 5분봉. before = 바로 앞에 이미 만들어 둔 봉.
   * 지수와 종목은 시가·고가·저가까지 옮기고, 나머지는 앞 봉의 끝 값을 시가로 쓴다.
   */
  intraday(ticker: string, src: EtfBars, before?: Bar): Bar[] {
    const s = this.get(ticker);
    const e = s.def;
    const own = e.track.t === 'basket' ? [...new Set(s.baskets.flatMap((b) => b.units.map((u) => u[0])))] : e.track.t === 'stock' ? [ALL_INDEX[e.track.ticker]] : [];
    const maps = new Map(own.map((i) => [i, new Map(src.stock(i).map((b) => [b.t, b]))]));
    const out: Bar[] = [];
    let last = before && { day: src.dayOf(before.t), c: before.c };
    if (s.first < 0) return out;
    const fresh = isNew(e);
    for (const b of src.index) {
      const day = src.dayOf(b.t);
      if (!day || (fresh && b.t < ETF_LAUNCH)) continue;
      const side = src.side(b, day);
      const at = (f: 'o' | 'h' | 'l' | 'c'): Slice => ({ index: b[f], px: (i) => maps.get(i)?.get(b.t)?.[f] ?? 0, ...side });
      const c = this.priceAt(ticker, day, at('c'));
      let o: number;
      let x = c;
      let y = c;
      if (e.track.t === 'index' || e.track.t === 'basket' || e.track.t === 'stock') {
        o = this.priceAt(ticker, day, at('o'));
        const k = e.track.t === 'basket' ? 0.5 : 1;
        for (const f of ['h', 'l'] as const) {
          const v = this.priceAt(ticker, day, at(f));
          const near = v > Math.max(o, c) ? Math.max(o, c) : v < Math.min(o, c) ? Math.min(o, c) : v;
          x = Math.max(x, near + k * (v - near));
          y = Math.min(y, near + k * (v - near));
        }
      } else o = last?.day === day ? last.c : c;
      out.push({ t: b.t, o, h: round2(Math.max(o, c, x)), l: round2(Math.min(o, c, y)), c, v: Math.round((src.value(b.t) * this.share(s, day) * (fresh && etfDays(day) === 1 ? DEBUT : 1)) / c) });
      last = { day, c };
    }
    return out;
  }

  /** 지금 시세. today = 이 거래일의 5분봉 (진행 중인 봉까지) */
  quote(ticker: string, live: EtfLive, today: Bar[]): EtfQuote {
    const s = this.get(ticker);
    const k = s.c.length - 1;
    const e = s.def;
    const fresh = isNew(e);
    if (fresh && k < 1 && !today.length) {
      // 출시 전: 기준가만 있다
      const p = e.price;
      return { ticker, price: p, prev: p, chgPct: 0, open: p, high: p, low: p, volume: 0, value: 0, aum: this.aum(s, p), listed: live.now >= ETF_LAUNCH, offer: p, yearAgo: null, halted: false, heat: 1 };
    }
    const at = (n: number) => round2(s.c[Math.max(0, n)]);
    // 거래일이 끝났고 다음 거래일이 아직이면 마지막 거래일의 등락을 그대로 보여 준다
    const done = !live.day || live.day <= this.lastDay;
    const price = done ? at(k) : (today[today.length - 1]?.c ?? at(k));
    const prev = done ? at(k - 1) : at(k);
    // 첫날은 정규장에서만 거래하므로 시장 전체가 아니라 봉을 더한다
    const value = !done && fresh && etfDays(live.day!) === 1 ? today.reduce((a, b) => a + b.v * b.c, 0) : (done ? this.market[this.market.length - 1] : live.value) * this.share(s, done ? this.lastDay : live.day!);
    const tr = e.track;
    return {
      ticker,
      price,
      prev,
      chgPct: (price / prev - 1) * 100,
      open: done ? round2(s.o[k]) : (today[0]?.o ?? price),
      high: done ? round2(s.h[k]) : today.reduce((a, b) => Math.max(a, b.h), price),
      low: done ? round2(s.l[k]) : today.reduce((a, b) => Math.min(a, b.l), price),
      volume: Math.round(value / price),
      value,
      aum: this.aum(s, price),
      listed: true,
      offer: fresh ? e.price : null,
      yearAgo: (done ? k : k + 1) >= 250 ? at((done ? k : k + 1) - 250) : null,
      halted: !done && tr.t === 'stock' && live.halted(ALL_INDEX[tr.ticker]),
      heat: live.heat * etfHeat(this.feed.seed, e, done ? this.lastDay : live.day!, this.usual),
    };
  }

  /** 구성 종목 · 수익률 비교 · 분배율. 비중은 정규장 종가, 수익률은 지금 가격(live) 기준. index = 종합지수의 지금 비중 */
  view(ticker: string, index: EtfHolding[], live: EtfQuote): EtfView {
    const s = this.get(ticker);
    const e = s.def;
    const d = this.days.length - 1;
    const now = this.close(d);
    // 출시 전에는 지금 고른다면 담을 종목을 보여 준다
    const b = this.basketAt(s, d) ?? (e.track.t === 'basket' ? { d: -1, units: this.choose(s, d) } : undefined);
    let holdings: EtfHolding[] = [];
    if (e.track.t === 'basket' && b) {
      const all = b.units.map(([i, u]) => ({ ticker: ALL_COMPANIES[i].ticker, weight: u * now.px(i) }));
      const sum = all.reduce((a, h) => a + h.weight, 0);
      holdings = all.map((h) => ({ ...h, weight: h.weight / sum })).sort((x, y) => y.weight - x.weight);
    } else if (e.track.t === 'stock') holdings = [{ ticker: e.track.ticker, weight: 1 }];
    else if (e.track.t === 'index' || e.track.t === 'call') holdings = index;
    // 오늘 등락까지 넣어 목록과 차트의 수익률과 맞춘다
    const c = [...s.c];
    const base = [...s.base];
    if (live.listed && c.length && live.prev === round2(c[c.length - 1])) {
      base.push(base[base.length - 1] * (1 + (live.price / live.prev / (1 - this.cost(e)) - 1) / e.lev));
      c.push(live.price);
    }
    const n = c.length;
    const spans: [EtfReturn['key'], number][] = [['1w', 5], ['1m', 21], ['3m', 63], ['1y', 250], ['5y', 1258], ['all', n - 1]];
    const returns = spans.filter(([k, m]) => (k === 'all' ? n > 1 : n > m)).map(([key, m]) => ({ key, etf: c[n - 1] / c[n - 1 - m] - 1, base: base[n - 1] / base[n - 1 - m] - 1 }));
    return { ticker, holdings, rebalanced: b && b.d >= 0 ? this.days[b.d] : null, next: e.track.t === 'basket' ? nextRebalance(this.lastDay) : null, returns, yield: this.yieldOf(s, holdings) };
  }

  private yieldOf(s: Series, holdings: EtfHolding[]): number {
    const e = s.def;
    if (e.pays === '없음') return 0;
    const d = this.days.length - 1;
    if (e.track.t === 'bond') return this.futAt(e.track.key, d) / 100 - e.fee;
    if (e.track.t === 'call') {
      // 지난 열두 달 동안 판 옵션
      let sum = 0;
      let count = 0;
      for (let k = d; k > 0 && count < 12; k--) {
        if (this.days[k].slice(0, 7) === this.days[k - 1].slice(0, 7)) continue;
        sum += this.monthOf(k - 1, this.days[k]).prem * e.track.cover;
        count++;
      }
      return sum - e.fee;
    }
    // 배당은 지수 ETF면 유동 시가총액 비중, 아니면 담은 비중으로 더한다
    const rows = holdings.map((h): [string, number] => [h.ticker, h.weight]);
    const y = rows.reduce((a, [t, w]) => a + w * (EARN_STYLE[t]?.dividend ?? 0), 0);
    return Math.max(0, y - e.fee);
  }
}
