// 종목 화면 '옵션' 탭에 보낼 정보. 상태(options.ts)를 읽기만 하고 시장은 바꾸지 않는다.
// 구성은 언유주얼 웨일스의 종목 화면(행사가별 미결제약정·거래량, 순프리미엄, 큰 거래, 감마 노출, 내재변동성 순위, 맥스페인)을 참고했다.

import { TICKER_INDEX } from './data/companies';
import { DAY, etWall, ymdKey } from './calendar';
import type { StaticCtx } from './model';
import { G_SCALE, atmIv, baseIv, dailyContracts, dealerGamma, earnMove, optionGamma, optionPrice, optionShape, strikeIv, strikeOf, yearsLeft, type OptChain, type OptDay, type OptPrint, type OptStock } from './options';
import type { MarketState } from './types';

export interface OptStrike {
  k: number;
  co: number;
  po: number;
  cv: number;
  pv: number;
  cd: number;
  pd: number;
  /** 콜·풋 이론가, 내재변동성 */
  cp: number;
  pp: number;
  iv: number;
  /** 주가가 1% 움직일 때 딜러가 헤지할 금액 (NUD). 플러스 = 롱 감마 */
  gex: number;
}

export interface OptExpiryView {
  d: string;
  t: number;
  monthly: boolean;
  cv: number;
  pv: number;
  coi: number;
  poi: number;
  /** 등가격 내재변동성 (연, 비율) */
  iv: number;
  /** 만기까지 예상 변동폭 (비율, 등가격 콜 + 풋 가격 기준) */
  move: number;
  maxPain: number;
  /** 만기 전에 실적 발표가 있나 */
  earn: boolean;
  strikes: OptStrike[];
}

/** 10분 묶음 */
export interface OptTape {
  t: number;
  cv: number;
  pv: number;
  /** 순프리미엄 (매수 − 매도) */
  cp: number;
  pp: number;
  /** 이 구간이 끝날 때 주가 (아직 없으면 null) */
  px: number | null;
}

export interface OptCrowd {
  /** 가장 몰린 30분 */
  from: number;
  to: number;
  call: boolean;
  /** 같은 시간대 평소 거래량의 몇 배 */
  x: number;
  /** 그 30분 동안, 그 뒤 30분 동안의 주가 변화 (비율). 뒤쪽은 아직 시간이 안 지났으면 null */
  during: number;
  after: number | null;
}

export interface OptionBoard {
  ticker: string;
  spot: number;
  /** 거래량이 속한 거래일 */
  day: string;
  live: boolean;
  open: number;
  close: number;
  cv: number;
  pv: number;
  coi: number;
  poi: number;
  /** 순프리미엄 */
  cp: number;
  pp: number;
  /** 같은 시각까지의 평소 거래량 대비 배수 */
  volX: number;
  iv: number;
  hv: number;
  /** 최근 1년 가운데 지금 내재변동성의 위치 0~100 */
  ivRank: number;
  earn: number;
  earnMove: number;
  expiries: OptExpiryView[];
  tape: OptTape[];
  crowd: OptCrowd | null;
  prints: OptPrint[];
  hist: OptDay[];
  /** 딜러 감마 합 (NUD / 1%), 보통 크기 대비 배수 */
  gex: number;
  z: number;
  /** 이 가격 아래로 내려가면(또는 넘으면) 딜러 감마 방향이 바뀐다 */
  flip: number | null;
}

/** 만기 때 옵션 매수자가 받는 돈이 가장 적은 가격 */
export function maxPain(c: Pick<OptChain, 'co' | 'po' | 'k0' | 'step'>): number {
  let best = Infinity;
  let at = c.k0 * c.step;
  for (let j = 0; j < c.co.length; j++) {
    let pay = 0;
    for (let i = 0; i < c.co.length; i++) pay += i < j ? c.co[i] * (j - i) : c.po[i] * (i - j);
    if (pay < best) (best = pay), (at = (c.k0 + j) * c.step);
  }
  return at;
}

/** 일별 종가의 최근 변동성 (지수 가중, 연) */
function ewmaVols(closes: number[]): number[] {
  let v = -1;
  const out: number[] = [];
  for (let k = 1; k < closes.length; k++) {
    const r = Math.log(closes[k] / closes[k - 1]);
    v = v < 0 ? r * r : 0.94 * v + 0.06 * r * r;
    out.push(Math.sqrt(v * 252));
  }
  return out;
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const lerp = (a: number, b: number, f: number) => Math.round(a + (b - a) * f);

export interface BoardInput {
  ticker: string;
  now: number;
  /** 정규장 기준 가격 */
  spot: number;
  state: MarketState;
  /** 지금 바가 시작될 때의 옵션 상태. 바는 5분치를 미리 계산하므로 지금까지 지난 만큼만 보여 준다 */
  start: OptStock | null;
  /** 바가 지나간 비율 0~1 */
  frac: number;
  ctx: StaticCtx;
  /** 거래량이 속한 거래일의 5분봉 [시작 시각, 종가] */
  bars: { t: number; o: number; c: number }[];
  session: { start: number; end: number; live: boolean };
  /** 최근 1년 넘는 일별 종가 */
  closes: number[];
}

export function buildOptionBoard(inp: BoardInput): OptionBoard | null {
  const { ticker, now, spot: S, state, ctx } = inp;
  const i = TICKER_INDEX[ticker];
  const o = state.options?.s[i];
  if (!o) return null;
  const f = inp.start ? inp.frac : 1;
  const sameDay = inp.start?.day === o.day;
  const base = baseIv(state, ctx, i, inp.start ? inp.start.ivx + (o.ivx - inp.start.ivx) * f : o.ivx);

  const expiries: OptExpiryView[] = [];
  for (const c of o.chains) {
    if (c.t <= now) continue;
    const s0 = inp.start?.chains.find((x) => x.d === c.d);
    const T = yearsLeft(c, now);
    const atm = atmIv(base, i, o.earn, c.t, now);
    const strikes: OptStrike[] = c.co.map((co, j) => {
      const k = strikeOf(c, j);
      const iv = strikeIv(atm, S, k, T);
      const j0 = s0 ? j + c.k0 - s0.k0 : -1;
      const v0 = (a: 'cv' | 'pv') => (s0 && sameDay ? (s0[a][j0] ?? 0) : 0);
      const n0 = (a: 'cn' | 'pn') => (s0 ? (s0[a][j0] ?? 0) : c[a][j]);
      const net = n0('cn') + (c.cn[j] - n0('cn')) * f + n0('pn') + (c.pn[j] - n0('pn')) * f;
      return {
        k,
        co,
        po: c.po[j],
        cv: lerp(v0('cv'), c.cv[j], f),
        pv: lerp(v0('pv'), c.pv[j], f),
        cd: c.cd[j],
        pd: c.pd[j],
        cp: optionPrice(true, S, k, T, iv).px,
        pp: optionPrice(false, S, k, T, iv).px,
        iv,
        gex: -net * optionGamma(S, k, T, atm) * 100 * S * S * 0.01,
      };
    });
    expiries.push({
      d: c.d,
      t: c.t,
      monthly: c.m,
      cv: sum(strikes.map((x) => x.cv)),
      pv: sum(strikes.map((x) => x.pv)),
      coi: sum(c.co),
      poi: sum(c.po),
      iv: atm,
      move: (optionPrice(true, S, S, T, atm).px + optionPrice(false, S, S, T, atm).px) / S,
      maxPain: maxPain(c),
      earn: o.earn > now && o.earn < c.t,
      strikes,
    });
  }

  // 시간대별: 지나간 바는 그대로, 진행 중인 바는 지난 만큼만
  const fives: { t: number; cv: number; pv: number; cp: number; pp: number; o: number; c: number }[] = [];
  const priceAt = new Map(inp.bars.map((b) => [b.t, b]));
  o.tape.cv.forEach((cv, k) => {
    const t = inp.session.start + k * 300_000;
    if (t > now) return;
    const g = t + 300_000 > now ? f : 1;
    const b = priceAt.get(t);
    fives.push({ t, cv: Math.round(cv * g), pv: Math.round(o.tape.pv[k] * g), cp: o.tape.cp[k] * g, pp: o.tape.pp[k] * g, o: b?.o ?? NaN, c: b?.c ?? NaN });
  });
  const tape: OptTape[] = [];
  for (let k = 0; k < fives.length; k += 2) {
    const g = fives.slice(k, k + 2);
    const px = g[g.length - 1].c;
    tape.push({ t: g[0].t, cv: sum(g.map((x) => x.cv)), pv: sum(g.map((x) => x.pv)), cp: sum(g.map((x) => x.cp)), pp: sum(g.map((x) => x.pp)), px: Number.isFinite(px) ? px : null });
  }

  // 평소보다 가장 몰린 30분과 그 앞뒤 주가
  const bars = Math.round((inp.session.end - inp.session.start) / 300_000);
  const daily = dailyContracts(ctx, i);
  const usual = (k: number, call: boolean) => (daily / bars) * optionShape(k, bars) * 1.05 * (call ? 0.58 : 0.42);
  let crowd: OptCrowd | null = null;
  const done = fives.filter((x) => x.t + 300_000 <= now).length;
  for (let k = 0; k + 6 <= done; k++)
    for (const call of [true, false]) {
      const w = fives.slice(k, k + 6);
      const x = sum(w.map((v) => (call ? v.cv : v.pv))) / sum(w.map((_, n) => usual(k + n, call)));
      if (x < 1.8 || (crowd && x <= crowd.x) || !Number.isFinite(w[0].o)) continue;
      const end = w[5].c;
      crowd = { from: w[0].t, to: w[5].t + 300_000, call, x, during: end / w[0].o - 1, after: k + 12 <= done ? fives[k + 11].c / end - 1 : null };
    }

  // 내재변동성 순위: 세계 시작 전은 그때 주가 변동성으로 어림하고, 그 뒤는 기록을 쓴다
  const iv = atmIv(base, i, o.earn, now + 30 * DAY, now);
  const vols = ewmaVols(inp.closes).slice(-252);
  const mid = [...vols].sort((a, b) => a - b)[vols.length >> 1] || 1;
  const past = [...vols.slice(0, Math.max(0, vols.length - o.hist.length)).map((v) => (v * ctx.totalVol[i] * 1.05) / mid), ...o.hist.map((h) => h.iv), iv];
  const lo = Math.min(...past);
  const hi = Math.max(...past);
  const last = inp.closes.slice(-21);
  const rs = last.slice(1).map((c, k) => Math.log(c / last[k]));
  const hv = Math.sqrt((sum(rs.map((r) => r * r)) / Math.max(1, rs.length)) * 252);

  // 딜러 감마가 뒤집히는 가격
  const shape = inp.start ?? o;
  let flip: number | null = null;
  const at = (m: number) => dealerGamma(shape, S * m, base, i, now, ctx);
  const g0 = at(1);
  for (let k = 1; k <= 30 && flip === null; k++)
    for (const m of [1 - k * 0.005, 1 + k * 0.005]) if (Math.sign(at(m)) !== Math.sign(g0)) (flip = S * m), (k = 99);

  const tv = sum(fives.map((x) => x.cv));
  const tp = sum(fives.map((x) => x.pv));
  const expected = sum(fives.map((_, k) => usual(k, true) + usual(k, false))) || 1;
  const et = etWall(inp.session.start);
  return {
    ticker,
    spot: S,
    day: ymdKey({ y: et.y, m: et.m, d: et.d }),
    live: inp.session.live,
    open: inp.session.start,
    close: inp.session.end,
    cv: tv,
    pv: tp,
    coi: sum(expiries.map((e) => e.coi)),
    poi: sum(expiries.map((e) => e.poi)),
    cp: sum(fives.map((x) => x.cp)),
    pp: sum(fives.map((x) => x.pp)),
    volX: (tv + tp) / expected,
    iv,
    hv,
    ivRank: hi > lo ? ((iv - lo) / (hi - lo)) * 100 : 50,
    earn: o.earn,
    earnMove: earnMove(i),
    expiries,
    tape,
    crowd,
    prints: o.prints.filter((p) => p.t <= now).sort((a, b) => b.t - a.t),
    hist: o.hist,
    gex: sum(expiries.map((e) => sum(e.strikes.map((x) => x.gex)))),
    z: g0 / G_SCALE,
    flip,
  };
}
