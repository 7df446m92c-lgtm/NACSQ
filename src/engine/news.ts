// 뉴스 생성기 (엔진 7장). 범주별 포아송 과정 + 일정 사건(와칸다 회의, 화물선, RDA 가이던스) + 후속 뉴스.
// 모든 난수는 (시드, 바, 용도) 키로 만들기 때문에 같은 시각에는 같은 뉴스가 나온다.

import { BASE_N, COMPANIES, N, TICKER_INDEX, idx } from './data/companies';
import { SPOKES, fits } from './data/companyTraits';
import { COMPANY_SPECIFIC, GENERIC_COMPANY, MACRO_NEWS, SECTOR_NEWS, type CompanyTemplate } from './data/newsTemplates';
import { wordFor } from './data/recallWords';
import { COMPANY_DARK, DARK_FROM, DARK_RATE, SECTOR_DARK, SOCIETY_NEWS } from './dark';
import { DARK_MACRO } from './dark/sector';
import { ANY_DAY, COMPANY_OWN, NOT_FILED, OWN_FROM, type OwnTemplate } from './own';
import { placeStands } from './places';
import { SHARED_MEAN, sharedFor } from './own/situation';
import type { Tag } from './data/world';
import { BAR_MS, DAY, HOUR, MIN, etToUtc, etWall, ymdKey, type Session, type YMD } from './calendar';
import { kernelFor, propagate, type Spread } from './propagate';
import { Rng, STREAM, strKey } from './rng';
import { REST_FROM, restDayAt } from './restDay';
import { stepRestNews } from './restNews';
import { processScheduled } from './scheduled';
import { stepPresident } from './president';
import { CM_TARGET, Y_TARGET, type CmKey } from './futures';
import { processFuturesNews } from './futuresNews';
import { bumpCmStress } from './commodityShock';
import { companyVars, openStories, openStory, processStories, scriptFor, storyVars } from './stories';
import { eventsBetween } from './events';
import { fillLine } from './talk/dsl';
import { FILING_FROM, PENSION, gothamStake } from './filingNews';
import { applyReading, readMacro, readNews, watchMacro } from './reading';
import type { PastCloses } from './records';
import type { MarketState, NewsItem, ReadKind } from './types';

export const VIB_TARGET = -1;
export const UNO_TARGET = -2;

export interface NewsContext {
  state: MarketState;
  bar: number;
  t0: number;
  session: Session;
  items: NewsItem[];
  /** 종목의 지난 정규장 종가 전부 (records.ts). 없으면 지난 종가가 필요한 기사는 짧게 쓴다 */
  past?: (i: number) => PastCloses;
}

export interface EmitSpec {
  time: number;
  category: NewsItem['category'];
  source: string;
  headline: string;
  body: string;
  certainty: NewsItem['certainty'];
  importance?: 1 | 2 | 3;
  /** 직접 충격 (티커 → 로그수익률) */
  direct?: Record<string, number>;
  industry?: boolean;
  tags?: { tag: Tag; I: number }[];
  /** 원자재 공포·투기 성분(x)에 들어가는 충격 */
  vib?: number;
  uno?: number;
  /** 원유 선물 충격 (로그) */
  cm?: Partial<Record<CmKey, number>>;
  /** 국채 2년물·10년물 금리 충격 (%p, 0.1 = 10bp) */
  y2?: number;
  y10?: number;
  arc?: string;
  /** 커널 덮어쓰기 */
  kernel?: Partial<{ J: number; tau: number; R: number; tauR: number }>;
  /** 적정가치에도 영구 반영 (티커 → 로그). 실적처럼 기업 가치 자체가 바뀌는 사건 */
  fundamental?: Record<string, number>;
  /** 거래량 열기 (티커 → 더할 값). 없으면 직접 충격 크기로 정한다 */
  heat?: Record<string, number>;
  eventId?: string;
  eventPhase?: NewsItem['eventPhase'];
  report?: NewsItem['report'];
  flip?: 1 | -1;
  /** 신규 상장 기사의 회사 (아직 상장 전일 수 있다) */
  ipo?: string;
  /** 시장이 해석할 소식: 주인공 회사와, 같은 이야기 앞 기사의 해석 (reading.ts) */
  read?: { ticker: string; prior?: ReadKind; keep?: boolean; kind?: string; sequel?: boolean; of?: string };
  /** 관련 종목으로 표시하지 않고 넘기는 충격 (티커 → 로그수익률). 상장 소식에 경쟁·협력사가 반응할 때 */
  ripple?: Record<string, number>;
  /** 관련 회사로 번지지 않는 소식 (지분 공시처럼 그 주식의 수급 얘기일 때) */
  alone?: boolean;
}

/** 직접 충격 크기에 따른 거래량 열기 */
export function heatFor(A: number): number {
  return Math.min(5, 22 * Math.abs(A));
}

export function addHeat(state: MarketState, i: number, h: number): void {
  const s = state.stocks[i];
  s.volHeat = Math.min(12, (s.volHeat ?? 0) + h);
}

/** 경쟁사 반응은 두세 시간에 다 들어가고, 고객이 정말 옮겨 갔는지 확인되는 몇 주에 걸쳐 되돌아간다 (한 회사가 끝없이 밀리지 않게) */
export const RIVAL_KERNEL = { J: 0.5, tau: 2 * HOUR, R: 1, tauR: 12 * DAY };

/** 뉴스를 만들고 6채널로 퍼뜨려 가격 충격(impulse)을 쌓는다. */
export function emit(ctx: NewsContext, spec: EmitSpec): NewsItem {
  const { state } = ctx;
  // 쉬는 날에는 공시가 접수되지 않는다. 회사가 언론에 알린 소식으로 낸다
  if (spec.source === 'NACSQ 공시' && restDayAt(spec.time)) spec = { ...spec, source: '브리지스 카이랄 속보', certainty: '보도' };
  // 도시가 닫히면 그 도시 신문도 나오지 않는다 (마지막 호는 세계 사건 기사다)
  if (!spec.arc && spec.source === '라쿤 타임스' && !placeStands(state, spec.source, spec.time)) spec = { ...spec, source: '브리지스 카이랄 속보' };
  const reading = spec.read ? readNews(state, { ...spec, ...spec.read, A: spec.direct?.[spec.read.ticker] ?? 0 }) : undefined;
  if (reading) spec = { ...spec, direct: { ...spec.direct, [spec.read!.ticker]: spec.direct![spec.read!.ticker] * reading.own }, kernel: reading.kernel ?? spec.kernel };
  const direct = new Map<number, number>();
  for (const [t, A] of Object.entries(spec.direct ?? {})) direct.set(idx(t), A);
  const spreads: Spread[] = spec.alone ? [...direct].map(([stock, A]) => ({ stock, A, channel: 'D' as const })) : direct.size || spec.tags?.length ? propagate(direct, { industry: spec.industry, tags: spec.tags, read: !!reading }) : [];
  // 경쟁사 반응. 공급망처럼 천천히 번지지 않고 소식이 나온 날 대부분 들어간다
  for (const [t, A] of reading?.rivals ?? []) spreads.push({ stock: idx(t), A, channel: 'R' });
  const impact: Record<string, number> = {};
  const sum: Record<string, number> = {};
  for (const s of spreads) {
    const k = { ...kernelFor(s.channel, spec.certainty), ...(s.channel === 'D' ? spec.kernel : s.channel === 'R' && reading ? RIVAL_KERNEL : {}) };
    state.impulses.push({ target: s.stock, A: s.A, J: k.J, tau: k.tau, R: k.R, tauR: k.tauR, t0: spec.time });
    const t = COMPANIES[s.stock].ticker;
    sum[t] = (sum[t] ?? 0) + s.A;
  }
  for (const [t, A] of Object.entries(sum)) if (Math.abs(A) >= 0.004) impact[t] = Math.round(A * 1000) / 10;
  for (const [t, A] of Object.entries(spec.ripple ?? {})) {
    if (!(t in TICKER_INDEX)) continue;
    state.impulses.push({ target: TICKER_INDEX[t], A, ...kernelFor('R', spec.certainty), t0: spec.time });
    if (Math.abs(A) >= 0.004) impact[t] = Math.round(A * 1000) / 10;
  }
  const cK = { J: 0.6, tau: 3 * HOUR, R: 0.1, tauR: 5 * DAY, ...spec.kernel };
  if (spec.vib) state.impulses.push({ target: VIB_TARGET, A: spec.vib, ...cK, t0: spec.time });
  if (spec.uno) state.impulses.push({ target: UNO_TARGET, A: spec.uno, ...cK, t0: spec.time });
  if (spec.vib) impact['VIB'] = Math.round(spec.vib * 1000) / 10;
  if (spec.uno) impact['UNO'] = Math.round(spec.uno * 1000) / 10;
  for (const [k, A] of Object.entries(spec.cm ?? {}) as [CmKey, number][]) {
    if (!A) continue;
    state.impulses.push({ target: CM_TARGET[k], A, ...cK, t0: spec.time });
    impact[k] = Math.round(A * 1000) / 10;
  }
  // 원자재 충격이 크면 원자재 스트레스가 쌓여 며칠 동안 시장 변동성이 커진다
  bumpCmStress(state, { CL: spec.cm?.CL, vib: spec.vib, uno: spec.uno });
  // 원유 충격은 물가 기대를 거쳐 국채 금리로 번진다 (원유 10% → 2년물 약 5bp, 10년물 약 4bp)
  const oil = spec.cm?.CL ?? 0;
  const y2 = spec.y2 ?? (oil ? oil * 0.5 : 0);
  const y10 = spec.y10 ?? (oil ? oil * 0.4 : 0);
  // 국채 금리는 금방 대부분 반영되고 며칠에 걸쳐 일부 되돌린다
  const yK = { J: 0.8, tau: HOUR, R: 0.25, tauR: 5 * DAY };
  if (y2) state.impulses.push({ target: Y_TARGET.US2Y, A: y2, ...yK, t0: spec.time });
  if (y10) state.impulses.push({ target: Y_TARGET.US10Y, A: y10, ...yK, t0: spec.time });

  const tickers = Object.keys(spec.direct ?? {});
  for (const t of tickers) state.stocks[TICKER_INDEX[t]].lastHeadline = spec.headline;
  // 급등락 기사에서 까닭으로 들 수 있는 소식: 몇 개 회사만 다룬 기사이고 충격이 뚜렷할 때
  if (tickers.length <= 3 && spec.category !== 'market') {
    for (const [t, A] of Object.entries(spec.direct ?? {})) if (Math.abs(A) >= 0.01) state.stocks[TICKER_INDEX[t]].lastCause = { headline: spec.headline, time: spec.time, dir: A > 0 ? 1 : -1 };
  }
  for (const [t, A] of Object.entries(spec.direct ?? {})) if (!spec.heat) addHeat(state, TICKER_INDEX[t], heatFor(A));
  for (const [t, h] of Object.entries(spec.heat ?? {})) addHeat(state, TICKER_INDEX[t], h);
  for (const [t, d] of Object.entries(spec.fundamental ?? {})) state.stocks[TICKER_INDEX[t]].lnV += d;
  const item: NewsItem = {
    id: `n${state.newsSeq++}`,
    time: spec.time,
    category: spec.category,
    source: spec.source,
    headline: spec.headline,
    body: spec.body,
    tickers,
    impact,
    certainty: spec.certainty,
    importance: spec.importance ?? 1,
    arc: spec.arc,
    eventId: spec.eventId,
    eventPhase: spec.eventPhase,
    ...(spec.report ? { report: spec.report } : {}),
    ...(spec.flip ? { flip: spec.flip } : {}),
    ...(spec.ipo ? { ipo: spec.ipo } : {}),
  };
  if (reading) applyReading(state, reading, item);
  ctx.items.push(item);
  return item;
}

// ── 발생률 ──
/** 쉬는 날 돌발 기사(사고·유출·시위 …)의 비중. 나머지는 restNews.ts의 읽을거리가 채운다 */
const REST_WEIGHT = 0.3;
function timeWeight(t: number, session: Session): number {
  if (restDayAt(t)) return REST_WEIGHT;
  const et = etWall(t);
  // 일요일 밤 데이마켓이 열리면 평일 밤과 같다
  if (et.dow === 0 && session === 'day' && t >= REST_FROM) return 0.8;
  if (et.dow === 0 || et.dow === 6) return 0.25;
  switch (session) {
    case 'regular':
      return 1.9;
    case 'pre':
      return 1.3;
    case 'day':
      return 0.8;
    default:
      return 0.4;
  }
}

const BARS_PER_DAY = DAY / BAR_MS;

const HOME_MEDIA: [string, string][] = [
  ['뉴욕', '데일리 뷰글'],
  ['고담', '고담 가제트'],
  ['나이트시티', 'N54 뉴스'],
  ['라쿤시티', '라쿤 타임스'],
  ['판도라', '외곽 성계 방송'],
  ['외곽', '외곽 성계 방송'],
];

function mediaFor(home: string, certainty: NewsItem['certainty'], rng: Rng): string {
  if (certainty === '공식') return 'NACSQ 공시';
  if (certainty === '루머') return rng.chance(0.6) ? '소문 게시판' : rng.pick(['N54 뉴스', '데일리 뷰글']);
  for (const [k, m] of HOME_MEDIA) if (home.includes(k)) return m;
  return '브리지스 카이랄 속보';
}

export { SPOKES };

/**
 * 종목별 기사 풀. 좋은 기사와 나쁜 기사의 기대 충격이 같도록 고를 확률을 맞춘다.
 * (좋은 기사는 더 자주, 나쁜 기사는 드물지만 크게. 길게 보면 뉴스가 한쪽으로 쌓이지 않는다)
 */
interface Pool {
  pos: CompanyTemplate[];
  neg: CompanyTemplate[];
  pPos: number;
  /** 좋은 기사·나쁜 기사의 평균 기대 충격 */
  mean: Record<1 | -1, number>;
}
const poolCache = new Map<string, Pool>();
/** 관청·법원·거래소·이사회가 움직여야 나오는 소식. 쉬는 날에는 쓰지 않는다 */
const OFFICE_HOURS = /계약|수주|납품|발주|협상|자사주|연금|신용등급|소송|승소|패소|승인|허가|인증|면허|통과|분할|인수|합의|조달|공매도|NSEC|유상증자|청문회|갱신|반려|보류|탈락|배당|영장|증언|청원|재조사|조사 착수|연장|논의|채택|구독|주문|착공|개편|구조조정|사임|이직|가동률|매출|이익|임상|수율|특검|위원회|표준|리콜|회수|지분|매장량|보조금|예산|입찰|이사회|감사|상향|고객사|등록|안전 등급|선정|협약|독점 공급|지정|가입자|단속|경쟁 심화|신공정|경비 인력|회원 급증|하역량|판매 시작/;
const kindIn = (t: CompanyTemplate): string | undefined => (t as Partial<OwnTemplate>).kind;
/** 쉬는 날에도 쓸 수 있는 기사 */
const restful = (t: CompanyTemplate) => !OFFICE_HOURS.test(t.h) && (!kindIn(t) || ANY_DAY.has(kindIn(t)!));
function poolOf(ticker: string, rest = false, own = false): Pool {
  const key = `${ticker}${rest ? '|rest' : ''}${own ? '|own' : ''}`;
  let v = poolCache.get(key);
  if (!v) {
    const story = COMPANY_SPECIFIC[ticker] ?? [];
    const all = (own ? [...(COMPANY_OWN[ticker] ?? []), ...story] : [...GENERIC_COMPANY.filter((t) => fits(ticker, t.need, t.avoid)), ...story, ...story]).filter((t) => !rest || restful(t));
    const pos = all.filter((t) => t.sign > 0);
    const neg = all.filter((t) => t.sign < 0);
    const mean = (xs: CompanyTemplate[]) => xs.reduce((a, t) => a + (t.mag[0] + t.mag[1]) / 2, 0) / xs.length;
    const mp = mean(pos);
    const mn = mean(neg);
    // 한쪽 기사만 남는 회사는 기대 충격을 맞출 수 없으므로 비워 둔다
    v = pos.length && neg.length ? { pos, neg, pPos: mn / (mp + mn), mean: { 1: mp, [-1]: mn } as Pool['mean'] } : { pos: [], neg: [], pPos: 0.5, mean: { 1: 1, [-1]: 1 } as Pool['mean'] };
    poolCache.set(key, v);
  }
  return v;
}

/**
 * 같은 제목이 한동안 다시 나오지 않게 기사 틀을 고른다.
 * 최근에 쓴 틀은 빼고 뽑는다. 기록은 상태(recentHeads)에 남겨 껐다 켜도 같다.
 */
const FRESH_COMPANY = 30 * DAY;
export const FRESH_OTHER = 7 * DAY;
export function pickFresh<T>(state: MarketState, rng: Rng, list: T[], key: (t: T) => string, time: number, window: number): T {
  const seen = (state.recentHeads ??= {});
  const last = (t: T) => seen[key(t)] ?? -Infinity;
  const fresh = list.filter((t) => time - last(t) >= window);
  // 다 최근에 썼으면 가장 오래전에 쓴 틀
  const pick = fresh.length ? rng.pick(fresh) : list.reduce((a, b) => (last(b) < last(a) ? b : a));
  seen[key(pick)] = time;
  return pick;
}

function pruneRecentHeads(state: MarketState, now: number): void {
  const seen = state.recentHeads;
  if (!seen) return;
  for (const [k, at] of Object.entries(seen)) if (now - at >= FRESH_COMPANY) delete seen[k];
}

/** 막 상장한 회사는 공모로 자금을 모은 직후라 증자·자사주 기사를 쓰지 않는다 (보호예수가 풀릴 때까지) */
function young(state: MarketState, ticker: string, list: CompanyTemplate[]): CompanyTemplate[] {
  const rec = state.ipo?.[ticker];
  return rec && !rec.unlocked ? list.filter((t) => !/유상증자|자사주|신용등급|분할/.test(t.h)) : list;
}

/** 소문으로 돌 수 있는 일: 회사 안에서 정해지고 밖에서 바로 확인할 수 없는 것만. 화재·소송·당국 조치는 소문이 되지 않는다 */
const RUMORABLE = /설$|검토|추진|협상|인수|자사주|유상증자|사임|이탈|이직|이견|구조조정|감축|계약|수주|주문|납품|임대|독점 공급|배당|공개 행사|유출|의혹|폭로|이상 신호|수치 이상|출입 통제|해지|무산/;
/** 회사가 아니라 당국이나 다른 단체가 낸 소식. 제목 첫머리의 기관이 출처가 된다 */
const AGENCY = /^(NSEC|연합의회 군사위|연합의회|연합 [가-힣 ]*?(?:청|원|위원회|연금)|행성봉쇄기구|블레이드 러너 부서|감독신탁)(?=[,은는이가 ])/;
/** 회사가 스스로 공시할 일이 아닌 소식 (습격·시위·폭로·소송 제기 따위). 공식 공시로 내지 않는다 */
const NOT_OWN = /습격|기습|점거|위협|침입|격추|시위|청원|집회|폭로|증언|논란|의혹|도난|탈주|탈출|목격담|경보|급등|병해|확산|문건|공매도 보고서|분할 상장 요구|이견|충돌|불참|강행|설$|보도$|우려$|요구$|소송$|논의$|예산 동결|"$|사고 보도/;
/** 본문에 회사 쪽 말이나 발표가 실린 기사. 누가 나서서 말한 일은 소문이 아니다 */
const ON_RECORD = /"\s*(?:이?라)?고 |(?:밝혔|말했|발표했|설명했|해명했|공시했)다/;

/** 기사 내용에 맞는 확인 정도와 출처 */
export function labelFor(headline: string, home: string, rolled: NewsItem['certainty'], rng: Rng, body = ''): { certainty: NewsItem['certainty']; source: string } {
  const agency = headline.match(AGENCY)?.[1];
  if (agency) return { certainty: '공식', source: agency };
  let certainty = rolled;
  if (certainty === '루머' && (!RUMORABLE.test(headline) || /발표$/.test(headline) || ON_RECORD.test(body))) certainty = '보도';
  if (certainty === '공식' && NOT_OWN.test(headline)) certainty = '보도';
  return { certainty, source: mediaFor(home, certainty, rng) };
}

/** 같은 종류의 일반 기사가 여러 회사에서 잇따라 나오지 않게 하는 간격 */
const SAME_KIND = 6 * DAY;
/** 그럴 만한 상황일 때 공용 기사를 고르는 비중 */
const SHARED_RATE = 0.25;

function companyNews(ctx: NewsContext, rng: Rng, time: number) {
  const { state } = ctx;
  let i = rng.int(0, N - 1);
  // 이야기가 이미 둘 이상 진행 중인 회사에는 새 일을 벌이지 않는다
  for (let k = 0; k < 4 && openStories(state, COMPANIES[i].ticker) >= 2; k++) i = rng.int(0, N - 1);
  const c = COMPANIES[i];
  const own = time >= OWN_FROM;
  const rest = !!restDayAt(time);
  const pool = poolOf(c.ticker, rest, own);
  const seen = (state.recentHeads ??= {});
  const busy = eventsBetween(time - 15 * DAY, time + 40 * DAY).some((e) => e.kind === 'hearing' && e.tickers[0] === c.ticker);
  const place = companyVars(c.ticker);
  const stands = (t: CompanyTemplate) => placeStands(state, `${t.h} ${t.b}`.replaceAll('{site}', place.site).replaceAll('{city}', place.city), time);
  // 사라진 곳 기사를 빼고 한쪽 방향만 남은 회사에는 새 일을 벌이지 않는다 (기대 충격이 한쪽으로 쌓이지 않게)
  if ([pool.pos, pool.neg].some((ts) => ts.length && !ts.some(stands))) return;
  const usable = (ts: CompanyTemplate[]) =>
    young(state, c.ticker, ts).filter(
      (t) => stands(t) && !(time >= FILING_FROM && (t.h === PENSION || (t.h.startsWith('고담 이벤트') && !gothamStake(c.ticker)))) && !(time - (seen[`*|${t.h}`] ?? -Infinity) < SAME_KIND) && !(busy && t.h.includes('청문회')) && !state.stories?.some((s) => s.ticker === c.ticker && s.key === scriptFor('company', t.h)?.key),
    );
  const sign = rng.chance(pool.pPos) ? 1 : -1;
  let list = usable(sign > 0 ? pool.pos : pool.neg);
  let dark = false;
  if (own && !rest) {
    // 공용 기사는 그럴 만한 일이 있었던 회사에만, 30일 안에 쓰지 않은 것으로
    const shared = usable(sharedFor(state, i, sign, time)).filter((t) => time - (seen[`${c.ticker}|${t.h}`] ?? -Infinity) >= FRESH_COMPANY);
    if (shared.length && rng.chance(SHARED_RATE)) list = shared;
  }
  if (time >= DARK_FROM && !(list.length && GENERIC_COMPANY.includes(list[0]))) {
    const fresh = usable((COMPANY_DARK[c.ticker] ?? []).filter((t) => t.sign === sign && (!rest || restful(t)))).filter((t) => time - (seen[`${c.ticker}|${t.h}`] ?? -Infinity) >= FRESH_COMPANY);
    if (fresh.length && rng.chance(DARK_RATE.company)) {
      list = fresh;
      dark = true;
    }
  }
  if (!list.length) return;
  const tpl = pickFresh(state, rng, list, (t) => `${c.ticker}|${t.h}`, time, FRESH_COMPANY);
  const generic = GENERIC_COMPANY.includes(tpl);
  if (generic) seen[`*|${tpl.h}`] = time;
  const kind = kindIn(tpl);
  const rolled = rng.weighted<NewsItem['certainty']>(['공식', '보도', '루머'], [0.3, 0.45, 0.25]);
  // 종목 고유 변동성에 맞춰 크기를 조절한다 (대형주는 작게, 소형주는 크게)
  const scale = 0.5 * Math.min(1.6, Math.max(0.5, c.idio / 0.28));
  // 가끔 대형 재료: 같은 종류의 기사라도 내용이 크면 주가가 훨씬 크게 움직인다
  const big = rng.chance(0.06) ? rng.range(2, 3.5) : 1;
  // 어두운 기사나 공용 기사를 섞어도 좋은 기사와 나쁜 기사의 기대 충격이 그대로 맞게 크기를 회사 기사 평균에 맞춘다
  const fit = dark ? pool.mean[tpl.sign] / ((tpl.mag[0] + tpl.mag[1]) / 2) : own && generic ? pool.mean[tpl.sign] / SHARED_MEAN[tpl.sign] : 1;
  const A = (tpl.sign * rng.range(tpl.mag[0], tpl.mag[1]) * scale * big * fit) / 100;
  const vars = storyVars(state, c.ticker, rng);
  // 회사 기사는 수량 단위를 문장에 직접 적으므로 숫자를 좁은 범위에서 뽑는다
  if (kind) vars.n = String(rng.int(5, 40));
  // 고담 이벤트가 밝히는 지분은 기관 공시에 나오는 규모와 맞춘다
  if (time >= FILING_FROM && tpl.h.startsWith('고담 이벤트')) vars.p = gothamStake(c.ticker)!;
  const slots = { ...companyVars(c.ticker), ...vars };
  const headline = fillLine(wordFor(c.ticker, tpl.h), slots, rng)!;
  const body = fillLine(wordFor(c.ticker, tpl.b), slots, rng)!;
  const { certainty, source } = labelFor(headline, c.home, kind && NOT_FILED.has(kind) && rolled === '공식' ? '보도' : rolled, rng, body);
  const item = emit(ctx, {
    time,
    category: 'company',
    source,
    headline: certainty === '루머' ? `[루머] ${headline}` : headline,
    body,
    certainty,
    importance: Math.abs(A) > 0.1 ? 3 : Math.abs(A) > 0.05 ? 2 : 1,
    direct: { [c.ticker]: A },
    industry: tpl.industry,
    read: { ticker: c.ticker, kind },
    // 테마 태그는 큰 기사만, 약하게 (자주 나오는 개별 기사가 시장 전체를 한쪽으로 끌지 않게)
    tags: Math.abs(A) >= 0.025 ? tpl.tags?.map((tag) => ({ tag, I: Math.abs(A) * 0.1 })) : undefined,
  });
  openStory(state, item, { scope: 'company', head: tpl.h, ticker: c.ticker, size: 0.6 * Math.min(0.08, Math.abs(A)), vars, rumor: certainty === '루머' ? A : undefined, kind });
}

function sectorNews(ctx: NewsContext, rng: Rng, time: number) {
  const list = time >= DARK_FROM && rng.chance(DARK_RATE.sector) ? SECTOR_DARK : SECTOR_NEWS;
  const tpl = pickFresh(ctx.state, rng, list, (t) => t.h, time, FRESH_OTHER);
  const members = COMPANIES.filter((c) => c.sector === tpl.sector || c.sector2 === tpl.sector);
  const direct: Record<string, number> = {};
  for (const c of members) direct[c.ticker] = (0.7 * tpl.sign * rng.range(tpl.mag[0], tpl.mag[1])) / 100;
  const source = tpl.sector === 'DEF' || tpl.sector === 'SPC' ? '연합 관보' : rng.pick(['연합 관보', '브리지스 카이랄 속보']);
  const vars = storyVars(ctx.state, undefined, rng);
  if (list === SECTOR_DARK) vars.n = String(rng.int(5, 40));
  const item = emit(ctx, {
    time,
    category: 'sector',
    source,
    headline: fillLine(tpl.h, vars, rng)!,
    body: fillLine(tpl.b, vars, rng)!,
    certainty: '공식',
    direct,
    industry: true,
    tags: tpl.tags?.map((tag) => ({ tag, I: 0.006 })),
  });
  openStory(ctx.state, item, { scope: 'sector', head: tpl.h, sector: tpl.sector, size: (0.35 * (tpl.mag[0] + tpl.mag[1])) / 200, vars });
}

const STREAM_SOCIETY = strKey('society');
/** 평일 하루에 새로 시작하는 사회 기사 수 (후속기사 제외) */
const SOCIETY_PER_DAY = 1.6;
const FRESH_SOCIETY = 21 * DAY;
/** 기관이 스스로 낸 발표 */
const OFFICIAL = /^(연합 |도시 식량청)/;

/** 도시와 사람을 다루는 기사. 어느 회사의 일도 아니라 시세를 움직이지 않는다 */
function societyNews(ctx: NewsContext, rng: Rng, time: number) {
  const tpl = pickFresh(ctx.state, rng, SOCIETY_NEWS.filter((t) => placeStands(ctx.state, `${t.source} ${t.h} ${t.b}`, time)), (t) => t.h, time, FRESH_SOCIETY);
  const vars = { ...storyVars(ctx.state, undefined, rng), n: String(rng.int(5, 40)), src: tpl.source };
  const item = emit(ctx, {
    time,
    category: 'society',
    source: tpl.source,
    headline: fillLine(tpl.h, vars, rng)!,
    body: fillLine(tpl.b, vars, rng)!,
    certainty: OFFICIAL.test(tpl.source) ? '공식' : '보도',
    importance: rng.chance(0.3) ? 2 : 1,
  });
  openStory(ctx.state, item, { scope: 'society', head: tpl.h, size: 0, vars, kind: tpl.kind });
  // 이어질 이야기가 없어도 댓글은 그 사안으로 단다
  item.story ??= { id: item.id, n: 0, kind: tpl.kind };
}

function macroNews(ctx: NewsContext, rng: Rng, time: number) {
  const tpl = pickFresh(ctx.state, rng, MACRO_NEWS, (t) => t.h, time, FRESH_OTHER);
  const direct: Record<string, number> = {};
  const { own, read } = readMacro(ctx.state, tpl.h, tpl.market, /고용|구매관리자|성장률/.test(tpl.h), ctx.bar);
  for (const c of COMPANIES) direct[c.ticker] = own * (0.5 * tpl.market / 100) * c.beta * rng.range(0.7, 1.3);
  const item = emit(ctx, {
    time,
    category: 'macro',
    source: '연합 관보',
    headline: tpl.h,
    body: (time >= DARK_FROM && DARK_MACRO[tpl.h]) || tpl.b,
    certainty: '공식',
    importance: Math.abs(tpl.market) >= 0.7 ? 2 : 1,
    direct,
    tags: tpl.tags?.map((tag) => ({ tag, I: 0.005 })),
  });
  watchMacro(ctx.state, item, read);
}

const COMMODITY_RANDOM: { h: string; b: string; vib?: [number, number]; uno?: [number, number]; src: string }[] = [
  { h: '와칸다 국경 부족 갈등 재점화', b: '수출 항만 경비가 강화됐다. 선적이 며칠 늦어질 수 있다.', vib: [2, 4], src: '비브라늄 수출청 성명' },
  { h: 'NUCA 전략 비축분 방출 검토', b: '연합 에너지청이 비브라늄 비축분 일부 방출을 검토 중이다.', vib: [-4, -2], src: '연합 관보' },
  { h: '아크 원자로 설치 늘며 하우징용 비브라늄 수요 증가', b: '스타크 공급망 관계자의 말이다.', vib: [1, 3], src: '데일리 뷰글' },
  { h: '슈리, 비브라늄 재활용 기술 공개', b: '와칸다 기술 책임자가 회수율 30% 향상을 발표했다.', vib: [-4, -2], src: '비브라늄 수출청 성명' },
  { h: '조선 수주 증가로 장갑 소재 주문 늘어', b: '쿠앗·애너하임 협력사 발주가 이어진다.', vib: [1, 2.5], src: '브리지스 카이랄 속보' },
  { h: '하이퍼드라이브 신규 수요 급증', b: '외곽 항로 증편으로 코일 주문이 늘었다.', uno: [2, 4], src: '외곽 성계 방송' },
  { h: '신경망 칩 양산 확대… 언옵테늄 소요 증가', b: '사이버다인·델파이의 양산 계획이 공개됐다.', uno: [1, 3], src: '브리지스 카이랄 속보' },
  { h: '합성 초전도체 연구 진전 보도', b: '클로비스 브레이 화성 연구소 발. 상용화는 아직 멀다.', uno: [-4, -2], src: '데일리 뷰글' },
  { h: '판도라 광구 소규모 붕락 사고', b: 'RDA는 생산 차질이 크지 않다고 밝혔다.', uno: [3, 6], src: '외곽 성계 방송' },
  { h: '궤도 엘리베이터 케이블 증설 계획', b: '오르카가 초전도 구간을 늘린다.', uno: [1, 2], src: '브리지스 카이랄 속보' },
  { h: 'RDA 판도라 신규 광구 시험 가동', b: '하루 채굴량이 예상보다 많다는 현장 보고가 나왔다.', uno: [-4, -2], src: '외곽 성계 방송' },
  { h: '하이퍼 항로 화물선 증편 승인', b: '언옵테늄 수송 간격이 짧아진다.', uno: [-3, -1.5], src: '연합 관보' },
  { h: '연합 에너지청, 언옵테늄 전략 비축분 일부 방출', b: '현물 시장 수급을 완화하려는 조치다.', uno: [-4, -2], src: '연합 관보' },
  { h: '사이버다인, 칩 설계 바꿔 언옵테늄 사용량 15% 절감', b: '차세대 신경망 칩부터 적용된다.', uno: [-2.5, -1], src: '브리지스 카이랄 속보' },
  { h: '와칸다, 비브라늄 수출 쿼터 소폭 확대 시사', b: '수출청 관계자의 비공식 발언이다.', vib: [-3, -1.5], src: '비브라늄 수출청 성명' },
];

function commodityNews(ctx: NewsContext, rng: Rng, time: number) {
  const tpl = pickFresh(ctx.state, rng, COMMODITY_RANDOM, (t) => t.h, time, FRESH_OTHER);
  const item = emit(ctx, {
    time,
    category: 'commodity',
    source: tpl.src,
    headline: tpl.h,
    body: tpl.b,
    certainty: '보도',
    vib: tpl.vib ? (0.75 * rng.range(tpl.vib[0], tpl.vib[1])) / 100 : undefined,
    uno: tpl.uno ? (0.75 * rng.range(tpl.uno[0], tpl.uno[1])) / 100 : undefined,
  });
  const range = (tpl.vib ?? tpl.uno)!;
  openStory(ctx.state, item, { scope: tpl.vib ? 'vib' : 'uno', head: tpl.h, size: (0.45 * Math.abs(range[0] + range[1])) / 200, vars: storyVars(ctx.state, undefined, rng) });
}

// ── 일정 사건 ──
function nthWeekdayYmd(y: number, m: number, weekday: number, n: number): YMD {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return { y, m, d: 1 + ((weekday - first + 7) % 7) + (n - 1) * 7 };
}

/** 다음 와칸다 수출청 회의: 3·6·9·12월 둘째 주 목요일 10:00 (뉴욕) */
export function nextWakandaMeeting(after: number): number {
  const et = etWall(after);
  for (let k = 0; k < 8; k++) {
    let m = et.m + k;
    let y = et.y;
    while (m > 12) {
      m -= 12;
      y++;
    }
    if (m % 3 !== 0) continue;
    const t = etToUtc(nthWeekdayYmd(y, m, 4, 2), 10 * 60);
    if (t > after) return t;
  }
  return after + 90 * DAY;
}

/** 다음 RDA 생산 가이던스: 1·4·7·10월 셋째 수요일 16:30 (뉴욕, 장 마감 직후) */
export function nextRdaGuidance(after: number): number {
  const et = etWall(after);
  for (let k = 0; k < 8; k++) {
    let m = et.m + k;
    let y = et.y;
    while (m > 12) {
      m -= 12;
      y++;
    }
    if (m % 3 !== 1) continue;
    const t = etToUtc(nthWeekdayYmd(y, m, 3, 3), 16 * 60 + 30);
    if (t > after) return t;
  }
  return after + 90 * DAY;
}

function etKey(t: number): string {
  const w = etWall(t);
  return ymdKey({ y: w.y, m: w.m, d: w.d });
}

const VIB_EPS = 0.35;
const UNO_EPS = 0.25;

function wakanda(ctx: NewsContext, rng: Rng, t0: number, t1: number) {
  const sch = ctx.state.schedule;
  const vib = ctx.state.vib.display;
  const rumorStart = sch.wakandaAt - 14 * DAY;
  // 컨센서스 형성 (회의 2주 전)
  if (sch.wakandaConsensus === null && t1 > rumorStart && t0 <= sch.wakandaAt) {
    const consensus = vib > 11000 ? 0.04 : vib < 8000 ? -0.04 : 0;
    sch.wakandaConsensus = consensus;
    sch.wakandaRumors = 0;
    sch.wakandaPrePriced = 0;
    const word = consensus > 0 ? '증산' : consensus < 0 ? '감산' : '동결';
    emit(ctx, {
      time: Math.max(t0, rumorStart),
      category: 'commodity',
      source: '소문 게시판',
      headline: `[루머] 와칸다 수출청 관계자 "다음 회의는 ${word} 쪽"`,
      body: `회의는 2주 뒤. 시장 컨센서스는 쿼터 ${word}${consensus ? ` ${Math.abs(consensus * 100)}%` : ''}로 모이고 있다.`,
      certainty: '루머',
      vib: (-consensus / VIB_EPS) * 0.25,
      kernel: { J: 0.4, tau: 2 * DAY, R: 0, tauR: DAY },
    });
    sch.wakandaPrePriced += (-consensus / VIB_EPS) * 0.25;
  }
  // 회의 전 추가 루머 (최대 3개)
  if (sch.wakandaConsensus !== null && t0 < sch.wakandaAt - DAY && sch.wakandaRumors < 3 && rng.chance(0.012)) {
    sch.wakandaRumors++;
    const c = sch.wakandaConsensus;
    const pre = (-c / VIB_EPS) * 0.12;
    sch.wakandaPrePriced += pre;
    const tale = rng.pick([
      ['슈리 여왕, 수출청 회의 앞두고 "균형"을 언급', '왕궁 행사에서 비브라늄 수출을 묻는 말에 "와칸다와 세계 사이의 균형을 보고 있다"고 답했다.'],
      ['와칸다 국부펀드, VIB 선물 포지션 조정설', '국부펀드가 회의 전에 선물 보유량을 줄였다는 이야기다. 펀드 측은 확인해 주지 않았다.'],
      ['수출청 회의 앞두고 VB 선물 거래량 급증', '회의 결과를 기다리는 주문이 몰리면서 하루 거래량이 평소 수준을 크게 넘었다.'],
      ['와칸다 왕실 내부 의견 엇갈린다는 보도', '쿼터를 두고 왕실 자문단과 수출청의 생각이 다르다는 내용이다. 수출청은 논평하지 않았다.'],
    ]);
    emit(ctx, {
      time: t0 + rng.int(0, 299) * 1000,
      category: 'commodity',
      source: rng.pick(['소문 게시판', '외곽 성계 방송']),
      headline: tale[0],
      body: tale[1],
      certainty: '루머',
      vib: pre + rng.range(-0.01, 0.01),
      kernel: { J: 0.4, tau: 2 * DAY, R: 0, tauR: DAY },
    });
  }
  // 왕위 다툼 중(발화~정점)에는 회의가 열리지 않는다
  const heir = ctx.state.sideArcs?.wakanda.stage;
  if (sch.wakandaAt >= t0 && sch.wakandaAt < t1 && (heir === '발화' || heir === '확산' || heir === '정점')) {
    ctx.state.vib.x -= sch.wakandaPrePriced;
    emit(ctx, {
      time: sch.wakandaAt,
      category: 'commodity',
      source: '비브라늄 수출청 성명',
      headline: '와칸다 수출청 정례 회의 연기… 왕위 문제 정리 뒤로',
      body: '쿼터 결정은 왕위 계승이 끝난 뒤 다시 잡는다.',
      certainty: '공식',
      eventId: `wakanda-${etKey(sch.wakandaAt)}`,
      eventPhase: 'result',
    });
    sch.wakandaAt = nextWakandaMeeting(sch.wakandaAt + HOUR);
    sch.wakandaConsensus = null;
    sch.wakandaPrePriced = 0;
    return;
  }
  // 결정
  if (sch.wakandaAt >= t0 && sch.wakandaAt < t1) {
    const c = sch.wakandaConsensus ?? 0;
    const opts = c > 0 ? [0.08, 0.04, 0] : c < 0 ? [-0.08, -0.04, 0] : [0.04, 0, -0.04];
    const w = c === 0 ? [0.15, 0.7, 0.15] : [0.1, 0.6, 0.3];
    const actual = rng.weighted(opts, w);
    const st = ctx.state.vib;
    st.lnS += actual;
    const undo = sch.wakandaPrePriced;
    st.x -= undo;
    const surprise = actual - c;
    const word = actual > 0 ? `${actual * 100}% 증산` : actual < 0 ? `${-actual * 100}% 감산` : '쿼터 동결';
    emit(ctx, {
      time: sch.wakandaAt,
      category: 'commodity',
      source: '비브라늄 수출청 성명',
      headline: `와칸다 수출청, 다음 분기 비브라늄 ${word} 결정`,
      body: `컨센서스는 ${c > 0 ? `${c * 100}% 증산` : c < 0 ? `${-c * 100}% 감산` : '동결'}이었다. ${Math.abs(surprise) > 0.001 ? '예상 밖 결정에 VIB 가격이 크게 움직였다.' : '예상과 같은 결과라 반응은 제한적이다.'}`,
      certainty: '공식',
      importance: Math.abs(surprise) > 0.001 ? 3 : 2,
      tags: surprise < -0.001 ? [{ tag: '군사충돌', I: 0.004 }] : undefined,
      eventId: `wakanda-${etKey(sch.wakandaAt)}`,
      eventPhase: 'result',
    });
    sch.wakandaAt = nextWakandaMeeting(sch.wakandaAt + HOUR);
    sch.wakandaConsensus = null;
    sch.wakandaPrePriced = 0;
  }
}

function rdaGuidance(ctx: NewsContext, rng: Rng, t0: number, t1: number) {
  const sch = ctx.state.schedule;
  if (!(sch.rdaGuidanceAt >= t0 && sch.rdaGuidanceAt < t1)) return;
  const stage = ctx.state.pandora.stage;
  const stress = stage === '발화' ? -0.03 : stage === '확산' || stage === '정점' ? -0.06 : 0;
  // 평소 생산 증가분(수요 증가와 균형)만 공급 수준에 영구 반영한다.
  // 판도라 긴장으로 줄어든 몫은 일시 충격(x)으로 넣어 아크가 끝나면 풀리게 한다.
  // 수요를 따라가도록, 공급이 뒤처진 만큼 일부를 메운다
  const uno = ctx.state.uno;
  const base = 0.0075 + 0.2 * (uno.lnD - uno.lnS) + 0.01 * rng.normal();
  const d = base + stress;
  uno.lnS += base;
  uno.x += -stress / UNO_EPS;
  const pct = Math.round((Math.exp(d) - 1) * 1000) / 10;
  emit(ctx, {
    time: sch.rdaGuidanceAt,
    category: 'commodity',
    source: 'NACSQ 공시',
    headline: `RDA 다음 분기 UNO 생산 가이던스 ${pct >= 0 ? '+' : ''}${pct}%`,
    body: `파커 셀프리지는 "${d > 0.01 ? '판도라 생산은 순조롭다' : d < -0.01 ? '현장 상황을 보수적으로 반영했다' : '계획대로 간다'}"고 말했다.`,
    certainty: '공식',
    importance: 2,
    direct: { RDA: d * 0.8 },
    eventId: `rdaguide-${etKey(sch.rdaGuidanceAt)}`,
    eventPhase: 'result',
  });
  sch.rdaGuidanceAt = nextRdaGuidance(sch.rdaGuidanceAt + HOUR);
}

function cargo(ctx: NewsContext, rng: Rng, t0: number, t1: number) {
  const sch = ctx.state.schedule;
  if (!(sch.nextCargo >= t0 && sch.nextCargo < t1)) return;
  const t = sch.nextCargo;
  // 같은 화물선의 지연·도착·사고 기사는 한 이야기로 묶는다
  const story = `cargo:${sch.cargoSeq}`;
  let item: NewsItem;
  const roll = rng.next();
  const no = `${sch.cargoSeq}호`;
  if (roll < 0.05) {
    item = emit(ctx, {
      time: t,
      category: 'commodity',
      source: '외곽 성계 방송',
      headline: `RDA 화물선 ${no} 하이퍼 항로에서 사고… 화물 유실`,
      body: '도착 예정이던 언옵테늄 물량이 사라졌다. 다음 화물선은 40일 뒤다.',
      certainty: '보도',
      importance: 3,
      uno: rng.range(0.15, 0.28),
      direct: { RDA: -rng.range(0.03, 0.06), ORCA: -0.02 },
      tags: [{ tag: '항로차단', I: 0.006 }],
    });
    sch.cargoSeq++;
    sch.nextCargo = t + rng.range(36, 44) * DAY;
  } else if (roll < 0.2) {
    const delay = rng.range(3, 7) * DAY;
    item = emit(ctx, {
      time: t,
      category: 'commodity',
      source: '브리지스 카이랄 속보',
      headline: `RDA 화물선 ${no} 도착 ${Math.round(delay / DAY)}일 지연`,
      body: '항로 기상과 보안 점검 때문이라고 한다. 도착 예정일은 아직 다시 잡히지 않았다.',
      certainty: '보도',
      uno: rng.range(0.03, 0.08),
    });
    sch.nextCargo = t + delay;
  } else {
    item = emit(ctx, {
      time: t,
      category: 'commodity',
      source: '브리지스 카이랄 속보',
      headline: `RDA 화물선 ${no} 오르카 하역 터미널 도착`,
      body: `언옵테늄 화물이 예정대로 들어왔다. 다음 화물선 ${sch.cargoSeq + 1}호는 이미 출항했다.`,
      certainty: '공식',
      uno: -rng.range(0.02, 0.05),
      direct: { ORCA: 0.008 },
    });
    sch.cargoSeq++;
    sch.nextCargo = t + rng.range(36, 44) * DAY;
  }
  item.story = { id: story, n: roll < 0.05 ? 1 : 0 };
}

/** 하루에 새로 시작하는 기업 기사 수. 여기에 후속기사(stories/)가 두세 건씩 붙는다 */
const NEW_COMPANY = 4.5;

/** 한 바의 일상 뉴스 */
export function generateBarNews(ctx: NewsContext): void {
  const { state, bar, t0, session } = ctx;
  const t1 = t0 + BAR_MS;
  const rng = Rng.of(state.seed, STREAM.news, bar);
  const w = timeWeight(t0, session);
  const rest = restDayAt(t0);
  const weekend = (() => {
    const d = etWall(t0).dow;
    return d === 0 || d === 6;
  })();
  const at = () => t0 + rng.int(0, 299) * 1000;
  if (bar % BARS_PER_DAY === 0) pruneRecentHeads(state, t0);

  const nCompany = rng.poisson(((NEW_COMPANY * Math.sqrt(N / BASE_N)) / BARS_PER_DAY) * w);
  for (let k = 0; k < nCompany; k++) companyNews(ctx, rng, at());
  // 업종 기사는 관보, 거시 기사는 정부 통계라 쉬는 날에는 나오지 않는다
  if (!rest && rng.chance((1.5 / BARS_PER_DAY) * w)) sectorNews(ctx, rng, at());
  if (!weekend && !rest && rng.chance((0.7 / BARS_PER_DAY) * w)) macroNews(ctx, rng, at());
  if (rng.chance((1.0 / BARS_PER_DAY) * w)) commodityNews(ctx, rng, at());

  if (t0 >= DARK_FROM) {
    const own = Rng.of(state.seed, STREAM_SOCIETY, bar);
    if (own.chance((SOCIETY_PER_DAY / BARS_PER_DAY) * w)) societyNews(ctx, own, t0 + own.int(0, 299) * 1000);
  }

  wakanda(ctx, rng, t0, t1);
  rdaGuidance(ctx, rng, t0, t1);
  cargo(ctx, rng, t0, t1);
  processStories(ctx);
  processScheduled(ctx, t0, t1);
  if (state.futures) processFuturesNews(ctx, t0);
  stepPresident(ctx);
  stepRestNews(ctx, rest);
  ctx.items.sort((a, b) => a.time - b.time);
}

export const COMMODITY_EPS = { VIB: VIB_EPS, UNO: UNO_EPS };
export { MIN };
