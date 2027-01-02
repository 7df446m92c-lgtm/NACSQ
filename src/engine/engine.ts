// 엔진 본체. 실시간 1초 틱과 앱 꺼짐 따라잡기를 같은 바 시뮬레이션으로 처리한다.
//  - 켜 있을 때: 지금이 속한 5분 바를 미리 계산해 두고 초마다 한 틱씩 보여 준다.
//  - 다시 켰을 때: 마지막 저장 바부터 지금까지 따라잡는다. 최근 7일은 초 단위 틱까지(지정가 체결 판정 동일),
//    그보다 오래된 구간은 종가만 계산하는 가벼운 모드.

import { consensusFor, nextReportQuarter } from './earningsReport';
import { ALL_COMPANIES, ALL_INDEX, COMPANIES, TICKER_INDEX, setListedCount } from './data/companies';
import { RECALL_WORDS_FROM } from './data/recallWords';
import { DARK_FROM } from './dark';
import { OWN_FROM } from './own';
import { INDEX_NAME } from './data/world';
import {
  BAR_MS,
  DAY,
  HOUR,
  MIN,
  SESSION_LABEL,
  TICKS_PER_BAR,
  addDays,
  barOf,
  boardStartOf,
  barStart,
  etToUtc,
  etWall,
  isTradingDay,
  isCommodityOpen,
  nextOpen,
  parseYmd,
  REG_OPEN_MIN,
  regularCloseMin,
  sessionAt,
  ymdKey,
  type Session,
} from './calendar';
import {
  cancelOrder,
  equity,
  expireDayOrders,
  exposureSummary,
  newAccount,
  placeOrder,
  processBarSummary,
  processTick,
  trimOrders,
  available,
  type Account,
  type Fill,
  type MarketContext,
  type Order,
  type PlaceRequest,
} from './account';
import { bidAsk, bookAt, type Book } from './book';
import { generateHistory, type HistoryData } from './history';
import { STATE_VERSION, buildCtx, createInitialState, luldBand, REGIMES, type StaticCtx } from './model';
import type { KV } from './persist';
import { simulateBar, type BarResult } from './sim';
import type { Bar, DailyBar, EarnIssue, MarketState, NewsItem, Post } from './types';
import { nvxAt, buildBrief, pubDayOf, publishTime, type Brief } from './brief';
import { costBoard, type CostBoard } from './costBasis';
import { EtfDesk, type EtfBars, type EtfFeed, type EtfQuote, type EtfView } from './etf';
import { ETFS, ETF_INDEX, offerOf } from './data/etfs';
import { INVESTOR_STEP, investorNet, type InvestorBoard } from './investors';
import { pendingLabel } from './president';
import { buildMacro, type MacroView } from './macro';
import { isMajorNews, newsMagnitude } from './newsLevel';
import { FUT_DEFS, FUT_KEYS, frontContract, futuresHistory, initFutures, isYield, opexToday, type FutKey } from './futures';

import { ETF_LAUNCH, usualValue } from './etfPlan';
import { ipoStale, ipoViews, syncListings, type IpoView } from './ipo';
import { ipoTimes } from './listings/schedule';
import { RECORD_FROM, joinCloses, type PastCloses } from './records';
import { REST_FROM } from './restDay';
import { LISTINGS, listedAt, listingOf } from './listings';
import { buildOptionBoard, type OptionBoard } from './optionBoard';
import { FILING_FROM } from './filingNews';
import { LEDGER_FROM, earnIssues } from './ledger';
import { earnSigma } from './earningsCall';
import { pendingEgms } from './egm';
import type { CalEvent } from './events';
import { cloneWar } from './sideArcs';
import { closeFinder, filingBoard, holdersOf, institutionView, type CloseAt, type FilingBoard, type HoldersView, type InstView } from './filings';

export interface Meta {
  version: number;
  /** 공용 세계 버전 (공용 세계일 때만). 개인 시드로 만든 세계는 없음 */
  world?: number;
  seed: number;
  genesis: number;
  startTime: number;
  lastHistDay: string;
  /** 쉬는 날 뉴스 규칙으로 계산한 세계 (restDay.ts) */
  rest?: boolean;
  /** 신고가 규칙으로 계산한 세계 (records.ts) */
  records?: boolean;
  /** 13F 기사 규칙으로 계산한 세계 (filingNews.ts) */
  filings?: boolean;
  /** 본문이 긴 읽을거리 기사로 계산한 세계 (data/restNews.ts) */
  features?: boolean;
  /** 회사별 이슈 장부(ledger.ts)를 모으며 계산했는지 */
  ledger?: boolean;
  /** 회사별 리콜 문장(data/recallWords.ts)으로 쓴 기사인지 */
  words?: boolean;
  /** 회사별 고유 기사(own/)로 계산했는지 */
  own?: boolean;
  /** 어두운 세계 기사(dark/)로 계산했는지 */
  dark?: boolean;
}

export interface Bars5 {
  stocks: Bar[][];
  index: Bar[];
  vib: [number, number][];
  uno: [number, number][];
  /** 선물 5분 종가 [시각, FUT_KEYS 순서 값] */
  fut?: [number, number[]][];
}

export interface Daily {
  stocks: DailyBar[][];
  index: DailyBar[];
  vib: [string, number][];
  uno: [string, number][];
  /** 선물 정산가 [거래일, FUT_KEYS 순서 값] */
  fut?: [string, number[]][];
}

/** 메인 화면 선물·금리 시세 */
export interface FutQuote {
  key: FutKey;
  name: string;
  /** 짧은 기호 (NQ, 2Y, 10Y, CL…) */
  sym: string;
  desc: string;
  /** 가격, 국채는 금리(%) */
  price: number;
  prev: number;
  chgPct: number;
  /** 국채 금리: 전일 대비 변화 (bp) */
  bp?: number;
  digits: number;
  open: boolean;
}

export interface FutBoard {
  list: FutQuote[];
  /** NQ 근월물 이름 (예: NQH27 · 3월물) */
  contract: string;
  /** 오늘이 옵션 만기일이면 */
  opex: { quad: boolean; record: boolean; gamma: 'long' | 'short'; why: string } | null;
}

export type FutRange = '1d' | '1w' | '3m' | '1y' | '5y';

/** 시장 탭 위쪽 카드와 지수·선물 화면에 나오는 것: 종합지수, 변동성 지수, 선물·국채·원자재 */
export type BoardKey = FutKey | 'INDEX' | 'NVX';

export interface FutChart {
  key: BoardKey;
  range: FutRange;
  bars: ChartBar[];
  prevClose: number | null;
  /** 이 기간의 등락 기준: n거래일 전 정산가 (1일=1, 1주=5, 3달=63, 1년=250거래일 전) */
  base: number | null;
  /** 기준 정산가의 거래일 */
  baseDay: string | null;
  /** 1일: 거래일 전체 길이 (UTC 초). 아직 지나지 않은 시간을 비워 둘 때 쓴다 */
  window?: [number, number];
}

export interface Quote {
  ticker: string;
  price: number;
  prev: number;
  chg: number;
  chgPct: number;
  bid: number;
  ask: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  value: number;
  cap: number;
  halted: boolean;
  haltReason: string;
  /** 거래 열기 배수 (평소 = 1). 뉴스·실적 때 커진다 */
  heat: number;
  /** 적정가치 (실적이 쌓이며 움직인다. 투자 지표 계산용) */
  fair: number;
  /** 다음 실적 시장 예상 (매출 억 NUD, EPS NUD) */
  cons: { rev: number; eps: number };
}

export interface PositionView {
  ticker: string;
  qty: number;
  avgCost: number;
  price: number;
  value: number;
  pnl: number;
  pnlPct: number;
  weight: number;
}

export interface AccountView {
  cash: number;
  available: number;
  equity: number;
  stock: number;
  unrealized: number;
  realized: number;
  fees: number;
  taxes: number;
  returnPct: number;
  vsIndexPct: number;
  exposure: { vib: number; uno: number };
  positions: PositionView[];
  orders: Order[];
  fills: Fill[];
}

export interface Snapshot {
  now: number;
  /** 날짜가 잡힌 임시 주주총회 (달력 일정은 시드로 정해지지만 이것은 뉴스에서 생긴다) */
  egms: CalEvent[];
  session: Session;
  sessionLabel: string;
  tradingDay: string | null;
  sessionEnd: number;
  quotes: Quote[];
  /** ETF 시세 (data/etfs.ts 순서) */
  etfs: EtfQuote[];
  index: { name: string; level: number; prev: number; chg: number; chgPct: number; high: number; low: number };
  /** 변동성 지수. 거래일 동안 전일 값에서 오늘 등락을 넣은 값으로 옮겨 가고, 마감 값은 리포트와 같다 */
  nvx: { price: number; prev: number; chgPct: number };
  vib: { price: number; chgPct: number };
  uno: { price: number; chgPct: number };
  fut: FutBoard | null;
  pandora: { stage: string; since: number };
  regimeLabel: string;
  cb: { level: number; haltUntil: number; closed: boolean };
  account: AccountView;
  /** 신규 상장 진행 상황 (첫 거래 순서) */
  ipos: IpoView[];
  news: NewsItem[];
  posts: Post[];
  fills: Fill[];
}

export interface AwaySummary {
  from: number;
  to: number;
  indexFrom: number;
  indexTo: number;
  vib: [number, number];
  uno: [number, number];
  news: NewsItem[];
  holdings: { ticker: string; qty: number; from: number; to: number }[];
  fills: Fill[];
  lightDays: number;
}

/** 히트맵 기간. ytd = 올해 들어 (지난해 마지막 종가부터) */
export type MapPeriod = '1d' | '1w' | '1m' | '3m' | 'ytd' | '1y';

export interface PeriodBase {
  /** 견줄 종가의 거래일 */
  day: string;
  /** 지금 거래일까지 며칠치 거래인지 */
  days: number;
  /** 종목·원자재(CL·VIB·UNO)별 기준가 */
  base: Record<string, number>;
}

/** 거래일 수는 종목 차트의 기간과 같다 */
const PERIOD_DAYS = { '1d': 1, '1w': 5, '1m': 21, '3m': 63, '1y': 250 };

export type Timeframe = '5m' | '1h' | '1d' | '1w';

/** 토스식 종목 차트 기간. pre = 데이·프리마켓(본장 전), 1d = 정규장 하루 */
export type TossRange = 'pre' | '1d' | '1w' | '3m' | '1y' | '5y' | 'all';

export interface TossChart {
  range: TossRange;
  /** 장중 기간은 UTC 초, 일봉 이상은 날짜(UTC 자정) 초 */
  bars: ChartBar[];
  /** 5년: 같은 기간의 월봉. 좁은 화면의 캔들이 주봉 대신 쓴다 */
  months?: ChartBar[];
  /** 점선 기준가: 장중 기간(pre·1d)은 전일(직전 정규장) 종가 */
  prevClose: number | null;
  /** 등락 기준가: 기간 시작 전 거래일의 정규장 종가 (1일 = 1거래일 전, 1주 = 5거래일 전 …). 상장 기간이 더 짧으면 첫 시가 */
  base: number | null;
  /** 등락 기준가의 거래일. 첫 시가를 쓰면 null */
  baseDay: string | null;
  /** 장중 기간: 가로축을 세션 전체 길이로 고정 (UTC 초) */
  window: [number, number] | null;
  /** 세션 경계 (예: 데이마켓 → 프리마켓) */
  splits: { time: number; label: string }[];
  /** 이 차트가 보여 주는 거래일 */
  day: string | null;
}

export interface ChartBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChartMarker {
  time: number;
  title: string;
  text: string;
  grade: string;
}

const KST = 9 * HOUR;

/** 저장된 기사 불러오기: 달별 묶음 + 예전 방식(한 덩어리)도 합친다 */
async function loadNews(kv: KV): Promise<{ items: NewsItem[]; counts: Record<string, number>; legacy: boolean }> {
  const months = (await kv.get<string[]>('newsMonths')) ?? [];
  const parts = await Promise.all(months.map((m) => kv.get<NewsItem[]>(`news:${m}`)));
  const counts: Record<string, number> = {};
  const seen = new Set<string>();
  const items: NewsItem[] = [];
  months.forEach((m, k) => {
    const arr = parts[k] ?? [];
    counts[m] = arr.length;
    for (const n of arr) if (!seen.has(n.id)) (seen.add(n.id), items.push(n));
  });
  const old = (await kv.get<NewsItem[]>('news')) ?? [];
  for (const n of old) if (!seen.has(n.id)) (seen.add(n.id), items.push(n));
  items.sort((a, b) => b.time - a.time);
  return { items, counts, legacy: old.length > 0 };
}
const FULL_CATCHUP_BARS = (7 * DAY) / BAR_MS;
/** 커뮤니티 글은 지금 거래일 게시판 시작부터 채운다. 연휴가 길어도 최대 사흘치만 */
const COMMUNITY_MAX_BARS = (3 * DAY) / BAR_MS;
/** 거래일이 바뀌면 지난 게시판에서 남기는 베스트 글 수 */
const BEST_KEEP = 20;
const KEEP_5M = 7 * DAY;
/** 커뮤니티 글 보관 개수. 기사는 모두 보관한다 (하루 25건 안팎, 1년 약 2~3MB) */
export const POSTS_KEEP = 3000;

/** 기사 저장 묶음: 한국 시각 기준 달 (YYYY-MM). 저장할 때 바뀐 달만 다시 쓴다 */
export function newsMonth(t: number): string {
  const k = new Date(t + 9 * 3600_000);
  return `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 지난 리포트 목록 한 줄 */
export interface BriefEntry {
  day: string;
  session: string;
  publishedAt: number;
  close: number;
  chg: number;
  line: string;
}

/** 뉴스 탭 찾기 조건 */
export interface NewsQuery {
  /** all: 전체, major: 시장 영향이 큰 기사(isMajorNews), breaking: 속보(중요도 3) */
  level?: 'all' | 'major' | 'breaking';
  category?: NewsItem['category'] | null;
  ticker?: string | null;
  q?: string;
  /** 이 시각 이후 기사만 */
  since?: number | null;
  sort?: 'time' | 'impact';
  limit?: number;
}

export interface NewsPage {
  items: NewsItem[];
  /** 조건에 맞는 전체 기사 수 */
  total: number;
  more: boolean;
  /** 보관 중인 전체 기사 수와 가장 오래된 기사 시각 */
  stored: number;
  since: number | null;
}

/**
 * 공용 세계: 시드와 시작 시각을 모두 고정한다. 시장은 (시드, 시작 시각)으로 완전히 정해지므로
 * 어느 기기·브라우저에서 언제 열어도 같은 시각에는 같은 시장이 보인다. 플레이어 주문은 가격을 움직이지 않는다.
 * 시장 계산 방식(sim·news·arcs 등)을 바꿔 과거가 달라지면 version을 올린다. 그러면 모든 기기가 시작 시각부터 새로 계산한다.
 */
export const WORLD = {
  version: 15,
  seed: 20261215,
  /** 이 거래일(미국 동부 날짜) 정규장 마감에서 세계가 시작된다 (한국 시각 2026-12-15 06:00) */
  startDay: '2026-12-14',
} as const;

export function worldStart(): { time: number; day: string } {
  const day = parseYmd(WORLD.startDay);
  return { time: etToUtc(day, regularCloseMin(day)), day: WORLD.startDay };
}

/** now 이전 마지막 정규장 마감 */
export function lastRegularClose(now: number): { time: number; day: string } {
  const et = etWall(now);
  let day = { y: et.y, m: et.m, d: et.d };
  for (let k = 0; k < 20; k++) {
    if (isTradingDay(day)) {
      const close = etToUtc(day, regularCloseMin(day));
      if (close <= now) return { time: close, day: ymdKey(day) };
    }
    day = addDays(day, -1);
  }
  throw new Error('no trading day found');
}

export class Engine {
  /** 지금 NUX Space 게시판(거래일)의 시작 시각 */
  private boardStart = 0;
  readonly ctx: StaticCtx;
  readonly history: HistoryData;
  current: BarResult | null = null;
  private processedTick = -1;
  private pendingNews: NewsItem[] = [];
  private pendingPosts: Post[] = [];
  private outNews: NewsItem[] = [];
  private outPosts: Post[] = [];
  private outFills: Fill[] = [];
  away: AwaySummary | null = null;
  private dirty = false;
  /** 현재 바가 시작될 때의 상태 (저장용: 다시 열면 현재 바부터 같은 결과로 다시 계산) */
  private baseState: MarketState | null = null;
  /** 발행된 마켓 리포트 (거래일 → 리포트). 모두 남긴다 */
  briefs: Record<string, Brief> = {};
  briefsDirty = false;
  /** 달별로 마지막에 저장한 기사 수 */
  savedMonths: Record<string, number> = {};
  /** 예전 방식(최근 기사 한 덩어리)으로 저장돼 있던 기사를 옮기는 중 */
  private legacyNews = false;
  /** 지금 바가 시작될 때의 선물 값 (바 안에서 이어 그리기용) */
  private futStart: Record<FutKey, number> | null = null;
  private futHistCache: Record<FutKey, Float32Array> | null = null;

  private constructor(
    private kv: KV,
    readonly meta: Meta,
    public state: MarketState,
    public account: Account,
    public bars5: Bars5,
    public daily: Daily,
    public news: NewsItem[],
    public posts: Post[],
  ) {
    this.ctx = buildCtx();
    this.history = generateHistory(meta.seed, parseYmd(meta.lastHistDay));
    syncListings(state, this.ctx, -Infinity);
  }

  static async open(kv: KV, opts: { now: number; seed?: number; onProgress?: (p: number) => void }): Promise<Engine> {
    let meta = await kv.get<Meta>('meta');
    let e: Engine;
    let fresh = false;
    // 시드를 따로 주지 않으면 공용 세계. 시작 시각보다 이른 시계(테스트용 시간 이동)면 그때만 개인 세계로 만든다
    const shared = opts.seed === undefined && worldStart().time <= opts.now;
    const stale = !meta || meta.version !== STATE_VERSION || (shared && (meta.world !== WORLD.version || meta.seed !== WORLD.seed));
    if (stale) {
      if (meta) await kv.clear();
      const seed = shared ? WORLD.seed : (opts.seed ?? ((Math.random() * 2 ** 31) | 0));
      const close = shared ? worldStart() : lastRegularClose(opts.now);
      meta = { version: STATE_VERSION, world: shared ? WORLD.version : undefined, seed, genesis: opts.now, startTime: close.time, lastHistDay: close.day, rest: true, records: true, filings: true, features: true, ledger: true, words: true, own: true, dark: true };
      const ctx = buildCtx();
      const state = createInitialState(seed, close.time, ctx);
      e = new Engine(kv, meta, state, newAccount(opts.now), emptyBars5(), emptyDaily(), [], []);
      e.account.processedUntil = close.time;
      e.account.indexAtStart = state.index.level;
      fresh = true;
    } else {
      const [state, account, bars5, daily, news, posts] = await Promise.all([
        kv.get<MarketState>('state'),
        kv.get<Account>('account'),
        kv.get<Bars5>('bars5'),
        kv.get<Daily>('daily'),
        loadNews(kv),
        kv.get<Post[]>('posts'),
      ]);
      e = new Engine(kv, meta!, state!, account ?? newAccount(opts.now), bars5 ?? emptyBars5(), daily ?? emptyDaily(), news.items, posts ?? []);
      e.savedMonths = news.counts;
      e.legacyNews = news.legacy;
      e.repairDaily();
      e.briefs = (await kv.get<Record<string, Brief>>('briefs')) ?? {};
      // 예전 아침 발행 리포트(발행일 ≠ 요약 거래일)는 장 마감 리포트로 다시 만든다
      for (const [k, b] of Object.entries(e.briefs))
        if (b.day !== b.session || !b.next) {
          delete e.briefs[k];
          e.briefsDirty = true;
        }
    }
    // 상장 목록이 바뀌어 저장된 시장과 어긋나면 같은 세계를 처음부터 다시 계산한다. 첫 상장 단계 전까지는 결과가 같다
    let rebuilt = false;
    const firstIpo = Math.min(...LISTINGS.map((l) => ipoTimes(l).draft));
    // 쉬는 날 뉴스 규칙이 시작된 뒤를 예전 규칙으로 계산해 둔 기기도 다시 계산한다. 그 전까지는 결과가 같다
    const oldRest = !e.meta.rest && barStart(e.state.bar) > REST_FROM;
    // 신고가 규칙(records.ts)도 마찬가지
    const oldRecords = !e.meta.records && barStart(e.state.bar) > RECORD_FROM;
    // 13F 기사와 주가 반응(filingNews.ts)도 마찬가지
    const oldFilings = !e.meta.filings && barStart(e.state.bar) > FILING_FROM;
    // 한 줄짜리 읽을거리 기사를 받아 둔 기기도 마찬가지. DEEP_FROM 전까지는 기사 내용만 바뀌고 시세는 같다
    const oldFeatures = !e.meta.features && barStart(e.state.bar) > REST_FROM;
    // 뉴스를 모으지 않고 계산해 둔 기기도 다시 계산한다. 첫 실적 발표 전까지는 기사와 시세가 같다
    const oldLedger = !e.meta.ledger;
    // '종자 부품 교체'처럼 제품과 맞지 않는 리콜 기사를 받아 둔 기기도 다시 계산한다. 문장만 바뀌고 시세는 같다
    const oldWords = !e.meta.words && barStart(e.state.bar) > RECALL_WORDS_FROM;
    // OWN_FROM 뒤를 공용 기사로 계산해 둔 기기도 다시 계산한다. 그 전까지는 기사와 시세가 같다
    const oldOwn = !e.meta.own && barStart(e.state.bar) > OWN_FROM;
    // 어두운 세계 기사(dark/)가 나오기 시작한 뒤를 예전 기사로 계산해 둔 기기도 마찬가지
    const oldDark = !e.meta.dark && barStart(e.state.bar) > DARK_FROM;
    if (!fresh && (oldRest || oldRecords || oldFilings || oldFeatures || oldLedger || oldWords || oldOwn || oldDark || ipoStale(e.state))) {
      e = e.rebuild(Math.min(oldRest || oldRecords || oldFilings || oldFeatures || ipoStale(e.state) ? firstIpo : Infinity, oldLedger ? LEDGER_FROM : Infinity, oldWords ? RECALL_WORDS_FROM : Infinity, oldOwn ? OWN_FROM : Infinity, oldDark ? DARK_FROM : Infinity, oldRest || oldFeatures ? REST_FROM : Infinity, oldRecords ? RECORD_FROM : Infinity, oldFilings ? FILING_FROM : Infinity));
      rebuilt = true;
    }
    e.meta.rest = true;
    e.meta.records = true;
    e.meta.filings = true;
    e.meta.features = true;
    e.meta.ledger = true;
    e.meta.words = true;
    e.meta.own = true;
    e.meta.dark = true;
    e.advance(opts.now, opts.onProgress);
    if (rebuilt) e.briefDays(opts.now).forEach((d) => e.briefs[d] || e.makeBrief(d));
    if (rebuilt) e.away = null;
    // 처음 만든 세계는 '자리 비운 사이' 요약을 보여 주지 않는다
    if (fresh) e.away = null;
    await e.save();
    return e;
  }

  /** 계좌와 first 전에 나온 리포트만 남기고 시장을 시작 시각부터 다시 만든다 */
  private rebuild(first: number): Engine {
    const e = new Engine(this.kv, this.meta, createInitialState(this.meta.seed, this.meta.startTime, buildCtx()), this.account, emptyBars5(), emptyDaily(), [], []);
    e.briefs = Object.fromEntries(Object.entries(this.briefs).filter(([, b]) => b.publishedAt < first));
    e.briefsDirty = true;
    return e;
  }

  /** 10년 누적 지수 수익률 (시장 감독용) */
  private tenYearReturn = (): number | null => {
    const t = barStart(this.state.bar);
    const k = etWall(t - 3652 * DAY);
    const key = ymdKey({ y: k.y, m: k.m, d: k.d });
    const days = this.history.days;
    let lo = 0;
    let hi = days.length - 1;
    if (key < days[0]) return null;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (days[mid] <= key) lo = mid;
      else hi = mid - 1;
    }
    const past = this.history.index.close[lo];
    return past > 0 ? this.state.index.level / past - 1 : null;
  };

  /** 종목의 지난 정규장 종가 전부 */
  private pastCloses = (i: number): PastCloses => joinCloses(this.history.days, this.history.stocks[i], this.liveDaily(i));

  /** 시장을 시작한 뒤의 일봉. 옮겨 온 회사는 옛 거래소에서 거래된 날부터 이어 붙인다 */
  private liveDaily(i: number): DailyBar[] {
    const live = this.daily.stocks[i] ?? [];
    const past = this.state.ipo?.[ALL_COMPANIES[i].ticker]?.past;
    return past?.length && listedAt(ALL_COMPANIES[i].ticker, barStart(this.state.bar)) ? [...past, ...live] : live;
  }

  /** now가 속한 바까지 계산한다 */
  advance(now: number, onProgress?: (p: number) => void): void {
    const nowBar = barOf(now);
    if (this.current && this.current.bar === nowBar) return;
    if (this.current) {
      this.finishBar(this.current);
      this.current = null;
    }
    const from = this.state.bar;
    if (from > nowBar) return;
    const gap = nowBar - from;
    const before = gap * BAR_MS > 10 * MIN ? this.captureForAway() : null;
    const fullFrom = nowBar - FULL_CATCHUP_BARS;
    const communityFrom = Math.max(barOf(boardStartOf(now)), nowBar - COMMUNITY_MAX_BARS);
    let lightBars = 0;
    for (let b = from; b <= nowBar; b++) {
      const light = b < fullFrom;
      if (light) lightBars++;
      if (b === nowBar) this.baseState = structuredClone(this.state);
      const res = simulateBar(this.state, this.ctx, b, {
        light,
        community: b >= communityFrom,
        recentNews: b >= communityFrom ? this.recentNews(b * BAR_MS) : [],
        tenYearReturn: this.tenYearReturn,
        past: this.pastCloses,
        filings: () => this.closeAt(),
        usual: () => (this.usual ??= usualValue(this.history.index.volume)),
      });
      this.onBarStart(res);
      if (b < nowBar) this.finishBar(res);
      else {
        this.current = res;
        this.processedTick = -1;
      }
      if (onProgress && (b - from) % 200 === 0) onProgress((b - from) / Math.max(1, gap));
    }
    this.dirty = true;
    if (before) this.away = this.buildAway(before, now, lightBars);
    this.release(now);
    this.publishBriefs(now);
  }

  /** t 이전 24시간 기사. 밀린 바를 따라잡는 동안에는 새 기사가 아직 pendingNews에 있다 (this.news는 최신이 앞) */
  private recentNews(t: number): NewsItem[] {
    const out = this.pendingNews.filter((n) => n.time >= t - DAY);
    for (const n of this.news) {
      if (n.time < t - DAY) break;
      out.push(n);
    }
    return out;
  }

  /** 발행 시각이 지난 리포트 날짜들 (최신 먼저) */
  briefDays(now: number): string[] {
    const out = new Set<string>(Object.keys(this.briefs));
    for (const b of this.daily.index) {
      const p = pubDayOf(b.day);
      if (publishTime(p) <= now) out.add(p);
    }
    return [...out].sort().reverse();
  }

  /** 새로 발행된 리포트를 만들어 둔다 (그 시점의 기사로) */
  private publishBriefs(now: number) {
    for (const d of this.briefDays(now).slice(0, 3)) if (!this.briefs[d]) this.makeBrief(d);
  }

  private makeBrief(day: string): Brief | null {
    const h = this.history;
    const from = Math.max(0, h.days.length - 300);
    const indexDaily: { day: string; o: number; h: number; l: number; c: number }[] = [];
    for (let d = from; d < h.days.length; d++) indexDaily.push({ day: h.days[d], o: h.index.open[d], h: h.index.high[d], l: h.index.low[d], c: h.index.close[d] });
    for (const b of this.daily.index) if (!indexDaily.length || b.day > indexDaily[indexDaily.length - 1].day) indexDaily.push({ day: b.day, o: b.o, h: b.h, l: b.l, c: b.c });
    const p = this.state.president;
    const brief = buildBrief(day, {
      indexDaily,
      stocksDaily: this.daily.stocks.map((_, i) => this.liveDaily(i)),
      vib: [...h.days.slice(-5).map((d, k): [string, number] => [d, h.vib[h.days.length - 5 + k]]), ...this.daily.vib],
      uno: [...h.days.slice(-5).map((d, k): [string, number] => [d, h.uno[h.days.length - 5 + k]]), ...this.daily.uno],
      oil: (this.daily.fut ?? []).map(([d, v]): [string, number] => [d, v[FUT_KEYS.indexOf('CL')]]),
      index5m: this.bars5.index,
      news: [...this.news].reverse(),
      rate: this.state.schedule.policyRate ?? 4.25,
      president: { approval: p?.approval ?? 0, pending: (p?.pending ?? []).map((x) => pendingLabel(x).label) },
    });
    if (brief) {
      // 지난 리포트는 모두 남긴다 (하나에 10KB 안팎, 1년 약 2.5MB)
      this.briefs[day] = brief;
      this.briefsDirty = true;
      this.dirty = true;
    }
    return brief;
  }

  /** 매크로 탭: 진행 중인 세계관 사건·대통령 위협·금리 일정 */
  macro(now: number): MacroView {
    return buildMacro(this.state, this.news, now);
  }

  /** 마켓 리포트 (day가 없으면 가장 최근) + 지난 리포트 목록 */
  brief(day: string | null, now: number): { days: string[]; brief: Brief | null; list: BriefEntry[] } {
    const days = this.briefDays(now);
    const d = day && days.includes(day) ? day : days[0];
    const brief = d ? (this.briefs[d] ?? this.makeBrief(d)) : null;
    const list: BriefEntry[] = [];
    for (const k of days) {
      const b = this.briefs[k] ?? this.makeBrief(k);
      if (b) list.push({ day: b.day, session: b.session, publishedAt: b.publishedAt, close: b.index.close, chg: b.index.chg, line: b.summary[0] ?? '' });
    }
    return { days, brief, list };
  }

  /** 장전 가격이 섞인 채 저장된 예전 일봉을 5분봉이 남아 있는 날까지 정규장 값으로 고친다. 이미 맞는 봉은 그대로다 */
  private repairDaily() {
    const fix = (daily: DailyBar[], bars: Bar[]) => {
      for (let k = daily.length - 1; k >= 0 && bars.length && daily[k].t > bars[0].t; k--) Object.assign(daily[k], regularOhl(bars, daily[k].day));
    };
    this.daily.stocks.forEach((d, i) => fix(d, this.bars5.stocks[i] ?? []));
    fix(this.daily.index, this.bars5.index);
  }

  private onBarStart(res: BarResult) {
    this.pendingNews.push(...res.news);
    this.pendingPosts.push(...res.posts);
    if (res.dailyClose && (!this.daily.index.length || this.daily.index[this.daily.index.length - 1].day < res.dailyClose.day)) {
      const dc = res.dailyClose;
      // 시가·고가·저가는 정규장 것만 남긴다. 장전 가격이 섞이면 1일·1주 차트와 고점이 달라진다
      dc.stocks.forEach((b, i) => (this.daily.stocks[i] ??= []).push({ ...b, ...regularOhl(this.bars5.stocks[i] ?? [], b.day) }));
      this.daily.index.push({ ...dc.index, ...regularOhl(this.bars5.index, dc.day) });
      this.daily.vib.push([dc.day, dc.vib]);
      this.daily.uno.push([dc.day, dc.uno]);
      if (dc.fut) (this.daily.fut ??= []).push([dc.day, FUT_KEYS.map((k) => dc.fut![k])]);
      expireDayOrders(this.account, dc.day);
    }
  }

  /** 바를 마무리: 남은 틱의 주문 처리, 5분봉 저장 */
  private finishBar(res: BarResult) {
    if (res.ticks) this.processTicks(res, TICKS_PER_BAR - 1);
    else if (res.stocksOpen) {
      if (this.openOrders() && res.start >= this.account.processedUntil) {
        processBarSummary(this.account, res.session, res.tradingDay, res.start, res.start + BAR_MS, res.ohlc, (i, p) => bidAsk(this.ctx, i, p, res.session)).forEach((f) => this.outFills.push(f));
      }
      this.account.processedUntil = Math.max(this.account.processedUntil, res.start + BAR_MS);
    } else this.account.processedUntil = Math.max(this.account.processedUntil, res.start + BAR_MS);
    if (res.stocksOpen) {
      res.ohlc.forEach((b, i) => (this.bars5.stocks[i] ??= []).push(b));
      this.bars5.index.push(res.indexBar);
      this.bars5.vib.push([res.start, res.vib]);
      this.bars5.uno.push([res.start, res.uno]);
    }
    if (res.fut && (res.futOpen || res.stocksOpen)) (this.bars5.fut ??= []).push([res.start, FUT_KEYS.map((k) => res.fut![k])]);
    if (res.fut) this.futStart = res.fut;
  }

  private openOrders(): boolean {
    return this.account.orders.some((o) => o.status === 'open');
  }

  private marketAt(res: BarResult, k: number, tt: number): MarketContext {
    const ctx = this.ctx;
    return {
      now: tt,
      session: res.session,
      tradingDay: res.tradingDay,
      slot: res.bar * 30 + Math.floor(k / 10),
      quote: (i) => {
        const price = res.ticks ? res.ticks[i][k] : this.state.stocks[i].display;
        const [bid, ask] = bidAsk(ctx, i, price, res.session);
        return { price, bid, ask, halted: !!res.halted?.[i][k], ref: this.state.stocks[i].refAvg, band: luldBand(ctx, i, price) };
      },
      book: (i): Book => bookAt(ctx, this.state.seed, i, res.ticks ? res.ticks[i][k] : this.state.stocks[i].display, res.session, res.bar, k),
    };
  }

  private processTicks(res: BarResult, upTo: number) {
    if (!res.ticks) return;
    const last = res.start + (upTo + 1) * 1000;
    if (!this.openOrders()) {
      this.account.processedUntil = Math.max(this.account.processedUntil, last);
      if (res === this.current) this.processedTick = upTo;
      return;
    }
    for (let k = res === this.current ? this.processedTick + 1 : 0; k <= upTo; k++) {
      const tt = res.start + (k + 1) * 1000;
      if (tt <= this.account.processedUntil) continue;
      const fills = processTick(this.account, this.marketAt(res, k, tt), tt);
      for (const f of fills) this.outFills.push(f);
      this.account.processedUntil = tt;
      if (fills.length) this.dirty = true;
    }
    if (res === this.current) this.processedTick = upTo;
  }

  private release(now: number) {
    if (this.pendingNews.length) {
      const ready = this.pendingNews.filter((n) => n.time <= now);
      if (ready.length) {
        this.pendingNews = this.pendingNews.filter((n) => n.time > now);
        ready.sort((a, b) => a.time - b.time);
        this.news.unshift(...ready.reverse());
        this.dirty = true;
        this.outNews.push(...ready);
      }
    }
    if (this.pendingPosts.length) {
      const ready = this.pendingPosts.filter((p) => p.time <= now);
      if (ready.length) {
        this.pendingPosts = this.pendingPosts.filter((p) => p.time > now);
        ready.sort((a, b) => a.time - b.time);
        this.posts = [...ready.reverse(), ...this.posts].slice(0, POSTS_KEEP);
        this.dirty = true;
        this.outPosts.push(...ready);
      }
    }
    this.rollBoard(now);
  }

  /** 거래일이 바뀌면 게시판을 비우고, 지난 게시판에서는 베스트 글만 남긴다 */
  private rollBoard(now: number) {
    const start = boardStartOf(now);
    if (this.boardStart === start) return;
    this.boardStart = start;
    const cur = this.posts.filter((p) => p.time >= start);
    const old = this.posts.filter((p) => p.time < start);
    if (!old.length) return;
    const prevStart = boardStartOf(start - 1);
    const kept = old.filter((p) => p.best && p.time >= prevStart);
    const fresh = old.filter((p) => !p.best && p.time >= prevStart);
    const score = (p: Post) => p.up - p.down + 3 * p.comments.length;
    const best = kept.length ? kept : [...fresh].sort((a, b) => score(b) - score(a)).slice(0, BEST_KEEP).map((p) => ({ ...p, best: true }));
    this.posts = [...cur, ...best.sort((a, b) => b.time - a.time)];
    this.dirty = true;
  }

  private tickIndex(now: number): number {
    const c = this.current;
    if (!c || !c.ticks) return -1;
    return Math.min(TICKS_PER_BAR - 1, Math.max(0, Math.floor((now - c.start) / 1000)));
  }

  /** 1초마다 부른다 */
  tick(now: number): Snapshot {
    const prevBar = this.current?.bar;
    this.advance(now);
    const k = this.tickIndex(now);
    if (this.current && k >= 0) this.processTicks(this.current, k);
    this.release(now);
    if (prevBar !== undefined && this.current && this.current.bar !== prevBar) this.dirty = true;
    return this.snapshot(now, true);
  }

  priceOf(i: number, now: number): number {
    const c = this.current;
    const k = this.tickIndex(now);
    return c && c.ticks && k >= 0 ? c.ticks[i][k] : this.state.stocks[i].display;
  }

  /**
   * 마지막 거래일이 끝났고 다음 거래일은 아직 시작하지 않았나 (마감 뒤·주말·휴장일).
   * 이때 state의 prevClose는 이미 마지막 종가로 넘어가 있어서, 그대로 견주면 등락이 모두 0%가 된다.
   */
  private dayDone(): boolean {
    const last = this.daily.index[this.daily.index.length - 1]?.day ?? this.meta.lastHistDay;
    return this.state.tradingDay === null || this.state.tradingDay === last;
  }

  /** 마지막 거래일의 바로 전 거래일 종가. 상장 첫날뿐인 종목은 공모가 */
  private closeBeforeLast(i: number | 'INDEX'): number {
    const live = i === 'INDEX' ? this.daily.index : this.liveDaily(i);
    if (live.length >= 2) return live[live.length - 2].c;
    const offer = i === 'INDEX' ? undefined : this.state.ipo?.[COMPANIES[i].ticker]?.offer;
    if (offer !== undefined) return offer;
    const h = i === 'INDEX' ? this.history.index.close : this.history.stocks[i].close;
    return h[h.length - 2 + live.length];
  }

  /** 등락의 기준가. 거래일 중에는 전일 종가, 장이 쉬는 동안에는 마지막 거래일의 등락이 남도록 그 전 거래일 종가 */
  private refClose(i: number | 'INDEX'): number {
    if (this.dayDone()) return this.closeBeforeLast(i);
    return i === 'INDEX' ? this.state.index.prevClose : this.state.stocks[i].prevClose;
  }

  /** 히트맵 기간별 기준가. 등락률은 화면이 지금 가격과 견줘 바로 계산한다 */
  periodBases(now: number): Record<MapPeriod, PeriodBase> {
    const h = this.history;
    const days = [...h.days, ...this.daily.index.map((b) => b.day)];
    // 지금 거래일의 자리. 거래일 중이면 아직 일봉이 없는 다음 칸이다
    const at = this.dayDone() ? days.length - 1 : days.length;
    const year = (days[at] ?? this.state.tradingDay!).slice(0, 4);
    let ytd = at - 1;
    while (ytd > 0 && days[ytd].slice(0, 4) === year) ytd--;
    const lives = COMPANIES.map((_, i) => new Map(this.liveDaily(i).map((b) => [b.day, b.c])));
    const spot = { VIB: new Map(this.daily.vib), UNO: new Map(this.daily.uno) };
    const oil = new Map((this.daily.fut ?? []).map(([d, v]) => [d, v[FUT_KEYS.indexOf('CL')]]));
    const oilHist = this.futHist()?.CL;
    const make = (back: number): PeriodBase => {
      const k = Math.max(0, back);
      const day = days[k];
      const base: Record<string, number> = {};
      COMPANIES.forEach((c, i) => {
        const s = h.stocks[i];
        const close = lives[i].get(day) ?? (k < h.days.length && k >= s.first ? s.close[k] : 0);
        // 기간보다 늦게 상장했으면 종목 차트처럼 첫 시가, 첫 정규장 전이면 공모가와 견준다
        base[c.ticker] = close || (at - k > 1 && this.tossChart(c.ticker, '1y', now).base) || this.refClose(i);
      });
      base.VIB = spot.VIB.get(day) ?? h.vib[k] ?? 0;
      base.UNO = spot.UNO.get(day) ?? h.uno[k] ?? 0;
      base.CL = oil.get(day) ?? oilHist?.[k] ?? 0;
      return { day, days: at - k, base };
    };
    const n = (p: keyof typeof PERIOD_DAYS) => make(at - PERIOD_DAYS[p]);
    return { '1d': n('1d'), '1w': n('1w'), '1m': n('1m'), '3m': n('3m'), ytd: make(ytd), '1y': n('1y') };
  }

  /** 현물 원자재 시세. 거래가 쉬는 동안에는 마지막 거래 시간의 등락을 보여 준다 */
  private spotQuote(key: 'vib' | 'uno', now: number): { price: number; chgPct: number } {
    const c = this.state[key];
    let ref = c.prevClose;
    // 쉬기 시작한 바가 지나야 prevClose가 마지막 종가로 바뀐다
    if (!isCommodityOpen(barStart(barOf(now)))) {
      const et = etWall(now);
      const back = et.dow === 6 ? 1 : et.dow === 0 ? 2 : 0;
      const last = ymdKey(addDays({ y: et.y, m: et.m, d: et.d }, -back));
      // priorClose가 없는 예전 저장은 일별 기록으로 대신한다
      ref = c.priorClose ?? this.daily[key].filter(([d]) => d < last).pop()?.[1] ?? ref;
    }
    return { price: c.display, chgPct: ref > 0 ? (c.display / ref - 1) * 100 : 0 };
  }

  /** 마지막으로 정산한 거래일 */
  private futLastDay(): string {
    return this.daily.fut?.at(-1)?.[0] ?? this.meta.lastHistDay;
  }

  /** 마지막 정산 뒤에 선물이 다시 열렸는지 */
  private futReopened(now: number): boolean {
    const last = parseYmd(this.futLastDay());
    let open = etToUtc(last, 18 * 60);
    for (let k = 1; k < 4 && !isCommodityOpen(open); k++) open = etToUtc(addDays(last, k), 18 * 60);
    return now >= open;
  }

  /**
   * 선물 등락의 기준 정산가: 지금 거래에서 n거래일 전 (1 = 바로 앞 정산).
   * 정산 뒤 다시 열릴 때(뉴욕 18:00, 금요일이면 일요일)까지는 방금 끝난 거래를 지금 거래로 본다.
   */
  private futBack(key: FutKey, now: number, n: number): { price: number; day: string } | null {
    const days = this.daily.fut ?? [];
    const j = FUT_KEYS.indexOf(key);
    const back = this.futReopened(now) ? n : n + 1;
    if (back <= days.length) {
      const [day, vals] = days[days.length - back];
      return { price: vals[j], day };
    }
    const hd = this.history.days;
    const h = this.futHist()![key];
    const i = hd.length - (back - days.length);
    // 기록보다 앞이면 가장 오래된 값
    const at = i >= 0 && h[i] > 0 ? i : h.findIndex((v) => v > 0);
    return at >= 0 ? { price: h[at], day: hd[at] } : null;
  }

  /** 1일 등락의 기준 정산가 */
  private futRef(key: FutKey, now: number): number {
    return this.futBack(key, now, 1)?.price || this.state.futures!.prev[key];
  }

  snapshot(now: number, drain = false): Snapshot {
    setListedCount(this.state.stocks.length);
    const c = this.current;
    const k = this.tickIndex(now);
    const si = sessionAt(now);
    const session: Session = c ? c.session : si.session;
    const quotes: Quote[] = COMPANIES.map((co, i) => {
      const s = this.state.stocks[i];
      let price = s.display;
      let high = s.dayHigh;
      let low = s.dayLow;
      let volume = s.dayVolume;
      let value = s.dayValue;
      let halted = s.haltUntil > now;
      let open = s.dayOpen || s.prevClose;
      if (c && c.ticks && k >= 0) {
        price = c.ticks[i][k];
        high = c.dayHighStart[i];
        low = c.dayLowStart[i];
        for (let j = 0; j <= k; j++) {
          const p = c.ticks[i][j];
          if (p > high) high = p;
          if (p < low) low = p;
        }
        const f = (k + 1) / TICKS_PER_BAR;
        volume = c.dayVolStart[i] + c.ohlc[i].v * f;
        value = c.dayValStart[i] + c.ohlc[i].v * f * price;
        halted = !!c.halted?.[i][k];
        if (c.dayVolStart[i] === 0) open = c.ticks[i][0];
      }
      const [bid, ask] = bidAsk(this.ctx, i, price, session === 'closed' ? 'regular' : session);
      const prev = this.refClose(i);
      return {
        ticker: co.ticker,
        price,
        prev,
        chg: price - prev,
        chgPct: prev > 0 ? (price / prev - 1) * 100 : 0,
        bid,
        ask,
        open,
        high,
        low,
        volume: Math.round(volume),
        value,
        cap: price * this.ctx.shares[i],
        halted,
        haltReason: halted ? s.haltReason || '정지' : '',
        heat: 1 + (s.volHeat ?? 0),
        fair: Math.exp(s.lnV),
        cons: consensusFor(this.state, co.ticker, nextReportQuarter(this.state, co.ticker, now)),
      };
    });
    const level = c && c.indexTicks && k >= 0 ? c.indexTicks[k] : this.state.index.level;
    const ip = this.refClose('INDEX');
    let ih = this.state.index.dayHigh;
    let il = this.state.index.dayLow;
    if (c && c.indexTicks && k >= 0) {
      // 현재 바의 미래 틱이 섞이지 않게: 바 시작 시점 고저 + 지금까지의 틱
      ih = c.indexHighStart;
      il = c.indexLowStart;
      for (let j = 0; j <= k; j++) {
        const v = c.indexTicks[j];
        if (v > ih) ih = v;
        if (v < il) il = v;
      }
    }
    const live = c && c.ticks && k >= 0;
    const snap: Snapshot = {
      egms: pendingEgms(this.state, now),
      now,
      session,
      sessionLabel: SESSION_LABEL[session],
      tradingDay: c?.tradingDay ?? si.tradingDay,
      sessionEnd: session === 'closed' ? nextOpen(now) : si.end,
      quotes,
      etfs: this.etfQuotes(now, quotes, live ? k : -1),
      index: { name: INDEX_NAME, level, prev: ip, chg: level - ip, chgPct: ip > 0 ? (level / ip - 1) * 100 : 0, high: ih, low: il },
      nvx: this.nvxQuote(level, now),
      vib: this.spotQuote('vib', now),
      uno: this.spotQuote('uno', now),
      fut: this.futBoard(now, level, session),
      pandora: { stage: this.state.pandora.stage, since: this.state.pandora.stageStart },
      regimeLabel: REGIMES[this.state.regime.kind].label,
      cb: { level: this.state.cb.level, haltUntil: this.state.cb.haltUntil, closed: this.state.cb.closedForDay },
      account: this.accountView(quotes, level),
      ipos: ipoViews(this.state, now),
      news: drain ? this.outNews : [],
      posts: drain ? this.outPosts : [],
      fills: drain ? this.outFills : [],
    };
    if (drain) {
      this.outNews = [];
      this.outPosts = [];
      this.outFills = [];
    }
    return snap;
  }

  private accountView(quotes: Quote[], indexLevel: number): AccountView {
    const acc = this.account;
    const priceOf = (t: string) => quotes[TICKER_INDEX[t]].price;
    const eq = equity(acc, priceOf);
    const positions: PositionView[] = Object.entries(acc.positions).map(([t, p]) => {
      const price = priceOf(t);
      return {
        ticker: t,
        qty: p.qty,
        avgCost: p.avgCost,
        price,
        value: price * p.qty,
        pnl: (price - p.avgCost) * p.qty,
        pnlPct: p.avgCost > 0 ? (price / p.avgCost - 1) * 100 : 0,
        weight: eq.equity > 0 ? (price * p.qty) / eq.equity : 0,
      };
    });
    positions.sort((a, b) => b.value - a.value);
    const startIdx = this.indexAt(acc.createdAt);
    const ret = (eq.equity / acc.startCash - 1) * 100;
    return {
      cash: acc.cash,
      available: available(acc),
      equity: eq.equity,
      stock: eq.stock,
      unrealized: eq.unrealized,
      realized: acc.realized,
      fees: acc.fees,
      taxes: acc.taxes,
      returnPct: ret,
      vsIndexPct: startIdx > 0 ? ret - (indexLevel / startIdx - 1) * 100 : 0,
      exposure: exposureSummary(acc, priceOf),
      positions,
      orders: acc.orders.slice(0, 60),
      fills: acc.fills.slice(0, 60),
    };
  }

  /** 계좌 개설 시점의 지수 (초과수익 계산용) */
  private indexAt(t: number): number {
    if (!this.account.indexAtStart) this.account.indexAtStart = this.state.index.level;
    void t;
    return this.account.indexAtStart;
  }

  place(req: PlaceRequest, now: number): { order: Order; fills: Fill[] } {
    this.advance(now);
    const c = this.current;
    const k = this.tickIndex(now);
    let m: MarketContext;
    if (c && c.ticks && k >= 0) {
      this.processTicks(c, k);
      m = this.marketAt(c, k, now);
    } else {
      const next = sessionAt(nextOpen(now)).tradingDay;
      const sess: Session = c ? c.session : 'closed';
      m = {
        now,
        session: sess,
        tradingDay: sess === 'closed' ? next : (c?.tradingDay ?? next),
        slot: -1,
        quote: (i) => {
          const price = this.state.stocks[i].display;
          const [bid, ask] = bidAsk(this.ctx, i, price, 'regular');
          return { price, bid, ask, halted: false, ref: this.state.stocks[i].refAvg, band: luldBand(this.ctx, i, price) };
        },
        book: (i) => bookAt(this.ctx, this.state.seed, i, this.state.stocks[i].display, 'regular', this.state.bar, 0),
      };
    }
    const out = placeOrder(this.account, req, m);
    out.fills.forEach((f) => this.outFills.push(f));
    trimOrders(this.account);
    void this.saveAccount();
    return out;
  }

  cancel(id: string): boolean {
    const ok = cancelOrder(this.account, id);
    if (ok) void this.saveAccount();
    return ok;
  }

  resetAccount(now: number): void {
    this.account = newAccount(now);
    this.account.processedUntil = now;
    this.account.indexAtStart = this.state.index.level;
    void this.saveAccount();
  }

  book(ticker: string, now: number): Book {
    const i = TICKER_INDEX[ticker];
    const c = this.current;
    const k = this.tickIndex(now);
    const session: Session = c ? c.session : 'closed';
    return bookAt(this.ctx, this.state.seed, i, this.priceOf(i, now), session === 'closed' ? 'regular' : session, c?.bar ?? this.state.bar, Math.max(0, k));
  }

  /** 종목 옵션 정보 (보기 전용). 가격은 정규장 기준이고, 장이 닫혀 있으면 지난 정규장 거래를 보여 준다 */
  /** 분기 말 종가 표 (13F). 하루가 끝날 때마다 새로 만든다 */
  private closes?: { days: number; at: CloseAt };
  private closeAt(): CloseAt {
    const n = this.daily.index.length;
    if (this.closes?.days !== n) this.closes = { days: n, at: Object.assign(closeFinder(this.history.days, this.history.stocks, ALL_COMPANIES.map((_, i) => this.liveDaily(i))), { war: cloneWar(this.meta.seed, this.meta.startTime) }) };
    return this.closes!.at;
  }

  /** 다음 실적 발표에서 다룰 이슈 (지난 발표 뒤 지금까지) */
  pendingIssues(ticker: string, now: number): EarnIssue[] {
    const q = nextReportQuarter(this.state, ticker, now);
    return earnIssues(this.state, ticker, q, now, earnSigma(ALL_INDEX[ticker])).issues;
  }

  filings(now: number): FilingBoard {
    return filingBoard(this.meta.seed, now, this.closeAt());
  }
  institution(key: string, now: number): InstView | null {
    return institutionView(this.meta.seed, key, now, this.closeAt());
  }
  holders(ticker: string, now: number): HoldersView | null {
    return holdersOf(this.meta.seed, ticker, now, this.closeAt());
  }

  optionBoard(ticker: string, now: number): OptionBoard | null {
    const i = TICKER_INDEX[ticker];
    const day = this.state.options?.s[i]?.day;
    if (i === undefined || !this.state.options) return null;
    const cur = sessionAt(now);
    const live = cur.session === 'regular';
    const shown = day || this.daily.index[this.daily.index.length - 1]?.day || this.meta.lastHistDay;
    const ymd = parseYmd(shown);
    const start = etToUtc(ymd, REG_OPEN_MIN);
    const end = etToUtc(ymd, regularCloseMin(ymd));
    const bars = this.intradayUtc(ticker, now)
      .map((b) => ({ t: b.time * 1000, o: b.open, c: b.close }))
      .filter((b) => b.t >= start && b.t < end);
    const h = this.history.stocks[i];
    const closes = [...Array.from(h.close.slice(Math.max(h.first, h.close.length - 330))), ...this.liveDaily(i).map((b) => b.c)];
    const c = this.current;
    return buildOptionBoard({
      ticker,
      now,
      spot: live ? this.priceOf(i, now) : this.state.stocks[i].prevClose,
      state: this.state,
      start: c ? (this.baseState?.options?.s[i] ?? null) : null,
      frac: c ? Math.min(1, Math.max(0, (now - c.start) / BAR_MS)) : 1,
      ctx: this.ctx,
      bars,
      session: { start, end, live },
      closes,
    });
  }

  // ── 선물 ──
  /** 바 안에서는 바 시작 값과 바 끝 값 사이를 이어 준다 (NQ는 지수 틱을 그대로 따른다) */
  private futLive(now: number, indexLevel: number): Record<FutKey, number> | null {
    const f = this.state.futures;
    if (!f) return null;
    const end = f.last;
    const c = this.current;
    const out = { ...end };
    if (!c) return out;
    const frac = Math.min(1, Math.max(0, (now - c.start) / BAR_MS));
    const start = this.futStart ?? end;
    for (const k of FUT_KEYS) {
      if (k === 'NQ') continue;
      if (!c.futOpen) continue;
      const a = start[k];
      const b = end[k];
      const wig = Math.sin(now / 1700 + k.charCodeAt(0)) * Math.sin(now / 5300 + k.charCodeAt(1)) * Math.abs(b - a) * 0.25;
      const d = FUT_DEFS[k].digits;
      out[k] = Math.round((a + (b - a) * frac + wig * (1 - frac) * 4 * frac) * 10 ** d) / 10 ** d;
    }
    if (c.stocksOpen && this.state.index.level > 0) out.NQ = Math.round(indexLevel * (end.NQ / this.state.index.level) * 100) / 100;
    else if (c.futOpen) out.NQ = Math.round((start.NQ + (end.NQ - start.NQ) * frac) * 100) / 100;
    return out;
  }

  private futBoard(now: number, indexLevel: number, session: Session): FutBoard | null {
    const f = this.state.futures;
    if (!f) return null;
    const live = this.futLive(now, indexLevel)!;
    const open = this.current?.futOpen ?? false;
    const list: FutQuote[] = FUT_KEYS.map((k) => {
      const d = FUT_DEFS[k];
      const prev = this.futRef(k, now) || live[k];
      const y = isYield(k);
      return {
        key: k,
        name: d.name,
        sym: d.sym,
        desc: d.desc,
        price: live[k],
        prev,
        chgPct: prev > 0 ? (live[k] / prev - 1) * 100 : 0,
        bp: y ? Math.round((live[k] - prev) * 1000) / 10 : undefined,
        digits: d.digits,
        open: k === 'NQ' ? open || session !== 'closed' : open,
      };
    });
    const fc = frontContract(now);
    const ox = opexToday(this.state, now);
    return { list, contract: `${fc.code} · ${fc.label}`, opex: ox ? { quad: ox.quad, record: ox.record, gamma: ox.gamma, why: ox.why } : null };
  }

  private futHist(): Record<FutKey, Float32Array> | null {
    const f = this.state.futures;
    if (!f) return null;
    if (!this.futHistCache) {
      const h = this.history;
      // 과거 차트의 끝 = 세계 시작 때 값 (시드로 다시 만든다)
      const start = initFutures(this.meta.seed, this.meta.startTime, h.index.close[h.days.length - 1], h.vib[h.days.length - 1] || 9000, h.uno[h.days.length - 1] || 20000).last;
      this.futHistCache = futuresHistory(this.meta.seed, h.days, h.index.close, h.vib, h.uno, start, f.rateHist);
    }
    return this.futHistCache;
  }

  futChart(key: FutKey, range: FutRange, now: number): FutChart {
    const f = this.state.futures;
    const empty: FutChart = { key, range, bars: [], prevClose: null, base: null, baseDay: null };
    if (!f || !FUT_KEYS.includes(key)) return empty;
    const bar = (t: number, v: number): ChartBar => ({ time: t, open: v, high: v, low: v, close: v, volume: 0 });
    const j = FUT_KEYS.indexOf(key);
    const live = this.futLive(now, this.snapshotIndexLevel(now))![key];
    const back = (n: number): Pick<FutChart, 'base' | 'baseDay'> => {
      const b = this.futBack(key, now, n);
      return { base: b?.price ?? null, baseDay: b?.day ?? null };
    };
    if (range === '1d' || range === '1w') {
      const rows = this.bars5.fut ?? [];
      // 1일: 거래가 쉬는 동안에는 마지막으로 거래된 하루를 보여 준다
      // 1주: 등락 기준인 5거래일 전 정산 시각부터 보여 준다
      const base = back(range === '1d' ? 1 : 5);
      const baseDay = base.baseDay ? parseYmd(base.baseDay) : null;
      const from = range === '1d' ? Math.min(now, (rows[rows.length - 1]?.[0] ?? now) + BAR_MS) - DAY : baseDay ? etToUtc(baseDay, regularCloseMin(baseDay)) : now - 7 * DAY;
      const out: ChartBar[] = [];
      for (const [t, vals] of rows) if (t >= from) out.push(bar(t / 1000, vals[j]));
      if (this.current && (this.current.futOpen || this.current.stocksOpen)) out.push(bar(this.current.start / 1000, live));
      const bars = range === '1w' ? aggregateMinutes(out, 30) : out;
      return { ...empty, ...base, bars, prevClose: this.futRef(key, now) ?? null };
    }
    const h = this.history;
    const hist = this.futHist()!;
    const daily: ChartBar[] = [];
    for (let d = 0; d < h.days.length; d++) if (hist[key][d] > 0) daily.push(bar(dayTime(h.days[d]), hist[key][d]));
    for (const [day, vals] of this.daily.fut ?? []) daily.push(bar(dayTime(day), vals[j]));
    let today = this.state.tradingDay ?? ymdKeyOf(now);
    // 선물은 다시 열렸는데 주식은 아직이면 다음 거래일 몫이다 (방금 정산한 날을 덮어쓰지 않게)
    const settled = this.futLastDay();
    if (today <= settled && this.futReopened(now)) {
      let d = addDays(parseYmd(settled), 1);
      while (!isTradingDay(d)) d = addDays(d, 1);
      today = ymdKey(d);
    }
    daily.push(bar(dayTime(today), live));
    const clean = dedupe(daily);
    const bars = range === '3m' ? clean.slice(-63) : range === '1y' ? clean.slice(-250) : aggregateWeekly(clean).slice(-261);
    const n = range === '3m' ? 63 : range === '1y' ? 250 : clean.filter((b) => b.time >= (bars[0]?.time ?? 0)).length;
    return { ...empty, ...back(n), bars };
  }

  // ── 종합지수·변동성 지수 차트 ──
  /** 거래일의 시작(데이마켓, 없으면 프리마켓)과 정규장 마감 (ms) */
  private dayWindow(day: string): [number, number] {
    const d = parseYmd(day);
    const pre = etToUtc(d, 4 * 60);
    const before = sessionAt(pre - 60_000);
    return [before.session === 'day' && before.tradingDay === day ? before.start : pre, etToUtc(d, regularCloseMin(d))];
  }

  /** 거래일이 얼마나 지났는지에 맞춰 전일 값에서 오늘 값으로 옮겨 간다 */
  private nvxAtTime(before: number[], level: number, day: string, t: number): number {
    const prev = nvxAt(before, before.length - 1);
    const full = nvxAt([...before, level], before.length);
    const [a, b] = this.dayWindow(day);
    const p = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return Math.round((prev + (full - prev) * p) * 100) / 100;
  }

  private nvxQuote(level: number, now: number): Snapshot['nvx'] {
    // 20일 변동성이라 마지막 스물두 번의 종가면 된다
    const closes = [...this.history.index.close.slice(-24), ...this.daily.index.slice(-24).map((d) => d.c)].slice(-23);
    const done = this.dayDone();
    const price = done ? nvxAt(closes, closes.length - 1) : this.nvxAtTime(closes, level, this.state.tradingDay!, now);
    const prev = nvxAt(closes, closes.length - (done ? 2 : 1));
    return { price, prev, chgPct: (price / prev - 1) * 100 };
  }

  indexChart(key: 'INDEX' | 'NVX', range: FutRange, now: number): FutChart {
    // 끝 봉 = 지금 거래일 (장이 쉬면 마지막 거래일)
    const daily = this.dailyBars('INDEX', now);
    const closes = daily.map((b) => b.close);
    const live = !this.dayDone();
    const flat = (time: number, v: number): ChartBar => ({ time, open: v, high: v, low: v, close: v, volume: 0 });
    const dayOf = (b: ChartBar) => ymdKeyOf(b.time * 1000 + 12 * HOUR);
    const snap = this.snapshot(now);
    /** 일봉 k번째 날의 값 */
    const at = (k: number) => (key === 'INDEX' ? closes[k] : k === closes.length - 1 && live ? snap.nvx.price : nvxAt(closes, k));
    const last = daily.length - 1;
    const back = (n: number) => {
      const k = Math.max(0, last - n);
      return { base: daily[k] ? at(k) : null, baseDay: daily[k] ? dayOf(daily[k]) : null };
    };
    const prevClose = key === 'INDEX' ? snap.index.prev : snap.nvx.prev;
    const empty: FutChart = { key, range, bars: [], prevClose, base: null, baseDay: null };
    if (!daily.length) return empty;
    if (range === '1d' || range === '1w') {
      const order = new Map(daily.map((b, k) => [dayOf(b), k]));
      const days = new Set(daily.slice(range === '1d' ? -1 : -5).map(dayOf));
      const out: ChartBar[] = [];
      for (const b of this.intradayUtc('INDEX', now)) {
        const day = sessionAt(b.time * 1000).tradingDay;
        if (!day || !days.has(day)) continue;
        if (key === 'INDEX') out.push(b);
        else {
          const k = order.get(day)!;
          out.push(flat(b.time, this.nvxAtTime(closes.slice(Math.max(0, k - 22), k), b.close, day, Math.min(now, b.time * 1000 + BAR_MS))));
        }
      }
      if (range === '1w') return { ...empty, ...back(5), bars: aggregateMinutes(out, 30) };
      const [a, b] = this.dayWindow(dayOf(daily[last]));
      return { ...empty, ...back(1), base: prevClose, bars: out, window: [a / 1000, b / 1000] };
    }
    const from = Math.max(key === 'NVX' ? 21 : 0, daily.length - (range === '3m' ? 63 : range === '1y' ? 250 : 261 * 5));
    const rows = daily.slice(from).map((b, k) => (key === 'INDEX' ? b : flat(b.time, at(from + k))));
    const n = range === '3m' ? 63 : range === '1y' ? 250 : rows.length;
    return { ...empty, ...back(n), bars: range === '5y' ? aggregateWeekly(rows) : rows };
  }

  // ── ETF ──
  private usual: number | null = null;
  private etfDesk: EtfDesk | null = null;
  /** 이 거래일의 끝난 5분봉 (ETFS 순서). 새로 끝난 봉만 이어 붙인다 */
  private etfToday: { day: string; until: number; bars: Bar[][] } | null = null;

  private etf(): EtfDesk {
    const feed: EtfFeed = { seed: this.meta.seed, history: this.history, futHist: this.futHist(), index: this.daily.index, stock: (i) => this.liveDaily(i), fut: this.daily.fut ?? [] };
    this.etfDesk ??= new EtfDesk(feed);
    this.etfDesk.sync(feed);
    return this.etfDesk;
  }

  /** 진행 중인 봉을 k초까지 */
  private barUpTo(target: number | 'INDEX', k: number): Bar {
    const c = this.current!;
    const ticks = target === 'INDEX' ? c.indexTicks! : c.ticks![target];
    let h = ticks[0];
    let l = ticks[0];
    for (let j = 1; j <= k; j++) {
      if (ticks[j] > h) h = ticks[j];
      if (ticks[j] < l) l = ticks[j];
    }
    return { t: c.start, o: ticks[0], h, l, c: ticks[k], v: target === 'INDEX' ? 0 : (c.ohlc[target].v * (k + 1)) / TICKS_PER_BAR };
  }

  /** from부터의 5분봉 묶음. k가 0 이상이면 진행 중인 봉만 */
  private etfBars(from: number, now: number, k = -1): EtfBars {
    const cur = k >= 0;
    const cut = <T,>(arr: T[], t: (x: T) => number): T[] => {
      let a = arr.length;
      while (a > 0 && t(arr[a - 1]) >= from) a--;
      return arr.slice(a);
    };
    const stocks = new Map<number, Bar[]>();
    const stock = (i: number): Bar[] => {
      let b = stocks.get(i);
      if (!b) stocks.set(i, (b = cur ? (i < this.state.stocks.length ? [this.barUpTo(i, k)] : []) : cut(this.bars5.stocks[i] ?? [], (x) => x.t)));
      return b;
    };
    const fut = new Map(cur ? [] : cut(this.bars5.fut ?? [], (x) => x[0]));
    const live = cur ? this.futLive(now, this.current!.indexTicks![k]) : null;
    let values: Map<number, number> | null = null;
    const before = new Map<string, number[]>();
    return {
      index: cur ? [this.barUpTo('INDEX', k)] : cut(this.bars5.index, (x) => x.t),
      stock,
      dayOf: (t) => sessionAt(t).tradingDay,
      side: (b, day) => {
        let closes = before.get(day);
        if (!closes) before.set(day, (closes = [...this.history.index.close.slice(-24), ...this.daily.index.filter((d) => d.day < day).slice(-24).map((d) => d.c)].slice(-23)));
        const row = fut.get(b.t);
        return { fut: (key) => live?.[key] ?? row?.[FUT_KEYS.indexOf(key)] ?? 0, nvx: this.nvxAtTime(closes, b.c, day, Math.min(now, b.t + BAR_MS)) };
      },
      value: (t) => {
        if (!values) {
          values = new Map();
          for (let i = 0; i < this.state.stocks.length; i++) for (const b of stock(i)) values.set(b.t, (values.get(b.t) ?? 0) + b.v * b.c);
        }
        return values.get(t) ?? 0;
      },
    };
  }

  private etfQuotes(now: number, quotes: Quote[], k: number): EtfQuote[] {
    const desk = this.etf();
    const day = this.dayDone() ? null : this.state.tradingDay;
    if (day && this.etfToday?.day !== day) this.etfToday = { day, until: this.dayWindow(day)[0], bars: ETFS.map(() => []) };
    const today = this.etfToday;
    const last = this.bars5.index[this.bars5.index.length - 1]?.t ?? 0;
    if (day && today && last >= today.until) {
      const src = this.etfBars(today.until, now);
      ETFS.forEach((e, i) => today.bars[i].push(...desk.intraday(e.ticker, src, today.bars[i].at(-1))));
      today.until = last + BAR_MS;
    }
    const cur = day && k >= 0 && this.current!.start >= (today?.until ?? 0) ? this.etfBars(0, now, k) : null;
    const value = quotes.reduce((a, q) => a + q.value, 0);
    // ETF 거래는 시장 거래를 따라가므로, 시장 전체가 평소의 몇 배인지를 함께 넘긴다
    const usual = quotes.reduce((a, q) => a + q.value / q.heat, 0);
    const live = { now, day, value, heat: usual > 0 ? value / usual : 1, halted: (i: number) => quotes[i]?.halted ?? false };
    return ETFS.map((e, i) => {
      const done = day && today ? today.bars[i] : [];
      return desk.quote(e.ticker, live, cur ? [...done, ...desk.intraday(e.ticker, cur, done.at(-1))] : done);
    });
  }

  /** ETF 상세: 구성 종목, 수익률, 분배율 */
  etfView(ticker: string, now: number): EtfView | null {
    if (!(ticker in ETF_INDEX)) return null;
    const { factors } = this.state.index.calc;
    const w = this.state.stocks.map((s, i) => (factors[i] ?? 0) * s.display * this.ctx.floatShares[i]);
    const sum = w.reduce((a, b) => a + b, 0);
    const index = w.map((x, i) => ({ ticker: COMPANIES[i].ticker, weight: x / sum })).filter((x) => x.weight > 0).sort((a, b) => b.weight - a.weight);
    return this.etf().view(ticker, index, this.snapshot(now).etfs[ETF_INDEX[ticker]]);
  }

  // ── 투자자별 매매 ──
  private investorCache: { mark: number; board: InvestorBoard | null } | null = null;
  /** 10분마다 새로 더한다. 장이 쉬거나 막 열렸으면 마지막 거래일 */
  investors(now: number): InvestorBoard | null {
    const mark = Math.floor(now / INVESTOR_STEP) * INVESTOR_STEP;
    if (this.investorCache?.mark === mark && this.investorCache.board?.rows.length === this.state.stocks.length) return this.investorCache.board;
    const ends = (b: { t: number }) => b.t + BAR_MS;
    // 어느 거래일을 보여 줄지: 이 시각까지 끝난 봉이 있는 가장 최근 거래일
    const last = [...this.bars5.index].reverse().find((b) => ends(b) <= mark && sessionAt(b.t).tradingDay);
    let board: InvestorBoard | null = null;
    if (last) {
      const day = sessionAt(last.t).tradingDay!;
      board = {
        day,
        asOf: ends(last),
        rows: COMPANIES.map((c, i) => {
          const bars = this.bars5.stocks[i].filter((b) => ends(b) <= mark && sessionAt(b.t).tradingDay === day);
          return { ticker: c.ticker, ...investorNet(this.meta.seed, c.ticker, day, bars.map((b) => ({ time: b.t / 1000, open: b.o, close: b.c, volume: b.v }))) };
        }),
      };
    }
    this.investorCache = { mark, board };
    return board;
  }

  // ── 투자자 평단가 ──
  /** 정규장이 끝난 날까지의 일봉으로 추정한다. 상장 첫날처럼 끝난 정규장이 없으면 null */
  costs(ticker: string, now: number): CostBoard | null {
    const i = TICKER_INDEX[ticker];
    const etf = ticker in ETF_INDEX ? this.snapshot(now).etfs[ETF_INDEX[ticker]] : null;
    if (i === undefined && !etf) return null;
    const daily = this.dailyBars(ticker, now);
    const cur = sessionAt(now);
    if (cur.session !== 'closed' && daily.length && daily[daily.length - 1].time === dayTime(cur.tradingDay!)) daily.pop();
    return costBoard(ticker, daily, etf ? etf.aum / etf.price : this.ctx.shares[i], etf?.offer ?? this.state.ipo?.[ticker]?.offer);
  }

  private snapshotIndexLevel(now: number): number {
    const c = this.current;
    const k = this.tickIndex(now);
    return c && c.indexTicks && k >= 0 ? c.indexTicks[k] : this.state.index.level;
  }

  // ── 차트 ──
  chart(target: string, tf: Timeframe, now: number): { bars: ChartBar[]; markers: ChartMarker[] } {
    if (tf === '1d' || tf === '1w') {
      const daily = this.dailyBars(target, now);
      const bars = tf === '1d' ? daily : aggregateWeekly(daily);
      const markers: ChartMarker[] = target === 'VIB' || target === 'UNO' ? [] : this.historyMarkers(target, tf);
      return { bars, markers };
    }
    const intra = this.intradayBars(target, now);
    return { bars: tf === '5m' ? intra : aggregateHourly(intra), markers: [] };
  }

  /** 토스식 차트: 프리마켓과 정규장을 나누고 기간별로 알맞은 봉 간격을 고른다 */
  tossChart(target: string, range: TossRange, now: number): TossChart {
    const empty: TossChart = { range, bars: [], prevClose: null, base: null, baseDay: null, window: null, splits: [], day: null };
    // 정규장 종가만 남긴 일봉. 데이·프리마켓 중인 오늘 봉은 아직 정규장 시세가 아니라서 뺀다
    const daily = this.dailyBars(target, now);
    const cur = sessionAt(now);
    if ((cur.session === 'day' || cur.session === 'pre') && daily.length && daily[daily.length - 1].time === dayTime(cur.tradingDay!)) daily.pop();
    /** 마지막 정규장에서 n거래일 전 종가 */
    const back = (n: number): Pick<TossChart, 'base' | 'baseDay'> => {
      const b = daily[daily.length - 1 - n];
      return b ? { base: b.close, baseDay: ymdKeyOf(b.time * 1000 + 12 * HOUR) } : { base: offerOf(target) ?? daily[0]?.open ?? null, baseDay: null };
    };
    if (range === 'pre' || range === '1d' || range === '1w') {
      const tagged = this.intradayUtc(target, now).map((b) => ({ b, s: sessionAt(b.time * 1000) }));
      const closeBefore = (day: string) => {
        const t = dayTime(day);
        for (let k = daily.length - 1; k >= 0; k--) if (daily[k].time < t) return { close: daily[k].close, day: ymdKeyOf(daily[k].time * 1000 + 12 * HOUR) };
        // 상장 첫날은 공모가와 견준다
        const offer = offerOf(target) ?? this.state.ipo?.[target]?.offer;
        return offer !== undefined && (target in ETF_INDEX ? now >= ETF_LAUNCH : listedAt(target, now)) ? { close: offer, day: null } : null;
      };
      if (range === '1w') {
        const days: string[] = [];
        for (const x of tagged) if (x.s.session === 'regular' && x.s.tradingDay && days[days.length - 1] !== x.s.tradingDay) days.push(x.s.tradingDay);
        const keep = new Set(days.slice(-5));
        const bars = aggregateMinutes(
          tagged.filter((x) => x.s.session === 'regular' && keep.has(x.s.tradingDay!)).map((x) => x.b),
          30,
        );
        const splits = days.slice(-5).map((d) => ({ time: bars.find((b) => ymdKeyOf(b.time * 1000) === d)?.time ?? 0, label: d })).filter((x) => x.time);
        return { ...empty, ...back(5), bars, splits, day: days[days.length - 1] ?? null };
      }
      const want = range === 'pre' ? (s: Session) => s === 'day' || s === 'pre' : (s: Session) => s === 'regular';
      let day: string | null = null;
      // 지금 그 세션이면 오늘, 아니면 가장 최근 것
      if (want(cur.session)) day = cur.tradingDay;
      else for (let k = tagged.length - 1; k >= 0; k--) if (want(tagged[k].s.session)) {
        day = tagged[k].s.tradingDay;
        break;
      }
      if (!day) {
        if (range === 'pre' && cur.session !== 'closed') day = cur.tradingDay;
        if (!day) return empty;
      }
      const mine = tagged.filter((x) => x.s.tradingDay === day && want(x.s.session));
      const bars = mine.map((x) => x.b);
      let window: [number, number] | null = null;
      const splits: TossChart['splits'] = [];
      const preStart = etToUtc(parseYmd(day), 4 * 60);
      if (range === 'pre') {
        const dayStart = sessionAt(preStart - 60_000);
        const start = dayStart.session === 'day' && dayStart.tradingDay === day ? dayStart.start : preStart;
        window = [start / 1000, (preStart + 330 * 60_000) / 1000];
        if (start < preStart) splits.push({ time: start / 1000, label: '데이마켓' }, { time: preStart / 1000, label: '프리마켓' });
      } else {
        const reg = sessionAt(preStart + 330 * 60_000);
        window = [reg.start / 1000, reg.end / 1000];
      }
      const before = closeBefore(day);
      return { range, bars, prevClose: before?.close ?? null, base: before?.close ?? null, baseDay: before?.day ?? null, window, splits, day };
    }
    let bars: ChartBar[];
    let months: ChartBar[] | undefined;
    let base = back(63);
    if (range === '3m') bars = daily.slice(-63);
    else if (range === '1y') {
      bars = daily.slice(-250);
      base = back(250);
    } else if (range === '5y') {
      bars = aggregateWeekly(daily).slice(-261);
      const from = bars[0]?.time ?? 0;
      const within = daily.filter((b) => b.time >= from);
      months = aggregateMonthly(within);
      base = back(within.length);
    } else {
      bars = aggregateMonthly(daily);
      base = back(daily.length);
    }
    return { ...empty, ...base, bars, months, day: this.state.tradingDay };
  }

  private historyMarkers(target: string, tf: Timeframe): ChartMarker[] {
    const out: ChartMarker[] = [];
    for (const e of this.history.events) {
      if (target !== 'INDEX' && !e.tickers.includes(target) && listingOf(target)?.transfer?.past[e.id] === undefined && e.grade !== 'S') continue;
      if (target === 'INDEX' && e.grade === 'B') continue;
      let t = dayTime(e.day);
      if (tf === '1w') t = weekStart(t);
      out.push({ time: t, title: e.title, text: e.summary, grade: e.grade });
    }
    for (const n of this.news) {
      if (n.importance < 3 || (n.category !== 'arc' && n.category !== 'commodity')) continue;
      if (target !== 'INDEX' && !n.tickers.includes(target) && !(n.impact[target] !== undefined)) continue;
      const et = etWall(n.time);
      let t = Date.UTC(et.y, et.m - 1, et.d) / 1000;
      if (tf === '1w') t = weekStart(t);
      out.push({ time: t, title: n.headline, text: n.body, grade: 'A' });
    }
    out.sort((a, b) => a.time - b.time);
    return out;
  }

  private dailyBars(target: string, now: number): ChartBar[] {
    const h = this.history;
    const out: ChartBar[] = [];
    const pushHist = (o: Float32Array, hi: Float32Array, lo: Float32Array, c: Float32Array, v: Float32Array, first: number) => {
      for (let d = first; d < h.days.length; d++) out.push({ time: dayTime(h.days[d]), open: o[d], high: hi[d], low: lo[d], close: c[d], volume: v[d] });
    };
    const pushLive = (bars: DailyBar[]) => bars.forEach((b) => out.push({ time: dayTime(b.day), open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v }));
    if (target in ETF_INDEX) pushLive(this.etf().daily(target));
    else if (target === 'INDEX') {
      const s = h.index;
      pushHist(s.open, s.high, s.low, s.close, s.volume, 0);
      pushLive(this.daily.index);
    } else if (target === 'VIB' || target === 'UNO') {
      const arr = target === 'VIB' ? h.vib : h.uno;
      for (let d = 0; d < h.days.length; d++) if (arr[d] > 0) out.push({ time: dayTime(h.days[d]), open: arr[d], high: arr[d], low: arr[d], close: arr[d], volume: 0 });
      for (const [day, v] of target === 'VIB' ? this.daily.vib : this.daily.uno) out.push({ time: dayTime(day), open: v, high: v, low: v, close: v, volume: 0 });
      const p = target === 'VIB' ? this.state.vib.display : this.state.uno.display;
      out.push({ time: dayTime(sessionAt(now).tradingDay ?? ymdKeyOf(now)), open: p, high: p, low: p, close: p, volume: 0 });
      return dedupe(out);
    } else {
      const i = TICKER_INDEX[target];
      const s = h.stocks[i];
      pushHist(s.open, s.high, s.low, s.close, s.volume, s.first);
      pushLive(this.liveDaily(i));
    }
    // 오늘 (진행 중인 거래일). 정규장이 열리면 정규장 봉으로만 만든다
    const snap = this.snapshot(now);
    const day = this.state.tradingDay;
    const lastDay = out.length ? out[out.length - 1].time : 0;
    if (day && dayTime(day) > lastDay && snap.session !== 'closed' && !(offerOf(target) !== undefined && now < ETF_LAUNCH)) {
      const q = target === 'INDEX' ? null : target in ETF_INDEX ? snap.etfs[ETF_INDEX[target]] : snap.quotes[TICKER_INDEX[target]];
      const today = q
        ? { time: dayTime(day), open: q.open, high: q.high, low: q.low, close: q.price, volume: q.volume }
        : { time: dayTime(day), open: this.state.index.dayOpen, high: snap.index.high, low: snap.index.low, close: snap.index.level, volume: 0 };
      if (snap.session === 'regular') {
        const start = regularStart(day) / 1000;
        const bars = this.intradayUtc(target, now).filter((b) => b.time >= start);
        if (bars.length) {
          today.open = bars[0].open;
          today.high = Math.max(...bars.map((b) => b.high));
          today.low = Math.min(...bars.map((b) => b.low));
        }
      }
      out.push(today);
    }
    return out;
  }

  private intradayBars(target: string, now: number): ChartBar[] {
    return this.intradayUtc(target, now).map((b) => ({ ...b, time: b.time + KST / 1000 }));
  }

  /** 5분봉 (시각 = UTC 초, 진행 중인 봉 포함) */
  private intradayUtc(target: string, now: number): ChartBar[] {
    const out: ChartBar[] = [];
    const cut = now - KEEP_5M;
    if (target === 'VIB' || target === 'UNO') {
      for (const [t, v] of target === 'VIB' ? this.bars5.vib : this.bars5.uno) if (t >= cut) out.push({ time: t / 1000, open: v, high: v, low: v, close: v, volume: 0 });
      return out;
    }
    if (target in ETF_INDEX) {
      const desk = this.etf();
      const bars = desk.intraday(target, this.etfBars(cut, now));
      const k = this.tickIndex(now);
      if (this.current?.ticks && k >= 0) bars.push(...desk.intraday(target, this.etfBars(0, now, k), bars.at(-1)));
      return bars.map((b) => ({ time: b.t / 1000, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v }));
    }
    const src = target === 'INDEX' ? this.bars5.index : this.bars5.stocks[TICKER_INDEX[target]];
    for (const b of src) if (b.t >= cut) out.push({ time: b.t / 1000, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v });
    const c = this.current;
    const k = this.tickIndex(now);
    if (c && c.ticks && k >= 0) {
      if (target === 'INDEX' && c.indexTicks) {
        const arr = Array.from(c.indexTicks.subarray(0, k + 1));
        out.push({ time: c.start / 1000, open: arr[0], high: Math.max(...arr), low: Math.min(...arr), close: arr[k], volume: 0 });
      } else if (target !== 'INDEX') {
        const i = TICKER_INDEX[target];
        const arr = Array.from(c.ticks[i].subarray(0, k + 1));
        out.push({ time: c.start / 1000, open: arr[0], high: Math.max(...arr), low: Math.min(...arr), close: arr[k], volume: Math.round((c.ohlc[i].v * (k + 1)) / TICKS_PER_BAR) });
      }
    }
    return out;
  }

  // ── 부재 요약 ──
  private captureForAway() {
    return {
      from: barStart(this.state.bar),
      index: this.state.index.level,
      vib: this.state.vib.display,
      uno: this.state.uno.display,
      prices: this.state.stocks.map((s) => s.display),
      fills: this.account.fills.length ? this.account.fills[0].id : null,
      news: this.news.length ? this.news[0].id : null,
    };
  }

  private buildAway(b: ReturnType<Engine['captureForAway']>, now: number, lightBars: number): AwaySummary {
    const fillsSince: Fill[] = [];
    for (const f of this.account.fills) {
      if (f.id === b.fills) break;
      fillsSince.push(f);
    }
    const newsSince = [...this.pendingNews.filter((n) => n.time <= now), ...this.news].filter((n) => n.time >= b.from && n.importance >= 2 && n.category !== 'market');
    newsSince.sort((x, y) => y.importance - x.importance || y.time - x.time);
    return {
      from: b.from,
      to: now,
      indexFrom: b.index,
      indexTo: this.state.index.level,
      vib: [b.vib, this.state.vib.display],
      uno: [b.uno, this.state.uno.display],
      news: newsSince.slice(0, 12),
      holdings: Object.entries(this.account.positions).map(([t, p]) => ({ ticker: t, qty: p.qty, from: b.prices[TICKER_INDEX[t]] ?? this.state.ipo?.[t]?.open ?? 0, to: this.state.stocks[TICKER_INDEX[t]].display })),
      fills: fillsSince.slice(0, 20),
      lightDays: Math.round((lightBars * BAR_MS) / DAY),
    };
  }

  // ── 저장 ──
  async save(): Promise<void> {
    const cut = barStart(this.state.bar) - KEEP_5M;
    this.bars5.stocks = this.bars5.stocks.map((arr) => trimFront(arr, (b) => b.t >= cut));
    this.bars5.index = trimFront(this.bars5.index, (b) => b.t >= cut);
    this.bars5.vib = trimFront(this.bars5.vib, (b) => b[0] >= cut);
    this.bars5.uno = trimFront(this.bars5.uno, (b) => b[0] >= cut);
    if (this.bars5.fut) this.bars5.fut = trimFront(this.bars5.fut, (b) => b[0] >= cut);
    // 현재 바는 시작 상태로 저장한다. 다시 열면 그 바를 같은 결과로 다시 계산하고,
    // 이미 처리한 틱(processedUntil)까지는 주문을 다시 처리하지 않는다.
    const curStart = this.current ? this.current.start : Infinity;
    await Promise.all([
      this.kv.set('meta', this.meta),
      this.kv.set('state', this.current && this.baseState ? this.baseState : this.state),
      this.kv.set('account', this.account),
      this.kv.set('bars5', this.bars5),
      this.kv.set('daily', this.daily),
      this.saveNews(curStart),
      this.kv.set('posts', this.posts.filter((p) => p.time < curStart).slice(0, POSTS_KEEP)),
      this.briefsDirty ? this.kv.set('briefs', this.briefs).then(() => void (this.briefsDirty = false)) : Promise.resolve(),
    ]);
    this.dirty = false;
  }

  /** 기사는 달마다 따로 저장하고, 기사 수가 바뀐 달만 다시 쓴다 */
  private async saveNews(curStart: number): Promise<void> {
    const months = new Map<string, NewsItem[]>();
    for (const n of this.news) {
      if (n.time >= curStart) continue;
      const m = newsMonth(n.time);
      let arr = months.get(m);
      if (!arr) months.set(m, (arr = []));
      arr.push(n);
    }
    const writes: Promise<void>[] = [];
    const counts: Record<string, number> = {};
    for (const [m, arr] of months) {
      counts[m] = arr.length;
      if (this.savedMonths[m] !== arr.length) writes.push(this.kv.set(`news:${m}`, arr));
    }
    await Promise.all(writes);
    await this.kv.set('newsMonths', Object.keys(counts).sort());
    // 예전 방식(최근 3000건 한 덩어리)은 옮겼으니 비운다
    if (this.legacyNews) {
      await this.kv.set('news', []);
      this.legacyNews = false;
    }
    this.savedMonths = counts;
  }

  /** 뉴스 탭: 보관한 모든 기사에서 찾기 (최신 먼저, sort=impact면 영향 큰 순) */
  newsPage(qy: NewsQuery, now: number): NewsPage {
    const level = qy.level ?? 'all';
    const q = qy.q?.trim().toLowerCase() ?? '';
    const limit = qy.limit ?? 60;
    const items: NewsItem[] = [];
    let total = 0;
    for (const n of this.news) {
      if (n.time > now) continue;
      if (qy.since != null && n.time < qy.since) break;
      // 사회 기사는 시세를 움직이지 않으므로 그 분류만 볼 때는 다 보여 준다
      if (level === 'major' ? qy.category !== 'society' && !isMajorNews(n) : level === 'breaking' && n.importance < 3) continue;
      if (qy.category && n.category !== qy.category) continue;
      if (qy.ticker && !n.tickers.includes(qy.ticker) && !(qy.ticker in n.impact) && n.ipo !== qy.ticker) continue;
      if (q && !n.headline.toLowerCase().includes(q) && !n.body.toLowerCase().includes(q) && !n.source.toLowerCase().includes(q)) continue;
      total++;
      if (qy.sort === 'impact' || items.length < limit) items.push(n);
    }
    if (qy.sort === 'impact') {
      items.sort((a, b) => newsMagnitude(b) - newsMagnitude(a) || b.time - a.time);
      items.length = Math.min(items.length, limit);
    }
    const last = this.news[this.news.length - 1];
    return { items, total, more: items.length < total, stored: this.news.length, since: last ? last.time : null };
  }

  needsSave(): boolean {
    return this.dirty;
  }

  /** 종목별 기사·글 (보관 전체에서 찾는다) */
  feed(ticker: string | null, limit = 200): { news: NewsItem[]; posts: Post[] } {
    const news = ticker ? this.news.filter((n) => n.tickers.includes(ticker) || ticker in n.impact) : this.news;
    const posts = ticker ? this.posts.filter((p) => p.ticker === ticker) : this.posts;
    return { news: news.slice(0, limit), posts: posts.slice(0, limit) };
  }

  /** 실적 발표·어닝콜과 주주총회 기사 전부 */
  earnNews(): NewsItem[] {
    return this.news.filter((n) => n.eventId?.startsWith('earn-') || n.agm);
  }

  /** 보관 현황 */
  storedCounts(): { news: number; posts: number; since: number | null } {
    const last = this.news[this.news.length - 1];
    return { news: this.news.length, posts: this.posts.length, since: last ? last.time : null };
  }

  async saveAccount(): Promise<void> {
    await this.kv.set('account', this.account);
  }
}

function emptyBars5(): Bars5 {
  return { stocks: ALL_COMPANIES.map(() => []), index: [], vib: [], uno: [], fut: [] };
}

function emptyDaily(): Daily {
  return { stocks: ALL_COMPANIES.map(() => []), index: [], vib: [], uno: [], fut: [] };
}

function trimFront<T>(arr: T[], keep: (x: T) => boolean): T[] {
  let i = 0;
  while (i < arr.length && !keep(arr[i])) i++;
  return i === 0 ? arr : arr.slice(i);
}

export function dayTime(day: string): number {
  const { y, m, d } = parseYmd(day);
  return Date.UTC(y, m - 1, d) / 1000;
}

function ymdKeyOf(t: number): string {
  const et = etWall(t);
  return ymdKey({ y: et.y, m: et.m, d: et.d });
}

function weekStart(t: number): number {
  const d = new Date(t * 1000);
  const dow = (d.getUTCDay() + 6) % 7;
  return t - dow * 86400;
}

function regularStart(day: string): number {
  return etToUtc(parseYmd(day), REG_OPEN_MIN);
}

/** 그날 정규장 5분봉의 시가·고가·저가. 개장 봉부터 남아 있지 않으면 null */
function regularOhl(bars: Bar[], day: string): Pick<Bar, 'o' | 'h' | 'l'> | null {
  const start = regularStart(day);
  const end = etToUtc(parseYmd(day), regularCloseMin(parseYmd(day)));
  let k = bars.length;
  while (k > 0 && bars[k - 1].t >= start) k--;
  if (bars[k]?.t !== start) return null;
  const { o } = bars[k];
  let { h, l } = bars[k];
  for (; k < bars.length && bars[k].t < end; k++) {
    h = Math.max(h, bars[k].h);
    l = Math.min(l, bars[k].l);
  }
  return { o, h, l };
}

function aggregateWeekly(bars: ChartBar[]): ChartBar[] {
  const out: ChartBar[] = [];
  for (const b of bars) {
    const w = weekStart(b.time);
    const last = out[out.length - 1];
    if (last && last.time === w) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
    } else out.push({ ...b, time: w });
  }
  return out;
}

function aggregateMinutes(bars: ChartBar[], minutes: number): ChartBar[] {
  const out: ChartBar[] = [];
  const step = minutes * 60;
  let lastKey = NaN;
  for (const b of bars) {
    // 정규장은 :30에 열리므로 세션 시작 기준이 아니라 30분 격자에 맞춘다
    const key = Math.floor(b.time / step);
    const last = out[out.length - 1];
    if (last && key === lastKey) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
    } else {
      out.push({ ...b, time: key * step });
      lastKey = key;
    }
  }
  return out;
}

function aggregateMonthly(bars: ChartBar[]): ChartBar[] {
  const out: ChartBar[] = [];
  let lastKey = '';
  for (const b of bars) {
    const d = new Date(b.time * 1000);
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
    const last = out[out.length - 1];
    if (last && key === lastKey) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
    } else {
      out.push({ ...b, time: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000 });
      lastKey = key;
    }
  }
  return out;
}

function aggregateHourly(bars: ChartBar[]): ChartBar[] {
  const out: ChartBar[] = [];
  for (const b of bars) {
    const h = Math.floor(b.time / 3600) * 3600;
    const last = out[out.length - 1];
    if (last && last.time === h) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
    } else out.push({ ...b, time: h });
  }
  return out;
}

function dedupe(bars: ChartBar[]): ChartBar[] {
  const out: ChartBar[] = [];
  for (const b of bars) {
    if (out.length && out[out.length - 1].time >= b.time) out[out.length - 1] = { ...b, time: out[out.length - 1].time };
    else out.push(b);
  }
  return out;
}
