import type { EtfTally } from './etfNews';
import type { Session } from './calendar';
import type { IndexState } from './indexCalc';
import type { PresidentState } from './president';
import type { SideArcState } from './sideArcs';
import type { FutState } from './futures';
import type { OptState } from './options';
import type { IpoRec } from './ipo';
import type { CmShockState } from './commodityShock';

export type RegimeKind = 'bull' | 'normal' | 'correction' | 'crisis';

export interface StockState {
  /** 참 로그 가격 (마지막 바 끝) */
  lnP: number;
  /** 적정가치 로그 */
  lnV: number;
  /** 뉴스 커널 누적: 정규장에서 이미 반영된 몫 / 아직 정규장을 못 거친 몫 / 지금까지 가격에 들어간 몫 */
  newsSettled: number;
  newsFresh: number;
  newsApplied: number;
  /** 화면 가격 (정지 중이면 얼어 있음) */
  display: number;
  /** 직전 정규장 종가 */
  prevClose: number;
  dayOpen: number;
  dayHigh: number;
  dayLow: number;
  dayVolume: number;
  dayValue: number;
  /** LULD 기준 (직전 5분 평균가) */
  refAvg: number;
  haltUntil: number;
  haltReason: string;
  /** 밴드 밖에 머문 초 */
  luldOut: number;
  /** 당일 등락 알림 단계 (시황 뉴스 중복 방지) */
  moveFlag: number;
  /** 가장 최근 직접 뉴스 제목 (시황 설명용) */
  lastHeadline: string;
  /** 이 회사를 직접 다룬 마지막 소식 (급등락 기사에서 까닭으로 든다) */
  lastCause?: { headline: string; time: number; dir: 1 | -1 };
  /** 경쟁사 소식이나 뜻밖의 해석으로 움직였을 때 급등락 기사에 쓸 까닭 */
  echo?: { text: string; time: number; dir: 1 | -1 };
  /** 로그 종가의 이동평균 (약 10거래일). 소식 전에 이미 얼마나 움직였는지 볼 때 쓴다 */
  lnAvg?: number;
  /** 거래량 열기: 뉴스·실적 같은 사건이 생기면 올라가고 장중에 식는다 (거래량 배수 = 1 + 열기) */
  volHeat?: number;
  /** 실적 뒤 며칠 동안 커지는 고유 변동성 (노이즈 배수 = 1 + 값) */
  earnVol?: number;
}

export interface CommodityState {
  /** 균형가 기준 */
  lnRef: number;
  lnD: number;
  lnS: number;
  x: number;
  volMul: number;
  display: number;
  prevClose: number;
  /** 그 앞 거래 시간의 종가. 거래가 쉬는 동안 마지막 등락을 보여 줄 때 쓴다 */
  priorClose?: number;
  /** 하루 시작가 (뉴욕 18:00 기준) */
  dayOpen: number;
}

export interface Impulse {
  /** 종목 번호, 또는 -1 = VIB, -2 = UNO, -3 = 원유, -7 = 국채 2년물, -8 = 국채 10년물 */
  target: number;
  A: number;
  J: number;
  tau: number;
  R: number;
  tauR: number;
  t0: number;
}

export type ArcStage = '휴면' | '전조' | '발화' | '확산' | '정점' | '결말';

export interface ArcState {
  stage: ArcStage;
  stageStart: number;
  stageEnd: number;
  /** 결말 분기 (정점 진입 때 뽑음) */
  branch: 'A' | 'B' | 'C' | null;
  /** 지난 결말 기록 */
  history: { branch: 'A' | 'B' | 'C'; time: number }[];
  /** 단계별 기사 묶음 진행 */
  bundleSent: number;
  cycle: number;
}

export interface Schedule {
  nextCargo: number;
  cargoSeq: number;
  /** 다음 와칸다 회의 시각과 컨센서스 */
  wakandaAt: number;
  wakandaConsensus: number | null;
  wakandaRumors: number;
  wakandaPrePriced: number;
  /** 다음 RDA 생산 가이던스 */
  rdaGuidanceAt: number;
  /** 연합준비은행 기준금리 (%) */
  policyRate?: number;
  /** 다음 금리 결정 컨센서스 (예고 기사 때 정함) */
  rateConsensus?: { id: string; move: number } | null;
}

/** 진행 중인 뉴스 줄거리 (stories/) */
export interface Story {
  id: string;
  scope: 'company' | 'sector' | 'vib' | 'uno' | 'event';
  /** 줄거리 이름 */
  key: string;
  ticker?: string;
  sector?: string;
  /** 지금까지 고른 갈래. 마지막이 다음에 나올 기사 */
  path: number[];
  /** 다음 기사가 몇 번째 후속인가, 나올 시각 */
  n: number;
  at: number;
  /** 다음 기사가 임시 주주총회 결과인가 (egm.ts). at이 총회 시각 */
  egm?: { id: string; why: EgmWhy; items: string[]; called: number; told?: boolean };
  /** 첫 기사와 앞 기사 시각 */
  t0: number;
  last: number;
  /** 후속기사 충격의 기준 크기 (로그) */
  size: number;
  v: Record<string, string>;
  /** 앞 기사를 시장이 어떻게 읽었나. 후속기사도 대체로 같은 눈으로 읽힌다 */
  read?: ReadKind;
  /** 소문이었으면 먼저 나올 부인·확인 공시 */
  check?: { headline: string; A: number; deny: boolean };
}

/**
 * 시장이 소식을 읽는 방식 (reading.ts).
 * shift 고객이 경쟁사로 옮겨 간다 · spread 업계 전체의 일이다 · stale 이미 반영됐다 · over 과하게 반응한다 · split 해석이 갈린다
 * flip 나쁜 지표를 금리 인하로 읽는다 (또는 그 반대) · plain 있는 그대로
 */
export type ReadKind = 'shift' | 'spread' | 'stale' | 'over' | 'split' | 'flip' | 'plain';

export interface NewsRead {
  k: ReadKind;
  /** 소식 자체의 방향. 주가 방향과 다를 수 있다 */
  s: 1 | -1;
  /** 함께 움직인 경쟁사 (크게 움직이는 순서)와 부딪치는 시장 */
  rivals?: string[];
  field?: string;
  /** 해석 시황 기사: 바탕이 된 이야기, 커뮤니티 사안, 사안을 부르는 말 */
  of?: string;
  kind?: string;
  what?: string;
}

/** 나온 소식의 해석을 지켜보는 기록. 주가가 실제로 그렇게 움직였을 때만 시황 기사가 나온다 */
export interface ReadWatch {
  /** 바탕이 된 기사 제목·이야기 */
  headline: string;
  of: string;
  time: number;
  /** 시장 전체 소식이면 비운다 */
  ticker?: string;
  k: ReadKind;
  s: 1 | -1;
  field: string;
  what: string;
  /** 경쟁사와 받은 충격 */
  rivals: [string, number][];
  /** 기준 로그 가격 (주인공, 경쟁사 순서). 시장 전체 소식이면 지수 */
  p0: number[];
  /** 그 뒤 주인공의 가장 높고 낮은 로그 가격 */
  hi: number;
  lo: number;
  /** 지켜본 장중 바 수 */
  n: number;
  /** 해석이 바뀌어 다시 보는 중인가, 그 시작 시각 */
  again?: number;
  /** 첫 시황 기사 때 주인공의 움직임 */
  move?: number;
}

/** 최고가를 새로 쓴 뒤의 행진 (records.ts) */
export interface RecordRun {
  /** 사상 최고가 / 52주 신고가 / 상장한 지 1년이 안 된 회사의 상장 후 최고가 */
  kind: 'ath' | 'year' | 'ipo';
  /** 돌파한 거래일 */
  day: string;
  /** 종전 최고 종가와 그날 */
  old: number;
  oldDay: string;
  /** 이번 행진의 최고 종가 */
  hi: number;
  hiDay: string;
  /** 최고가를 고쳐 쓴 횟수, 돌파 뒤 지난 거래일 */
  cnt: number;
  days: number;
  /** 이미 낸 기사 */
  done: string[];
}

export interface RecordState {
  /** 최근 52주와 전체 기간의 최고 종가 */
  top: number;
  topDay: string;
  ath: number;
  athDay: string;
  run?: RecordRun;
  /** 막 되밀린 행진 */
  lost?: RecordRun;
  /** 돌파의 열기 (0~1). 거래량·출렁임을 키운다 */
  glow?: number;
  /** 턱밑 기사를 낸 거래일 */
  near?: string;
  /** 오늘 장중에 종전 최고 종가를 넘었나, 그때의 최고가와 날(에폭 일) */
  peek?: boolean;
  peekTop?: number;
  peekAt?: number;
}

export interface CircuitState {
  day: string | null;
  level: number;
  haltUntil: number;
  closedForDay: boolean;
}

export interface MarketState {
  version: number;
  seed: number;
  /** 다음에 계산할 바 번호. 상태는 이 바의 시작 시점 */
  bar: number;
  regime: { kind: RegimeKind; endBar: number };
  marketVol: number;
  stocks: StockState[];
  vib: CommodityState;
  uno: CommodityState;
  /** 주식이 마지막으로 열렸던 바의 원자재 로그 가격 */
  lastOpenLnVib: number;
  lastOpenLnUno: number;
  /** 이번 바에 새로 나온 충격 (다음 바 전에 pending으로 합쳐진다) */
  impulses: Impulse[];
  /**
   * 아직 덜 반영된 충격의 합. 키 = "대상|시상수(ms)".
   * 같은 시상수의 지수 감쇠는 하나로 합칠 수 있어서, 충격 수천 개를 수백 개 칸으로 줄인다.
   */
  pending: Record<string, number>;
  /** 최근 일상 기사 틀 → 마지막으로 쓴 시각 (같은 기사가 되풀이되지 않게) */
  recentHeads?: Record<string, number>;
  index: {
    calc: IndexState;
    level: number;
    prevClose: number;
    dayOpen: number;
    dayHigh: number;
    dayLow: number;
  };
  cb: CircuitState;
  tradingDay: string | null;
  lastSession: Session;
  pandora: ArcState;
  /** 세계 사건 진행 상태 (world/). 판도라 분쟁만 pandora에 따로 있다 */
  sideArcs?: Record<string, SideArcState>;
  /** sideArcs 형식 번호. 2가 아니면 예전 사건(클론 전쟁·와칸다)만 있던 상태 */
  arcsV?: number;
  schedule: Schedule;
  /** 진행 중인 뉴스 줄거리 */
  stories?: Story[];
  /** 해석을 지켜보는 소식 */
  reads?: ReadWatch[];
  /** 종목별 최고가 기록과 예약한 신고가 기사 (records.ts) */
  records?: RecordState[];
  recQueue?: { at: number; tickers: string[]; headline: string; body: string; importance: 1 | 2; story?: { id: string; n: number; kind: string }; v?: Record<string, string> }[];
  /** 쉬는 날 낼 신고가 뒤돌아보기 기사. day = 돌파한 날 */
  recLater?: { i: number; note: 'hold' | 'month'; day: string }[];
  /** 이번 분기 13F 기사 계획 (filingNews.ts) */
  filings?: { q: number; items: FilingItem[]; done: FilingItem[]; wrapAt: number; talk?: { until: number; v: Record<string, string> } };
  /** ETF 거래대금 합계와 마감 전 매매 (etfNews.ts). 출시 전에는 없다 */
  etf?: EtfTally;
  /** 이미 쓴 ETF 이야기 글. 다 쓸 때까지 같은 글을 다시 쓰지 않는다 */
  recentEtfKeys?: number[];
  /** 새로 뽑힌 임원 ("티커|직책" → 이름) */
  execs?: Record<string, string>;
  /** NUCA 대통령 브리짓 스트랜드 (표결·감사·테러 대응 등 진행 중인 일, 지지율) */
  president?: PresidentState;
  /** 지수 선물·원자재 선물·기준금리 기록 */
  futures?: FutState;
  /** 개별 종목 옵션 (미결제약정·거래량·딜러 감마) */
  options?: OptState;
  /** 원자재 스트레스·큰 원유 사건 후속 기사 */
  cmShock?: CmShockState;
  /** 발표한 분기 실적 (최근 5분기), 다음 분기 가이던스 중간값, 가장 최근 발표 */
  earnHist?: Record<string, EarnFig[]>;
  earnGuide?: Record<string, { rev: number; eps: number }>;
  earnLast?: Record<string, EarnReport>;
  /** 예고 기사에 쓴 시장 예상. 발표 때 같은 숫자와 비교한다 */
  earnCons?: Record<string, { rev: number; eps: number }>;
  /** 신규 상장 진행 기록 (티커 → 기록) */
  ipo?: Record<string, IpoRec>;
  /** 회사별 이슈 장부 (ledger.ts): 티커 → 있었던 일, 원자재 시세 비교 기준 [비브라늄, 언옵테늄] */
  ledger?: { by: Record<string, Issue[]>; cm0: [number, number]; cm: Record<string, [number, number]> };
  newsSeq: number;
  postSeq: number;
  /** 최근 NUX Space 글 문장 해시 (같은 글이 또 올라오지 않게) */
  recentPostKeys?: number[];
  /** 최근 NUX Space 댓글 키 (다른 글에 같은 댓글이 겹치지 않게) */
  recentCommentKeys?: number[];
  /** 커뮤니티에 마지막으로 글이 올라온 시각 */
  lastPostAt?: number;
  /** 쉬는 날 이야기 글 키. 주말마다 같은 글이 나오지 않게 몇 주 치를 따로 기억한다 */
  recentRestKeys?: number[];
  /** 이슈(기사 id)·종목별로 올라온 글 수 */
  talkTally?: [string, number][];
}

/** 13F에서 고른 기사 하나 */
export interface FilingItem {
  at: number;
  /** 기관 key */
  inst: string;
  ticker: string;
  headline: string;
  body: string;
  /** 주가 충격 (로그) */
  A: number;
  /** 커뮤니티 사안 */
  kind: string;
  s: 1 | -1;
  v: Record<string, string>;
}

/** 한 분기 숫자. 금액은 억 NUD, 비율은 % */
export interface EarnFig {
  /** 분기 (예: 'RE26 4Q') */
  q: string;
  rev: number;
  eps: number;
  op: number;
  opex: number;
  gm: number;
  /** 영업현금흐름 */
  ocf: number;
  /** 설비투자 */
  capex: number;
  /** 핵심 지표 (data/earningsStyle.ts kpis 순서) */
  k: number[];
}

export interface EarnSeg {
  name: string;
  rev: number;
  yoy: number;
  cons: number;
}

/** 회사에 있었던 일 하나. 후속기사까지 묶는다 (ledger.ts) */
export interface Issue {
  /** 줄거리 id 또는 기사 id */
  id: string;
  /** 마지막 기사 id */
  nid: string;
  t0: number;
  last: number;
  /** 첫 제목과 마지막 후속기사 제목 */
  h: string;
  h2?: string;
  /** 첫 기사와 마지막 기사의 사안 (talk/kinds.ts) */
  k: string;
  k2?: string;
  s0: 1 | -1;
  s: 1 | -1 | 0;
  /** 소식 방향으로 더한 주가 충격 % */
  A: number;
  n: number;
  /** 기사에 나온 계약 금액 (억 NUD) */
  won?: number;
  /** 업종·원자재·정치처럼 여러 회사에 걸친 일 */
  wide?: boolean;
  rumor?: boolean;
}

/** 실적·주주총회에서 다룬 이슈 */
export interface EarnIssue {
  id: string;
  nid?: string;
  t0: number;
  last: number;
  h: string;
  h2?: string;
  /** 질문 주제 (data/issueTalk.ts) */
  k: string;
  /** up 잘 풀림, open 진행 중, down 나쁘게 끝남 */
  s: 'up' | 'open' | 'down';
  A: number;
  /** 발표하는 분기 안에 처음 나온 일인가 */
  inQ: boolean;
  open?: boolean;
  won?: number;
  fine?: boolean;
  /** 원자재 시세 변화 */
  cm?: boolean;
  /** cost 일회성 비용, gain 매출 증가, loss 매출 감소, next 다음 분기부터 */
  eff?: 'cost' | 'gain' | 'loss' | 'next';
  /** 금액 (억 NUD) */
  amt?: number;
}

/** 주주총회 한 건 (agm.ts) */
export type EgmWhy = 'merge' | 'shares' | 'purpose' | 'spin' | 'fight' | 'redo';
export interface AgmRecord {
  /** 임시 주주총회: 소집 까닭, 안건별 가결 여부, 소집을 알린 시각, 안건에 나오는 이름 */
  egm?: { why: EgmWhy; votes: [string, boolean][]; called: number; v: Record<string, string> };
  t: string;
  band: 'good' | 'mid' | 'bad';
  /** 기사 제목에 나온 결과 */
  phrase: string;
  issues: EarnIssue[];
}

/** 실적 발표 한 건 (src/engine/earningsReport.ts) */
export interface EarnReport {
  q: string;
  t: string;
  /** 발표 시각 */
  at?: number;
  /** 지난 발표 뒤 있었던 일 가운데 이번에 다루는 것, 그 일들이 서프라이즈를 미는 힘 [분기 숫자, 전망] */
  issues?: EarnIssue[];
  tilt?: [number, number];
  cur: EarnFig;
  /** 전년 동기 */
  yoy: EarnFig;
  /** 직전 분기 */
  prev: EarnFig;
  /** 시장 예상 */
  cons: EarnFig;
  segs: EarnSeg[];
  guide: { q: string; rev: [number, number]; eps: [number, number]; gm: number; consRev: number; consEps: number; consGm: number; /** 핵심 지표 시장 예상 */ k: number[] };
  /** 자사주 매입 한도 확대 (0이면 없음) */
  buyback: number;
  /** 이번 분기 자사주 매입 */
  bought: number;
  /** 분기 배당 [이번, 직전] (NUD). 배당이 없는 회사는 없다 */
  dps?: [number, number];
  /** 반기 배당 회사: 이번 발표에서 배당을 정했으면 pay, 아니면 skip */
  half?: 'pay' | 'skip';
  /** 특별배당 (주당 NUD) */
  special?: number;
  /** 이번 가이던스를 어떻게 냈나: wide 범위 확대, tight 범위 축소, withdraw 이번에는 안 냄, first 원래 안 내던 회사가 냄, extra 항목을 더 냄 */
  guideMode?: 'keep' | 'wide' | 'tight' | 'withdraw' | 'first' | 'extra';
  /** 배당 결정 (바뀐 게 없으면 keep, 중단이 이어지면 off) */
  div?: 'keep' | 'up' | 'cut' | 'stop' | 'off' | 'resume';
  /** 자사주 프로그램 상태 */
  program?: 'on' | 'new' | 'stop' | 'off' | 'resume';
  /** 구조조정: 인력 감축 %, 연 절감액 (억 NUD) */
  restructure?: { cut: number; save: number };
  /** 연간 설비투자 계획 변경 % */
  capexPlan?: number;
  /** 적자 회사: 보유 현금, 이번 분기 조달액, 지금 속도로 버틸 수 있는 달 수 (현금이 늘고 있으면 0) */
  cash?: { have: number; raised: number; months: number };
}

export interface NewsItem {
  id: string;
  time: number;
  category: 'company' | 'sector' | 'commodity' | 'macro' | 'arc' | 'market' | 'system' | 'politics';
  source: string;
  headline: string;
  body: string;
  tickers: string[];
  /** 종목별 기대 충격 % (화면 표시용) */
  impact: Record<string, number>;
  certainty: '공식' | '보도' | '루머';
  importance: 1 | 2 | 3;
  arc?: string;
  /** 세계 사건 기사의 커뮤니티 대본 이름 (talk/arcTalk.ts) */
  talk?: string;
  /** 신규 상장 기사: 상장하는 회사 티커 (상장 전에는 tickers가 비어 있다) */
  ipo?: string;
  /** NUX Calendar 일정과 연결 */
  eventId?: string;
  eventPhase?: 'preview' | 'result' | 'call' | 'transcript';
  /** 실적 발표 숫자 (결과·어닝콜 기사) */
  report?: EarnReport;
  /** 주주총회 결과 (결과 기사) */
  agm?: AgmRecord;
  /** 어닝콜 가이던스 뒤 첫 반응 방향이 뒤집혔나 (1 상승 전환, -1 하락 전환) */
  flip?: 1 | -1;
  /** 13F 기사의 기관 key. 'all'이면 분기 정리 기사 */
  inst?: string;
  /** 대통령 성명 원문 */
  post?: string;
  /** 시장의 해석 (시황 기사에는 그 기사가 다루는 해석) */
  read?: NewsRead;
  /** 주말·휴장일에만 나오는 기사의 종류 (커뮤니티 사안 이름, data/restNews.ts) */
  rest?: string;
  /** 이어지는 이야기: 같은 id끼리 한 줄거리. n = 몇 번째 기사(0은 첫 기사), s = 방향, kind = 커뮤니티 사안, v = 기사에 나온 임원 */
  story?: { id: string; n: number; s?: 1 | -1 | 0; kind?: string; v?: Record<string, string> };
}

export interface Comment {
  author: string;
  text: string;
  /** 달린 시각. 이 시각이 지나야 화면에 보인다 */
  time?: number;
  /** 답글이면 원 댓글의 순번 (comments 배열 번호) */
  replyTo?: number;
  /** 글쓴이가 단 답글 */
  op?: boolean;
  likes?: number;
}

export interface Post {
  id: string;
  time: number;
  /** 지난 거래일 베스트로 남긴 글 */
  best?: boolean;
  tag: '잡담' | '정보' | '인증' | '질문' | '뇌피셜' | '토론';
  author: string;
  fixed: boolean;
  text: string;
  ticker?: string;
  up: number;
  down: number;
  comments: Comment[];
  /** 숨겨진 사실 여부 (뇌피셜만) */
  truth?: boolean;
  /** 프로필 배지 (수익 상위·자산 규모) */
  badge?: string;
  /** 보유 인증: 이 종목 보유 수익률 (%) */
  hold?: number;
  /** 거래 인증 (토스식): 구매·판매·보유 내역 */
  proof?: TradeProof;
  /** 말투: 토스식 / 주식 갤러리식 */
  voice?: 'toss' | 'gall';
  /** 글의 편: 1 긍정, -1 부정, 0 중립·질문 */
  stance?: 1 | -1 | 0;
  /** 이 글이 얘기하는 기사 */
  news?: { id: string; headline: string };
}

export interface TradeProof {
  kind: 'buy' | 'sell' | 'hold';
  shares: number;
  /** 평균 매수가 */
  avg: number;
  /** 체결가(구매·판매) 또는 현재가(보유) */
  price: number;
  /** 손익 NUD (판매: 실현, 보유: 평가) */
  pnl?: number;
}

export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface DailyBar extends Bar {
  day: string;
}
