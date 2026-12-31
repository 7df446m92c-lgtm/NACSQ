// 신규 상장 진행기. 상장 일정(listings/schedule.ts)에 맞춰 기사를 내고, 공모가와 첫 가격을 정하고,
// 첫 거래 시각이 되면 종목을 시장에 넣는다. 회사별 내용은 listings/의 자료에서만 읽는다.
//
// 상장 전에는 다른 난수를 건드리지 않는다. 첫 단계가 오기 전까지 시장은 이 회사가 없을 때와 똑같다.
import { josa } from './president';
import { ALL_COMPANIES, BASE_N, COMPANIES, N, TICKER_INDEX, setListedCount, sharesOf } from './data/companies';
import { movedEarnings } from './events';
import { LISTINGS, listingOf } from './listings';
import { ipoTimes, movedEarningsDay, specRev, stagesOf, tradingDayFrom } from './listings/schedule';
import type { IpoStage, ListingSpec } from './listings/types';
import { VENUES, type Venue } from './listings/venues';
import { BAR_MS, DAY, barStart, HOUR, MIN, etWall, parseYmd, ymdKey } from './calendar';
import { emit, type EmitSpec, type NewsContext } from './news';
import type { StaticCtx } from './model';
import { Rng, strKey } from './rng';
import type { DailyBar, MarketState, StockState } from './types';

/** 상장 한 건의 진행 기록 (저장된다) */
export interface IpoRec {
  /** 어떤 조건으로 진행했나 (listings/schedule.ts specRev) */
  rev: number;
  /** 지금 공모가 희망 범위 */
  low: number;
  high: number;
  /** 공모 인기. 범위 조정 때 정해진다 */
  demand: number;
  /** 신고서를 공개할 때 지수 (그 뒤 시장 분위기가 공모에 영향을 준다) */
  idx0: number;
  offer?: number;
  /** 첫 거래 가격. 첫 거래 전에는 화면에 내보내지 않는다 */
  open?: number;
  /** 유동주식 (주) */
  float: number;
  green?: 'used' | 'bought';
  unlocked?: boolean;
  /** 이전 상장: 우리 시장이 시작된 뒤 옛 거래소에서 거래된 일봉. 첫 거래가 시작되면 더 늘지 않는다 */
  past?: DailyBar[];
  /** 이전 상장: 마지막으로 일봉을 만든 때의 지수 */
  idx?: number;
}

const STREAM_IPO = strKey('ipo');
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r2 = (x: number) => Math.round(x * 100) / 100;

const rngOf = (seed: number, l: ListingSpec, salt: string) => Rng.of(seed, STREAM_IPO, strKey(l.company.ticker), strKey(salt));

function newRec(l: ListingSpec, level: number): IpoRec {
  if (l.transfer) return { rev: specRev(l), low: 0, high: 0, demand: 0, idx0: level, float: Math.round(sharesOf(l.company) * l.floatAfter), unlocked: true, past: [], idx: level };
  return { rev: specRev(l), low: l.range[0], high: l.range[1], demand: l.hype, idx0: level, float: l.offered };
}

/** 단계가 왔을 때 숫자를 정한다 (기사는 따로) */
function advance(state: MarketState, l: ListingSpec, rec: IpoRec, stage: IpoStage): void {
  const level = state.index.level;
  if (stage === 's1') rec.idx0 = level;
  if (stage === 'range') {
    const mood = rec.idx0 > 0 ? level / rec.idx0 - 1 : 0;
    rec.demand = clamp(l.hype + 0.3 * rngOf(state.seed, l, 'demand').normal() + 3 * mood, -1, 1.3);
    // 주문이 넘치면 범위를 올리고, 모자라면 내린다
    const k = rec.demand > 0.5 ? 1.07 : rec.demand < -0.4 ? 0.93 : 1;
    rec.low = Math.round(l.range[0] * k);
    rec.high = Math.round(l.range[1] * k);
  }
  if (stage === 'price') {
    const r = rngOf(state.seed, l, 'price');
    const d = rec.demand + 0.2 * r.normal();
    const mid = (rec.low + rec.high) / 2;
    rec.offer = Math.max(1, Math.round(clamp(mid + (d * (rec.high - rec.low)) / 2, rec.low * 0.95, rec.high * 1.06)));
    // 첫날 상승폭: 인기가 많을수록 크고, 공모가 아래에서 시작하는 경우도 있다
    const pop = clamp(0.08 + 0.2 * d + 0.1 * r.normal(), -0.1, 0.7);
    rec.open = r2(rec.offer * Math.exp(pop));
  }
}

/** 이 시각에 상장돼 있어야 할 종목 수 */
export function listedCountAt(t: number): number {
  return BASE_N + LISTINGS.filter((l) => ipoTimes(l).cross <= t).length;
}

/** 세계를 만들 때: 이미 시작한 상장은 지나간 단계까지 조용히 진행해 둔다 */
export function initIpo(state: MarketState, now: number): void {
  for (const l of LISTINGS) {
    const t = ipoTimes(l);
    // 옮겨 올 회사는 옛 거래소에서 이미 거래되고 있으므로 처음부터 시세를 만든다
    if (l.transfer) {
      (state.ipo ??= {})[l.company.ticker] = newRec(l, state.index.level);
      continue;
    }
    if (t.draft >= now) continue;
    const rec = newRec(l, state.index.level);
    for (const s of stagesOf(l)) if (t[s] < now) advance(state, l, rec, s);
    if (t.green < now) (rec.green = 'used'), (rec.float += Math.round(l.offered * l.greenshoe));
    if (t.unlock < now) (rec.unlocked = true), (rec.float = Math.round(sharesOf(l.company) * l.floatAfter));
    (state.ipo ??= {})[l.company.ticker] = rec;
  }
}

/** 저장된 시장이 지금 상장 목록과 어긋나는가 (목록에 없던 상장이 이미 시작했거나, 조건·날짜가 바뀌었을 때) */
export function ipoStale(state: MarketState): boolean {
  const now = barStart(state.bar);
  for (const l of LISTINGS) {
    const rec = state.ipo?.[l.company.ticker];
    if (rec ? rec.rev !== specRev(l) : l.transfer || ipoTimes(l).draft < now) return true;
  }
  return Object.keys(state.ipo ?? {}).some((t) => !listingOf(t)) || state.stocks.length !== listedCountAt(now - 1);
}

/** 바 시작: 첫 거래 시각이 된 회사를 종목에 넣고, 종목 수와 유동주식을 상태에 맞춘다 */
export function syncListings(state: MarketState, ctx: StaticCtx, t0: number): void {
  while (state.stocks.length < ALL_COMPANIES.length) {
    const l = listingOf(ALL_COMPANIES[state.stocks.length].ticker)!;
    if (ipoTimes(l).cross > t0) break;
    const rec = (state.ipo ??= {})[l.company.ticker] ?? newRec(l, state.index.level);
    if (l.transfer) {
      state.stocks.push(moveIn(state, l, rec));
      state.index.calc.factors.push(0);
      continue;
    }
    if (rec.offer === undefined) advance(state, l, rec, 'price');
    state.ipo[l.company.ticker] = rec;
    state.stocks.push(firstQuote(rec.offer!, rec.open!));
    // 첫날은 지수 밖에서 거래하고, 그날 정규장이 끝나면 들어간다 (joinIndex)
    state.index.calc.factors.push(0);
    if (l.firstQuarter) (state.earnGuide ??= {})[l.company.ticker] = { ...l.firstQuarter };
  }
  setListedCount(state.stocks.length);
  for (let i = BASE_N; i < N; i++) {
    const rec = state.ipo?.[COMPANIES[i].ticker];
    if (!rec) continue;
    ctx.floatShares[i] = rec.float;
    ctx.levelQty[i] = rec.float * 0.00002;
    // 옮겨 온 회사의 회전율은 다른 상장사와 같다
    if (!rec.past) ctx.turnover[i] = turnoverOf(rec, t0 - ipoTimes(listingOf(COMPANIES[i].ticker)!).cross);
  }
}

/** 하루 회전율. 풀린 물량이 적을 때는 손바뀜이 훨씬 잦고, 상장 첫 며칠은 공모 물량의 절반쯤이 주인을 바꾼다 */
function turnoverOf(rec: IpoRec, age: number): number {
  return rec.unlocked ? 0.008 : 0.03 + 0.25 * Math.exp(-Math.max(0, age) / (1.5 * DAY));
}

/** 옛 거래소의 마지막 종가 */
const oldClose = (l: ListingSpec, rec: IpoRec): number => rec.past?.at(-1)?.c ?? l.company.price;

/** 정규장이 끝날 때마다: 아직 옮겨 오지 않은 회사가 옛 거래소에서 하루 동안 움직인 일봉을 만든다 */
export function stepOutside(state: MarketState, day: string, t0: number): void {
  for (const l of LISTINGS) {
    if (!l.transfer || ipoTimes(l).cross <= t0) continue;
    const rec = state.ipo?.[l.company.ticker];
    if (!rec?.past) continue;
    const c = l.company;
    const r = Rng.of(state.seed, STREAM_IPO, strKey(c.ticker), strKey(day));
    const sd = c.idio / Math.sqrt(252);
    const prev = oldClose(l, rec);
    const move = c.beta * Math.log(state.index.level / (rec.idx ?? state.index.level)) + 0.8 * sd * r.t4() + c.growth / 252;
    const o = r2(prev * Math.exp(0.25 * move + 0.2 * sd * r.normal()));
    const cl = r2(prev * Math.exp(clamp(move, -0.25, 0.25)));
    const hi = Math.max(o, cl) * Math.exp(Math.abs(r.normal()) * 0.4 * sd);
    const lo = Math.min(o, cl) * Math.exp(-Math.abs(r.normal()) * 0.4 * sd);
    const v = Math.round(rec.float * 0.005 * (1 + 20 * Math.abs(move)) * Math.exp(0.3 * r.normal()));
    rec.past.push({ day, t: t0, o, h: r2(Math.max(hi, o, cl)), l: r2(Math.min(lo, o, cl)), c: cl, v });
    rec.idx = state.index.level;
  }
}

/** 옮겨 온 첫날 시세. 옛 거래소 종가가 전일 종가가 된다 */
function moveIn(state: MarketState, l: ListingSpec, rec: IpoRec): StockState {
  const r = rngOf(state.seed, l, 'move');
  const prev = oldClose(l, rec);
  rec.open = r2(prev * Math.exp(l.company.beta * Math.log(state.index.level / (rec.idx ?? state.index.level)) + 0.006 * r.normal()));
  const s = firstQuote(prev, rec.open);
  return { ...s, lnV: Math.log(prev) + clamp(0.07 * r.normal(), -0.15, 0.15), volHeat: 1.5, earnVol: undefined };
}

function firstQuote(offer: number, open: number): StockState {
  return {
    lnP: Math.log(open),
    // 첫날 오른 몫의 절반쯤은 기업 가치로 인정받고 나머지는 시간이 지나며 빠진다
    lnV: Math.log(offer) + 0.55 * Math.log(open / offer),
    newsSettled: 0,
    newsFresh: 0,
    newsApplied: 0,
    display: open,
    prevClose: offer,
    dayOpen: open,
    dayHigh: open,
    dayLow: open,
    dayVolume: 0,
    dayValue: 0,
    refAvg: open,
    haltUntil: 0,
    haltReason: '',
    luldOut: 0,
    moveFlag: 0,
    lastHeadline: '',
    volHeat: 12,
    earnVol: 1.5,
  };
}

/** 정규장이 끝나면 오늘 상장한 종목을 지수에 넣는다. 넣는 순간 지수 값은 그대로다 */
export function joinIndex(state: MarketState, ctx: StaticCtx): void {
  const { calc, level } = state.index;
  if (!(level > 0)) return;
  for (let i = BASE_N; i < N; i++) {
    if (calc.factors[i] !== 0) continue;
    const f = Math.max(...calc.factors);
    calc.factors[i] = f;
    calc.divisor += (f * state.stocks[i].display * ctx.floatShares[i]) / level;
  }
}

/** 유동주식이 늘어도 지수 값이 튀지 않게 계수를 함께 맞춘다. 늘어난 몫은 다음 정기변경 때 지수에 반영된다 */
function setFloat(state: MarketState, ctx: StaticCtx, i: number, rec: IpoRec, next: number): void {
  state.index.calc.factors[i] *= rec.float / next;
  rec.float = next;
  ctx.floatShares[i] = next;
}

const shares억 = (n: number) => `${(Math.round(n / 1e6) / 100).toLocaleString('ko-KR')}억 주`;
const nud억 = (n: number) => `${Math.round(n / 1e8).toLocaleString('ko-KR')}억 NUD`;

const PRE: IpoStage[] = ['deal', 'notice', 'approve', 'last', 'draft', 's1', 'review', 'road', 'range', 'effective', 'price', 'quote'];
/** 상장 단계별로 경쟁·협력사가 반응하는 크기 (신고서 공개 = 1) */
const RIPPLE: Partial<Record<IpoStage, number>> = { draft: 0.5, s1: 1, range: 0.3, price: 0.3 };

/** 이번 바에 예정된 상장 단계를 진행한다 */
export function stepIpo(nctx: NewsContext, ctx: StaticCtx): void {
  const { state, t0 } = nctx;
  const t1 = t0 + BAR_MS;
  announceVenues(nctx);
  for (const l of LISTINGS) {
    const times = ipoTimes(l);
    if (times.draft >= t1 || times.unlock < t0) continue;
    const t = l.company.ticker;
    const rec = ((state.ipo ??= {})[t] ??= newRec(l, state.index.level));
    for (const stage of stagesOf(l)) {
      // 통합 합의는 회사마다가 아니라 거래소마다 한 번만 낸다
      if (stage === 'deal' || times[stage] < t0 || times[stage] >= t1) continue;
      const before: [number, number] = [rec.low, rec.high];
      advance(state, l, rec, stage);
      const story = l.transfer ? writeMove(l, rec, stage) : write(state, ctx, l, rec, stage, before);
      const pre = PRE.includes(stage);
      const k = RIPPLE[stage];
      emit(nctx, {
        time: times[stage],
        category: 'company',
        certainty: '공식',
        source: 'NACSQ 공시',
        ipo: t,
        eventId: `ipo-${t}-${stage}`,
        eventPhase: 'result',
        ...(k ? { ripple: Object.fromEntries(Object.entries(l.peers).map(([p, A]) => [p, A * k])) } : {}),
        ...(pre ? {} : { direct: { [t]: 0 } }),
        ...story,
        body: l.notes?.[stage] ? `${story.body} ${l.notes[stage]}` : story.body,
      });
    }
  }
}

/** 두 거래소의 통합 합의: 어느 회사가 언제 옮겨 오는지 한꺼번에 알린다 */
function announceVenues(nctx: NewsContext): void {
  const { t0 } = nctx;
  for (const v of Object.values(VENUES)) {
    const ls = movesOf(v);
    if (!ls.length) continue;
    const at = ipoTimes(ls[0]).deal;
    if (at < t0 || at >= t0 + BAR_MS) continue;
    const days = [...new Set(ls.map((l) => l.listDay))];
    emit(nctx, {
      time: at,
      category: 'market',
      source: 'NACSQ 상장부',
      headline: `${v.headline} ${ls.length}개사 이전 상장`,
      body: `${v.body} ${ls.length}개사가 ${dayKo(days[0])}부터 ${dayKo(days[days.length - 1])}까지 ${days.length}차례로 나눠 옮겨 온다. 날짜는 뉴욕 기준이다.\n${days.map((d, k) => `${k + 1}차 ${dayKo(d)}: ${ls.filter((l) => l.listDay === d).map((l) => l.nick).join(', ')}`).join('\n')}\n주주가 갖고 있는 주식 수는 그대로이고, 새 주식은 팔지 않는다.`,
      certainty: '공식',
      importance: 3,
      eventId: `venue-${v.key}`,
      eventPhase: 'result',
    });
  }
}
/** 이 거래소에서 옮겨 오는 회사 (첫 거래 순서) */
export const movesOf = (v: Venue): ListingSpec[] => LISTINGS.filter((l) => l.transfer?.venue === v.key);

const dayKo = (key: string) => `${parseYmd(key).m}월 ${parseYmd(key).d}일`;

function writeMove(l: ListingSpec, rec: IpoRec, stage: IpoStage): Story {
  const c = l.company;
  const nm = l.nick;
  const v = VENUES[l.transfer!.venue];
  const cap = (oldClose(l, rec) * sharesOf(c)) / 1e12;
  const late = movedEarnings(l);
  switch (stage) {
    case 'notice':
      return { headline: `${nm} 이사회, NACSQ 이전 상장 의결`, body: `${josa(nm, '은/는')} ${dayKo(l.listDay)}부터 NACSQ에서 티커 ${c.ticker}로 거래된다고 공시했다. ${v.short}에는 상장 폐지를 신청했다. ${josa(l.s1.financials[1][0], '은/는')} 매출 ${l.s1.financials[1][1].toLocaleString('ko-KR')}억 NUD, 순이익 ${l.s1.financials[1][3].toLocaleString('ko-KR')}억 NUD였다.${late ? ` ${late.quarter!.replace(' ', '년 ').replace('Q', '분기')} 실적은 이전을 마친 뒤 ${dayKo(ymdKey(movedEarningsDay(l)))}에 발표한다.` : ''}` };
    case 'approve':
      return { source: 'NACSQ 상장부', headline: `NACSQ, ${nm}(${c.ticker}) 이전 상장 승인`, body: `상장 요건 심사를 마쳤다. 첫 거래일은 뉴욕 시각 ${dayKo(l.listDay)}이다.` };
    case 'last':
      return { source: v.short, headline: `${nm}, ${v.short} 마지막 거래 마쳐`, body: `마지막 종가는 ${oldClose(l, rec).toFixed(2)} NUD다. 다음 거래일 정규장 개장과 함께 NACSQ에서 거래를 시작한다.` };
    default:
      return {
        source: 'NACSQ 상장부',
        headline: `${nm}(${c.ticker}) NACSQ 첫 거래, ${rec.open!.toFixed(2)} NUD에 시작`,
        body: `시가총액은 ${cap >= 1 ? `${cap.toFixed(2)}조` : `${Math.round(cap * 1e4).toLocaleString('ko-KR')}억`} NUD다. 상장 종목은 ${N}개로 늘었다. NACSQ Composite에는 다음 거래일부터 들어간다.`,
        importance: 2,
      };
  }
}

type Story = Pick<EmitSpec, 'headline' | 'body'> & Partial<EmitSpec>;

function write(state: MarketState, ctx: StaticCtx, l: ListingSpec, rec: IpoRec, stage: IpoStage, before: [number, number]): Story {
  const c = l.company;
  const nm = l.nick;
  const lead = l.underwriters[0];
  const i = TICKER_INDEX[c.ticker];
  const day = parseYmd(l.listDay);
  const dayKo = `${day.m}월 ${day.d}일`;
  switch (stage) {
    case 'draft':
      return {
        headline: `${nm}, NACSQ 상장 추진… NSEC에 신고서 초안 비공개 제출`,
        body: `${josa(nm, '은/는')} ${l.draftWhen} 증권거래위원회(NSEC)에 상장 신고서 초안을 비공개로 냈다고 밝혔다. 공모 규모와 가격은 아직 정하지 않았다.`,
        importance: 2,
      };
    case 's1':
      return {
        source: 'NSEC 전자공시',
        headline: `${nm}, 상장 신고서(S-1) 공개… 티커 ${c.ticker}`,
        body: `${josa(nm, '은/는')} NSEC에 증권신고서를 공개로 냈다. ${l.s1.financials[1][0]} 매출은 ${l.s1.financials[1][1]}억 NUD, 순이익은 ${l.s1.financials[1][3]}억 NUD다. 대표 주관사는 ${josa(lead, '이/가')} 맡았다.`,
        importance: 3,
      };
    case 'review':
      return { source: 'NSEC 전자공시', headline: `${nm}, 상장 신고서 고쳐 다시 제출`, body: `NSEC 심사 의견을 반영한 정정 신고서다. 심사가 끝나야 공모가 희망 범위를 정하고 로드쇼를 시작할 수 있다.` };
    case 'road':
      return {
        headline: `${nm} 공모가 희망 범위 ${rec.low}~${rec.high} NUD… 오늘부터 로드쇼`,
        body: `새로 파는 주식은 ${shares억(l.offered)}로, 범위 가운데 값이면 ${nud억(((rec.low + rec.high) / 2) * l.offered)}를 모은다. NACSQ는 티커 ${c.ticker}의 상장을 승인했다. 첫 거래 예정일은 뉴욕 시각 ${dayKo}이다.`,
        importance: 2,
      };
    case 'range': {
      const up = rec.low > before[0];
      if (rec.low === before[0]) return { headline: `${nm}, 공모가 희망 범위 ${rec.low}~${rec.high} NUD 유지`, body: `로드쇼에서 들어온 주문을 확인한 뒤 처음 범위를 그대로 두기로 했다. 공모가는 첫 거래 전날 저녁에 정한다.` };
      return {
        headline: `${nm}, 공모가 희망 범위 ${rec.low}~${rec.high} NUD로 ${up ? '올려' : '내려'}`,
        body: `처음 범위는 ${before[0]}~${before[1]} NUD였다. ${up ? '로드쇼에서 기관 주문이 공모 물량을 크게 넘었다' : '로드쇼에서 들어온 주문이 공모 물량에 못 미쳤다'}고 주관사단이 설명했다. 공모가는 첫 거래 전날 저녁에 정한다.`,
        importance: 2,
      };
    }
    case 'effective':
      return { source: 'NSEC 전자공시', headline: `NSEC, ${nm} 상장 신고서 효력 선언`, body: `이제 주식을 팔 수 있다. 회사와 주관사단은 오늘 저녁 공모가를 정한다.` };
    case 'price': {
      const where = rec.offer! > rec.high ? '희망 범위를 넘는 값이다' : rec.offer! < rec.low ? '희망 범위보다 낮은 값이다' : '희망 범위 안에서 정해졌다';
      return {
        headline: `${nm} 공모가 ${rec.offer} NUD 확정, ${nud억(rec.offer! * l.offered)} 조달`,
        body: `${where}. 새 주식 ${shares억(l.offered)}를 판다. 주관사단은 30일 안에 ${shares억(l.offered * l.greenshoe)}를 더 살 수 있다. 첫 거래는 뉴욕 시각 ${dayKo} NACSQ에서 시작한다.`,
        importance: 3,
      };
    }
    case 'quote':
      return { source: 'NACSQ 상장부', headline: `${nm}(${c.ticker}) 첫 거래 앞두고 호가 접수 시작`, body: `주문을 모아 한 가격에 체결하는 방식으로 시초가를 정한다. 시작 시각은 ${josa(lead, '이/가')} 주문을 확인한 뒤 정한다. 공모가는 ${rec.offer} NUD다.`, importance: 2 };
    case 'cross':
      return {
        source: 'NACSQ 상장부',
        headline: `${nm}(${c.ticker}) NACSQ 상장, 시초가 ${rec.open!.toFixed(2)} NUD`,
        body: `공모가는 ${rec.offer} NUD였다. 상장 종목은 ${N}개로 늘었다. NACSQ Composite에는 다음 거래일부터 들어간다.`,
        importance: 3,
      };
    case 'close':
      return { headline: `${nm}, 공모 마감… ${nud억(rec.offer! * l.offered)} 납입 완료`, body: `공모 주식 ${shares억(l.offered)}의 대금 납입이 끝났다.` };
    case 'green': {
      const extra = Math.round(l.offered * l.greenshoe);
      rec.green = state.stocks[i].display >= rec.offer! ? 'used' : 'bought';
      if (rec.green === 'used') {
        setFloat(state, ctx, i, rec, rec.float + extra);
        return { headline: `${nm} 주관사단, 초과배정 옵션 전부 행사`, body: `공모가 ${rec.offer} NUD로 ${shares억(extra)}를 더 샀다. 초기 투자자가 갖고 있던 물량을 넘긴 것이라 전체 주식 수는 그대로다.` };
      }
      return { headline: `${nm} 주관사단, 초과배정 물량 시장에서 되사`, body: `초과배정 옵션을 쓰지 않고 ${shares억(extra)}를 시장에서 사서 채웠다.`, direct: { [c.ticker]: 0.012 } };
    }
    case 'quiet': {
      const [a, b] = l.s1.risks;
      return {
        source: lead,
        certainty: '보도',
        headline: `${nm} 주관사 ${l.underwriters.length}곳, 첫 분석 보고서 발간`,
        body: `상장 뒤 25일 동안 묶였던 보고서 금지 기간이 끝났다. 보고서들은 '${a[0]}'${b ? `, '${b[0]}'` : ''} 항목을 가장 자세히 다뤘다.`,
        direct: { [c.ticker]: clamp(0.02 * rngOf(state.seed, l, 'quiet').normal(), -0.04, 0.04) },
      };
    }
    case 'unlock': {
      const next = Math.round(sharesOf(c) * l.floatAfter);
      const freed = next - rec.float;
      setFloat(state, ctx, i, rec, next);
      rec.unlocked = true;
      ctx.turnover[i] = turnoverOf(rec, 0);
      return {
        headline: `${nm} 보호예수 해제, ${shares억(freed)} 거래 가능`,
        body: `상장 뒤 180일이 지나 임직원과 초기 투자자가 주식을 팔 수 있게 됐다. ${l.head.join(' ')}의 매도 계획은 신고되지 않았다.`,
        importance: 2,
        direct: { [c.ticker]: clamp(-0.03 + 0.012 * rngOf(state.seed, l, 'unlock').normal(), -0.06, 0) },
        heat: { [c.ticker]: 3 },
      };
    }
    default:
      throw new Error(`공모 상장에 없는 단계: ${stage}`);
  }
}

// ── 화면 ──
export interface IpoView {
  ticker: string;
  /** upcoming 상장 전, quote 첫날 호가 접수 중, listed 거래 중 */
  status: 'upcoming' | 'quote' | 'listed';
  /** 다른 거래소에서 옮겨 오는 회사면 그 거래소와 가장 최근 종가 */
  move: { venue: string; close: number } | null;
  /** 지금까지 끝난 마지막 단계 */
  stage: IpoStage | null;
  stages: { stage: IpoStage; time: number; done: boolean }[];
  /** 공모가 희망 범위 (공개된 뒤에만) */
  range: [number, number] | null;
  /** 처음 범위에서 바뀌었나 */
  moved: 1 | -1 | 0;
  offer: number | null;
  open: number | null;
  offered: number;
  float: number;
  green: IpoRec['green'] | null;
  /** 첫날 호가 접수 중 예상 체결가 */
  book: { price: number; paired: number; gap: number } | null;
}

export function ipoViews(state: MarketState, now: number): IpoView[] {
  return LISTINGS.map((l) => {
    const t = l.company.ticker;
    const times = ipoTimes(l);
    const rec = state.ipo?.[t];
    const stages = stagesOf(l).map((stage) => ({ stage, time: times[stage], done: times[stage] <= now }));
    const last = stages.filter((s) => s.done).pop()?.stage ?? null;
    const status = times.cross <= now ? 'listed' : times.quote <= now ? 'quote' : 'upcoming';
    const has = (s: IpoStage) => !!rec && times[s] <= now;
    return {
      ticker: t,
      status,
      move: l.transfer ? { venue: l.transfer.venue, close: rec ? oldClose(l, rec) : l.company.price } : null,
      stage: last,
      stages,
      range: !l.transfer && has('road') ? [rec!.low, rec!.high] : null,
      moved: !l.transfer && has('range') ? (Math.sign(rec!.low - l.range[0]) as 1 | -1 | 0) : 0,
      offer: has('price') ? (rec!.offer ?? null) : null,
      open: has('cross') ? (rec!.open ?? null) : null,
      offered: l.offered,
      float: rec?.float ?? l.offered,
      green: rec?.green ?? null,
      book: status === 'quote' && rec?.open ? indicative(state.seed, l, rec, now) : null,
    };
  });
}

/** 호가 접수 중 예상 체결가: 공모가 근처에서 시작해 흔들리다가 시초가로 모인다 (5초마다 갱신) */
export function indicative(seed: number, l: ListingSpec, rec: IpoRec, now: number): { price: number; paired: number; gap: number } {
  const times = ipoTimes(l);
  const step = Math.floor(now / 5000);
  const f = clamp((now - times.quote) / (times.cross - times.quote), 0, 1);
  const r = Rng.of(seed, STREAM_IPO, strKey(l.company.ticker), step);
  const [a, b, c] = [1, 2, 3].map((k) => 6.28 * Rng.of(seed, STREAM_IPO, strKey(l.company.ticker), k).next());
  const m = (now - times.quote) / MIN;
  const wave = 0.5 * Math.sin(m / 9 + a) + 0.3 * Math.sin(m / 3.7 + b) + 0.2 * Math.sin(m / 1.3 + c);
  const pull = 1 - Math.pow(1 - f, 1.6);
  const ln = Math.log(rec.offer!) + pull * Math.log(rec.open! / rec.offer!) + (1 - f) * 0.05 * wave + (1 - f) * 0.004 * r.normal();
  const paired = Math.round((l.offered * (0.03 + 0.3 * Math.pow(f, 1.3)) * (1 + 0.01 * r.normal())) / 100) * 100;
  const gap = Math.round((l.offered * 0.08 * (1 - f) * (wave + 0.4 * rec.demand)) / 100) * 100;
  return { price: r2(Math.exp(ln)), paired, gap };
}

/** 옵션은 상장하고 3거래일이 지나야 생긴다 */
export function optionsReady(i: number, now: number): boolean {
  if (i < BASE_N) return true;
  const l = listingOf(ALL_COMPANIES[i].ticker)!;
  const et = etWall(now + 4 * HOUR);
  // 옮겨 온 회사는 옵션도 다음 거래일에 바로 이어진다
  return ymdKey({ y: et.y, m: et.m, d: et.d }) >= ymdKey(tradingDayFrom(parseYmd(l.listDay), l.transfer ? 1 : 3));
}


