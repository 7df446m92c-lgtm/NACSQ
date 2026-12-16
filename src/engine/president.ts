// NUCA 대통령 렉스 홀컴의 리버티 피드 글이 시장을 흔드는 엔진.
// 근거와 규칙은 data/president.ts 머리 주석(트럼프 2기 시장 영향 자료조사)을 따른다.
//
// 바(5분)마다:
// 1) 일정(연설·정상회담 등, events.ts의 'president')이 오면 발언을 낸다.
// 2) 진행 중인 위협(관세·의장 압박·기업 저격)의 결말 시각이 오면 후퇴/강행/뒤집기 글을 낸다.
// 3) 시각대 가중(새벽·이른 아침·주말에도 글이 많다)을 준 포아송 과정으로 새 글을 낸다.
// 4) 지수가 크게 빠진 날은 "남 탓", 신고가 근처면 "자랑" 글.
// 같은 시드·같은 바면 언제 계산해도 같은 글이 나온다.

import { shortName } from './data/nicknames';
import { COMPANIES, TICKER_INDEX } from './data/companies';
import {
  BLAME_LOW,
  BRAG_HIGH,
  BUY_CALL,
  COMPANY_ATTACK,
  COMPANY_PRAISE,
  COMPANY_TURN,
  DEAL_OPTIMISM,
  FED_ATTACK,
  FED_FIRE,
  FED_WALKBACK,
  GEO_POSTS,
  NOISE,
  PARTNERS,
  PRESIDENT,
  SECTOR_POSTS,
  TARIFF_BACKDOWN,
  TARIFF_ESCALATE,
  TARIFF_MEGA,
  TARIFF_THREAT,
  type Partner,
} from './data/president';
import { BAR_MS, DAY, HOUR, etWall } from './calendar';
import { eventRng, eventsBetween } from './events';
import { emit, type EmitSpec, type NewsContext } from './news';
import { Rng, strKey } from './rng';
import type { MarketState, NewsItem } from './types';

const STREAM_PRESIDENT = strKey('president');
const BARS_PER_DAY = DAY / BAR_MS;
/** 둔감도 반감기 */
const FATIGUE_HALF = 60 * DAY;

export type ThreatKind = 'tariff' | 'mega' | 'fed' | 'company';

export interface Threat {
  id: number;
  kind: ThreatKind;
  /** 상대 (무역 상대 key 또는 티커) */
  target: string;
  /** 처음 충격 (시장 전체 로그, 기업이면 그 종목) */
  drop: number;
  rate: number;
  resolveAt: number;
  /** 후퇴 전에 "지금 사라" 글을 이미 냈는지 */
  teased?: boolean;
}

export interface PresidentState {
  /** 반복 위협에 대한 시장 둔감도 (클수록 반응이 작다) */
  fatigue: number;
  threats: Threat[];
  seq: number;
  /** 마지막 남 탓 글을 낸 거래일 */
  blameDay: string | null;
  /** 최근 최고 지수와 마지막 자랑 시각 */
  hi: number;
  bragAt: number;
  /** 마지막 초대형 관세 시각 */
  megaAt: number;
}

export function initPresident(level = 0): PresidentState {
  return { fatigue: 3, threats: [], seq: 1, blameDay: null, hi: level, bragAt: 0, megaAt: 0 };
}

/** 하루 평균 글 수 (평일 기준). 시장을 움직이는 글은 하루 0.3개 남짓 */
const RATE = {
  tariff: 0.035,
  fed: 0.022,
  attack: 0.035,
  praise: 0.045,
  deal: 0.022,
  sector: 0.035,
  geo: 0.02,
  noise: 1.1,
};

/** 뉴욕 시각대별 글 가중 (새벽 0~2시, 아침 6~9시가 많다). 평균이 1이 되게 맞춘다 */
const HOUR_W = [2.2, 2.0, 1.2, 0.4, 0.3, 0.5, 1.6, 1.9, 1.8, 1.2, 1.0, 1.0, 0.9, 0.9, 1.0, 1.0, 0.9, 0.8, 0.8, 0.9, 1.0, 1.2, 1.5, 1.9];
const HOUR_SUM = HOUR_W.reduce((a, b) => a + b, 0) / 24;

function hourWeight(t: number): number {
  const w = etWall(t);
  const base = HOUR_W[w.hh] / HOUR_SUM;
  return w.dow === 0 || w.dow === 6 ? base * 0.6 : base;
}

/** 둔감도 → 반응 배수 */
export function sens(p: PresidentState): number {
  return Math.max(0.4, 1 / (1 + 0.08 * p.fatigue));
}

const fill = (tpl: string, v: Record<string, string | number>) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

function partnerOf(key: string): Partner {
  return PARTNERS.find((p) => p.key === key) ?? PARTNERS[0];
}

/** 시장 전체 충격 (베타 비례) + 종목별 덧셈 */
function marketDirect(rng: Rng, move: number, extra: Record<string, number> = {}): Record<string, number> {
  const d: Record<string, number> = {};
  for (const c of COMPANIES) d[c.ticker] = move * c.beta * rng.range(0.85, 1.15);
  for (const [t, a] of Object.entries(extra)) if (t in d) d[t] += a;
  return d;
}

const KERNEL_FAST = { J: 0.75, tau: 1.5 * HOUR, R: 0.1, tauR: 96 * HOUR };
const KERNEL_STOCK = { J: 0.7, tau: 2 * HOUR, R: 0.15, tauR: 120 * HOUR };

function post(ctx: NewsContext, time: number, text: string, h: string, spec: Partial<EmitSpec>, bump = 0): NewsItem {
  const st = ctx.state;
  if (bump) st.marketVol = Math.min(2.5, st.marketVol + bump);
  const big = Object.values(spec.direct ?? {}).reduce((m, a) => Math.max(m, Math.abs(a)), 0);
  const item = emit(ctx, {
    time,
    category: 'politics',
    source: `${PRESIDENT.platform} · ${PRESIDENT.name}`,
    headline: `홀컴 대통령 ${h}`,
    body: `“${text}”\n— ${PRESIDENT.name} (${PRESIDENT.handle}), ${PRESIDENT.platform}`,
    certainty: '공식',
    importance: big >= 0.02 || (spec.direct && Object.keys(spec.direct).length > 20 && big >= 0.009) ? 3 : big >= 0.006 ? 2 : 1,
    kernel: KERNEL_FAST,
    ...spec,
  });
  item.post = text;
  return item;
}

// ── 글 종류 ──
function tariffThreat(ctx: NewsContext, rng: Rng, time: number, p: PresidentState, forceMega = false) {
  const partner = rng.pick(PARTNERS);
  const mega = forceMega || ((!p.megaAt || time - p.megaAt > 300 * DAY) && rng.chance(0.08));
  const m = mega ? 1 : sens(p);
  const rate = mega ? rng.pick([10, 15, 20]) : rng.pick([20, 25, 30, 35, 50]);
  const move = -(mega ? rng.range(0.03, 0.05) : rng.range(0.006, 0.014)) * m;
  const extra: Record<string, number> = {};
  for (const t of partner.hit) extra[t] = -rng.range(0.01, 0.025) * m;
  for (const t of partner.gain) extra[t] = rng.range(0.008, 0.02) * m;
  const text = fill(rng.pick(mega ? TARIFF_MEGA : TARIFF_THREAT), { p: partner.name, g: partner.goods, r: rate });
  post(
    ctx,
    time,
    text,
    mega ? `"모든 수입품에 ${rate}% 관세… 오늘은 해방의 날"` : `"${partner.short} ${partner.goods}에 ${rate}% 관세"`,
    {
      direct: marketDirect(rng, move, extra),
      vib: partner.vib ? partner.vib * m : undefined,
      uno: partner.uno ? partner.uno * m : undefined,
      importance: mega ? 3 : undefined,
      // 초대형 발표는 며칠에 걸쳐 빠진다
      kernel: mega ? { J: 0.45, tau: 30 * HOUR, R: 0.1, tauR: 240 * HOUR } : KERNEL_FAST,
      tags: mega ? [{ tag: '금융경색', I: 0.004 }] : undefined,
    },
    mega ? 0.6 : 0.12 * m,
  );
  p.fatigue += mega ? 3 : 1;
  if (mega) p.megaAt = time;
  p.threats.push({ id: p.seq++, kind: mega ? 'mega' : 'tariff', target: partner.key, drop: move, rate, resolveAt: time + (mega ? rng.range(4, 8) * DAY : rng.range(1.5, 12) * DAY) });
}

function fedAttack(ctx: NewsContext, rng: Rng, time: number, p: PresidentState) {
  if (p.threats.some((x) => x.kind === 'fed')) return;
  const m = sens(p);
  const fire = rng.chance(0.15);
  const move = -(fire ? rng.range(0.01, 0.018) : rng.range(0.003, 0.007)) * m;
  const extra: Record<string, number> = {};
  for (const c of COMPANIES) if (c.sector === 'FIN' || c.sector2 === 'FIN') extra[c.ticker] = move * 0.6;
  const text = fill(rng.pick(fire ? FED_FIRE : FED_ATTACK), { c: `${PRESIDENT.chairNick}` });
  post(ctx, time, text, fire ? `"${PRESIDENT.chair} 의장 해임 검토"` : `"${PRESIDENT.chairNick}, 금리 당장 내려라"`, { direct: marketDirect(rng, move, extra) }, fire ? 0.2 : 0.05);
  p.fatigue += fire ? 1.2 : 0.5;
  if (fire || rng.chance(0.4)) p.threats.push({ id: p.seq++, kind: 'fed', target: 'chair', drop: move, rate: 0, resolveAt: time + rng.range(2, 8) * DAY });
}

function companyAttack(ctx: NewsContext, rng: Rng, time: number, p: PresidentState) {
  const c = rng.pick(COMPANIES);
  if (p.threats.some((x) => x.kind === 'company' && x.target === c.ticker)) return;
  const move = -rng.range(0.03, 0.08) * Math.max(0.6, sens(p));
  const text = fill(rng.pick(COMPANY_ATTACK), { n: shortName(c.ticker, c.name) });
  post(ctx, time, text, `"${shortName(c.ticker, c.name)} 정조준"`, { direct: { [c.ticker]: move }, kernel: KERNEL_STOCK, heat: { [c.ticker]: 3 } });
  if (rng.chance(0.35)) p.threats.push({ id: p.seq++, kind: 'company', target: c.ticker, drop: move, rate: 0, resolveAt: time + rng.range(5, 30) * DAY });
}

function companyPraise(ctx: NewsContext, rng: Rng, time: number) {
  const c = rng.pick(COMPANIES);
  const move = rng.range(0.015, 0.05);
  const text = fill(rng.pick(COMPANY_PRAISE), { n: shortName(c.ticker, c.name), b: rng.pick([1000, 2000, 3000, 5000]).toLocaleString('en-US') });
  post(ctx, time, text, `"${shortName(c.ticker, c.name)}는 위대한 기업"`, { direct: { [c.ticker]: move }, kernel: KERNEL_STOCK, heat: { [c.ticker]: 2 } });
}

function dealOptimism(ctx: NewsContext, rng: Rng, time: number, p: PresidentState) {
  const partner = rng.pick(PARTNERS);
  const move = rng.range(0.003, 0.008) * sens(p);
  const text = fill(rng.pick(DEAL_OPTIMISM), { p: partner.name });
  post(ctx, time, text, `"${partner.short}와 아주 생산적인 대화"`, { direct: marketDirect(rng, move) });
}

function sectorPolicy(ctx: NewsContext, rng: Rng, time: number) {
  const sp = rng.pick(SECTOR_POSTS);
  const direct: Record<string, number> = {};
  for (const c of COMPANIES) if (c.sector === sp.sector || c.sector2 === sp.sector) direct[c.ticker] = sp.sign * rng.range(0.01, 0.022);
  post(ctx, time, sp.text, sp.h, { direct, industry: false });
}

function geoPost(ctx: NewsContext, rng: Rng, time: number) {
  const g = rng.pick(GEO_POSTS);
  const direct: Record<string, number> = {};
  for (const c of COMPANIES) if (c.sector === g.sector) direct[c.ticker] = g.sign * rng.range(0.008, 0.02);
  post(ctx, time, g.text, g.h, { direct, vib: g.vib, uno: g.uno, tags: g.sign > 0 ? [{ tag: '군사충돌', I: 0.003 }] : undefined });
}

function noise(ctx: NewsContext, rng: Rng, time: number) {
  const text = fill(rng.pick(NOISE), { c: PRESIDENT.chairNick });
  const item = post(ctx, time, text, `"${text.replace(/[!]+/g, '').slice(0, 22)}…"`, {});
  item.importance = 1;
}

// ── 위협의 결말 ──
function resolve(ctx: NewsContext, rng: Rng, th: Threat, p: PresidentState) {
  const time = th.resolveAt;
  if (th.kind === 'tariff' || th.kind === 'mega') {
    const partner = partnerOf(th.target);
    const roll = rng.next();
    const backP = th.kind === 'mega' ? 0.75 : 0.6;
    if (roll < backP) {
      // 물러선다 (RABD)
      const k = th.kind === 'mega' ? rng.range(0.65, 0.95) : rng.range(0.45, 0.85);
      const move = -th.drop * k;
      const extra: Record<string, number> = {};
      for (const t of partner.hit) extra[t] = rng.range(0.008, 0.02) * (th.kind === 'mega' ? 1.5 : 1);
      const text = fill(rng.pick(TARIFF_BACKDOWN), { p: partner.name, r2: Math.max(5, Math.round(th.rate / 3)) });
      post(ctx, time, text, th.kind === 'mega' ? '"관세 90일 유예"' : `"${partner.short} 관세 유예·합의"`, {
        direct: marketDirect(rng, move, extra),
        vib: partner.vib ? -partner.vib * 0.7 : undefined,
        uno: partner.uno ? -partner.uno * 0.7 : undefined,
        importance: th.kind === 'mega' ? 3 : undefined,
        kernel: { J: 0.85, tau: HOUR, R: 0.05, tauR: 120 * HOUR },
      });
    } else if (roll < backP + 0.25) {
      // 밀어붙인다
      const move = th.drop * rng.range(0.25, 0.5);
      const text = fill(rng.pick(TARIFF_ESCALATE), { p: partner.name, g: partner.goods, r: Math.min(145, th.rate * 2) });
      post(ctx, time, text, `"${partner.short} 관세 ${Math.min(145, th.rate * 2)}%로 인상"`, { direct: marketDirect(rng, move), vib: partner.vib ? partner.vib * 0.5 : undefined, uno: partner.uno ? partner.uno * 0.5 : undefined }, 0.12);
      p.fatigue += 0.5;
      // 강행 뒤에도 대부분은 결국 협상 (한 번 더 기회)
      if (rng.chance(0.6)) p.threats.push({ ...th, id: p.seq++, kind: 'tariff', drop: th.drop + move, rate: Math.min(145, th.rate * 2), resolveAt: time + rng.range(7, 30) * DAY, teased: false });
    }
    // 나머지는 흐지부지 (말 없이 잊힌다)
    return;
  }
  if (th.kind === 'fed') {
    if (rng.chance(0.6)) {
      const move = -th.drop * rng.range(0.5, 0.8);
      const text = fill(rng.pick(FED_WALKBACK), { c: PRESIDENT.chair });
      post(ctx, time, text, `"${PRESIDENT.chair} 의장 해임할 생각 없다"`, { direct: marketDirect(rng, move) });
    }
    return;
  }
  if (th.kind === 'company') {
    const i = TICKER_INDEX[th.target];
    if (i === undefined) return;
    const c = COMPANIES[i];
    const text = fill(rng.pick(COMPANY_TURN), { n: shortName(c.ticker, c.name), s: rng.pick([5, 8, 10]) });
    post(ctx, time, text, `"${shortName(c.ticker, c.name)}와 훌륭한 합의"`, { direct: { [c.ticker]: rng.range(0.04, 0.09) }, kernel: KERNEL_STOCK, heat: { [c.ticker]: 3 } });
  }
}

// ── 일정 발언 (연설·회견·정상회담) ──
function scheduled(ctx: NewsContext, t0: number, t1: number, p: PresidentState) {
  for (const ev of eventsBetween(t0, t1)) {
    if (ev.kind !== 'president') continue;
    const r = eventRng(ctx.state.seed, ev.id, 7);
    const roll = r.next();
    const before = ctx.items.length;
    if (roll < 0.33) dealOptimism(ctx, r, ev.time, p);
    else if (roll < 0.43) tariffThreat(ctx, r, ev.time, p);
    else if (roll < 0.63) sectorPolicy(ctx, r, ev.time);
    else if (roll < 0.7) fedAttack(ctx, r, ev.time, p);
    else noise(ctx, r, ev.time);
    for (const n of ctx.items.slice(before)) {
      n.eventId = ev.id;
      n.eventPhase = 'result';
      n.headline = n.headline.replace('홀컴 대통령', `[${ev.title.replace('홀컴 대통령 ', '').replace('홀컴 대통령', '')}] 홀컴 대통령`);
    }
  }
}

/** 한 바의 대통령 글 */
export function stepPresident(ctx: NewsContext): void {
  const st: MarketState = ctx.state;
  const p = (st.president ??= initPresident(st.index.level));
  const t0 = ctx.t0;
  const t1 = t0 + BAR_MS;
  const rng = Rng.of(st.seed, STREAM_PRESIDENT, ctx.bar);
  p.fatigue *= Math.pow(0.5, BAR_MS / FATIGUE_HALF);
  const at = () => t0 + rng.int(0, 299) * 1000;

  // 위협 결말
  if (p.threats.length) {
    const due = p.threats.filter((x) => x.resolveAt >= t0 && x.resolveAt < t1);
    p.threats = p.threats.filter((x) => x.resolveAt >= t1);
    for (const th of due) resolve(ctx, Rng.of(st.seed, STREAM_PRESIDENT, th.id, 99), th, p);
    // 큰 후퇴 몇 시간 전 "지금 사라" (2025-04-09 참고)
    for (const th of p.threats) {
      if (th.teased || (th.kind !== 'mega' && th.kind !== 'tariff')) continue;
      const lead = th.resolveAt - t0;
      if (lead > 2 * HOUR && lead <= 4 * HOUR) {
        th.teased = true;
        const r = Rng.of(st.seed, STREAM_PRESIDENT, th.id, 99);
        // 결말이 후퇴로 정해진 경우에만 (같은 난수로 미리 본다)
        if (r.next() < (th.kind === 'mega' ? 0.75 : 0.6) && (th.kind === 'mega' || rng.chance(0.4))) {
          post(ctx, at(), rng.pick(BUY_CALL), '"지금이 매수 적기!!!"', { direct: marketDirect(rng, 0.003) });
        }
      }
    }
  }

  scheduled(ctx, t0, t1, p);

  const w = hourWeight(t0) / BARS_PER_DAY;
  if (rng.chance(RATE.tariff * w)) tariffThreat(ctx, rng, at(), p);
  if (rng.chance(RATE.fed * w)) fedAttack(ctx, rng, at(), p);
  if (rng.chance(RATE.attack * w)) companyAttack(ctx, rng, at(), p);
  if (rng.chance(RATE.praise * w)) companyPraise(ctx, rng, at());
  if (rng.chance(RATE.deal * w)) dealOptimism(ctx, rng, at(), p);
  if (rng.chance(RATE.sector * w)) sectorPolicy(ctx, rng, at());
  if (rng.chance(RATE.geo * w)) geoPost(ctx, rng, at());
  if (rng.chance(RATE.noise * w)) noise(ctx, rng, at());

  // 지수 반응 글: 크게 빠진 날 남 탓, 신고가면 자랑
  if (ctx.session === 'regular' && st.tradingDay) {
    const chg = st.index.prevClose ? st.index.level / st.index.prevClose - 1 : 0;
    if (chg <= -0.018 && p.blameDay !== st.tradingDay && rng.chance(0.04)) {
      p.blameDay = st.tradingDay;
      post(ctx, at(), fill(rng.pick(BLAME_LOW), { c: PRESIDENT.chairNick }), '"주가 하락은 내 탓 아니다"', {});
    }
    if (st.index.level > p.hi) {
      p.hi = st.index.level;
      if (t0 - p.bragAt > 5 * DAY && rng.chance(0.08)) {
        p.bragAt = t0;
        post(ctx, at(), rng.pick(BRAG_HIGH), '"낙스큐 또 사상 최고치!!!"', {});
      }
    }
  }
}

