// 새해에 나오는 레버리지·테마 ETF 15종의 기사와 주가 영향. 지수·업종·배당·채권·원자재 ETF는 예전부터 있던 상품이다.
//  - 발표부터 출시 전날까지: 발표, 배수 상품과 보수, 위험 안내, 구성 종목, 쉬는 날 읽을거리, 출시 전날 안내
//  - 출시일부터: 개장, 첫날 결과, 첫 주 결과, 달마다 거래대금 정리, 첫 정기 변경
//  - 주가: 단일 종목 2배 상품의 기초 종목과 테마에 담길 작은 회사는 조금 더 움직인다.
//    출시한 뒤에는 배수 ETF가 정규장 마지막 30분에 그날 등락과 같은 방향으로 사고판다. 하루 거래대금에 견준 몫만큼만 움직이고 절반은 다음 날 되돌린다.
// 숫자는 모두 상품 목록(data/etfs.ts)과 그날의 거래대금에서 나온다. 화면의 ETF 거래대금과 같은 식이다.
import { BAR_MS, DAY, HOUR, MIN, etToUtc, etWall, isTradingDay, addDays, parseYmd, ymdKey, type SessionInfo } from './calendar';
import { ALL_COMPANIES, COMPANIES, N, TICKER_INDEX } from './data/companies';
import { ETFS, ETF_INDEX, isNew, type EtfDef } from './data/etfs';
import { shortName } from './data/nicknames';
import { ETF_ANNOUNCE, ETF_BASE_DAY, ETF_LAUNCH, etfDays, etfShare, etfSize, hedge } from './etfPlan';
import { listedBy } from './listings';
import type { StaticCtx } from './model';
import { emit, type EmitSpec, type NewsContext } from './news';
import { withJosa } from './talk/dsl';
import type { DailyBar, MarketState } from './types';

export const isEtfNews = (kind: string | undefined): boolean => !!kind?.startsWith('etf');

const REBALANCE = '2027-03-19';
const at = (day: string, h: number, m = 0) => etToUtc(parseYmd(day), h * 60 + m);
const nm = (t: string) => shortName(t, COMPANIES[TICKER_INDEX[t]]?.name ?? t);
const fee = (e: EtfDef) => `${(e.fee * 100).toFixed(2)}%`;
const money = (v: number) => (v >= 1e12 ? `${(v / 1e12).toFixed(1)}조 NUD` : `${Math.round(v / 1e8).toLocaleString('en-US')}억 NUD`);
const of = (issuer: string) => ETFS.filter((e) => e.issuer.startsWith(issuer));
const get = (t: string) => ETFS[ETF_INDEX[t]];

/** 배수 상품이 기초자산으로 담을 주식을 조금씩 사들인다는 기대 */
const ALL = (A: number) => Object.fromEntries(ALL_COMPANIES.map((c) => [c.ticker, A]));
/** 테마 ETF가 담을 회사 가운데 덩치에 견줘 들어올 돈이 많은 곳 */
const SMALL: Record<string, number> = { BALM: 0.012, ARQB: 0.012, VSKA: 0.01, VISK: 0.01, LUCH: 0.01, ORCA: 0.008, WYLT: 0.007, DPHI: 0.006, BRAY: 0.006, ANHM: 0.005, BRGS: 0.005 };
const FADE = { J: 0.4, tau: 2 * HOUR, R: 0.5, tauR: 4 * DAY };

interface Item extends Pick<EmitSpec, 'source' | 'headline' | 'body' | 'certainty' | 'importance'> {
  time: number;
  id: string;
  kind: string;
  push?: Record<string, number>;
  heat?: Record<string, number>;
}

const won = (t: string) => Math.round(1e6 * get(t).fee).toLocaleString('en-US');
const lead = (e: EtfDef) => (e.track.t === 'basket' && e.track.pick.by === 'theme' ? Object.entries(e.track.pick.names).filter(([t, w]) => w === 1 && listedBy(t, ETF_BASE_DAY)).map(([t]) => nm(t)) : []);

function plan(): Item[] {
  const fresh = ETFS.filter(isNew);
  const n = fresh.length;
  const olds = ETFS.length - n;
  const over = of('오버클럭');
  const works = of('테마');
  const market = '공식' as const;
  return [
    {
      time: ETF_ANNOUNCE, id: 'ann', kind: 'etfann', source: 'NACSQ 상장부', certainty: market, importance: 3,
      headline: `NACSQ, 새해 첫 거래일에 레버리지·테마 ETF ${n}종 출시`,
      body: [
        `NACSQ가 새해를 맞아 상장지수펀드(ETF) ${n}종을 새로 상장한다. 연합 증권거래위원회(NSEC)의 승인을 받았고, 뉴욕 시각 1월 4일 정규장 개장과 함께 한꺼번에 나온다.`,
        `지금까지 NACSQ에 있던 ETF ${olds}종은 지수, 업종, 배당, 채권, 원자재를 그대로 따라가는 상품이었다. 하루 등락의 배수로 움직이거나 거꾸로 움직이는 상품, 업종이 아니라 주제로 회사를 묶은 상품은 처음이다.`,
        `오버클럭 캐피털이 레버리지·인버스와 변동성 상품 ${over.length}종을, 테마 웍스가 테마 상품 ${works.length}종을 운용한다. 두 회사 모두 NACSQ에 처음 들어온다. 첫날은 정규장에서만 거래하고, 데이마켓과 프리마켓은 그다음 거래일부터 연다.`,
      ].join('\n'),
      push: ALL(0.0015),
    },
    {
      time: ETF_ANNOUNCE + 50 * MIN, id: 'fee', kind: 'etffee', source: '데일리 뷰글', certainty: market, importance: 2,
      headline: `새 ETF 보수 공개… NACL 연 ${fee(get('NACL'))}, NACQ의 ${Math.round(get('NACL').fee / get('NACQ').fee)}배`,
      body: [
        `새해에 나올 ETF의 보수가 공개됐다. NACSQ 3배 상품 NACL은 연 ${fee(get('NACL'))}다. 같은 지수를 1배로 따라가는 노바 인덱스의 NACQ는 연 ${fee(get('NACQ'))}다. 100만 NUD를 1년 맡기면 NACL은 ${won('NACL')} NUD, NACQ는 ${won('NACQ')} NUD를 뗀다.`,
        `한 종목만 따라가는 STRL과 CYDL이 연 ${fee(get('STRL'))}로 가장 높다. 테마 상품은 재건 인프라를 담는 RBLD가 연 ${fee(get('RBLD'))}로 가장 낮고, 외계 개척을 담는 XENO가 연 ${fee(get('XENO'))}로 가장 높다.`,
        '배수 상품은 보수 말고도 돈을 빌리는 이자가 가격에서 빠진다.',
      ].join('\n'),
    },
    {
      time: at(ETF_BASE_DAY, 10, 10), id: 'lev', kind: 'etflev', source: '브리지스 카이랄 속보', certainty: market, importance: 2,
      headline: '스타크·사이버다인 하루 등락 2배 ETF 나온다… 오버클럭 상품 공개',
      body: [
        `오버클럭 캐피털이 새해에 내놓을 ${over.length}종의 구조를 공개했다. NACSQ Composite 하루 등락의 2배와 3배, 반대로 움직이는 인버스와 3배 인버스가 있다.`,
        `한 회사만 따라가는 상품도 둘이다. STRL은 스타크 인더스트리, CYDL은 사이버다인의 하루 등락을 2배로 따라간다.`,
        '운용사는 정규장이 끝나기 전에 배수를 다시 맞추기 위해 그날 등락만큼 기초 종목이나 선물을 더 사거나 판다고 설명했다.',
      ].join('\n'),
      push: { STRK: 0.01, CYDY: 0.016 },
      heat: { STRK: 0.5, CYDY: 0.8 },
    },
    {
      time: at(ETF_BASE_DAY, 11, 40), id: 'warn', kind: 'etfwarn', source: 'NSEC', certainty: market, importance: 2,
      headline: 'NSEC "배수 ETF는 하루짜리 상품"… 위험 안내문 의무화',
      body: [
        'NSEC가 레버리지·인버스 ETF를 처음 사는 투자자에게 위험 안내문을 먼저 보여 주도록 했다. 배수는 하루 등락에만 맞춰지고, 이틀 이상 들고 있으면 지수 등락의 배수와 달라진다는 내용이다.',
        '안내문에는 보기도 실렸다. 지수가 100에서 10% 내렸다가 다시 100으로 돌아오면, 3배 상품은 100에서 70으로 내려간 뒤 93.3까지만 돌아온다.',
      ].join('\n'),
    },
    {
      time: at(ETF_BASE_DAY, 13, 50), id: 'theme', kind: 'etftheme', source: 'N54 뉴스', certainty: market, importance: 2,
      headline: '로봇부터 외계 개척까지… 테마웍스, 테마 ETF에 담을 회사 공개',
      body: [
        `테마 웍스가 테마 ETF ${works.length}종이 처음 담을 회사를 공개했다.`,
        ...works.filter((e) => lead(e).length).map((e) => `${e.name.replace('테마웍스 ', '')}(${e.ticker}): ${lead(e).join(', ')} 등`),
        '메가코프 TOP10은 시가총액 상위 10곳을 담는다. 새로 상장하는 회사는 석 달이 지난 뒤 정기 변경 때 넣을 수 있다.',
      ].join('\n'),
      push: SMALL,
    },
    {
      time: at('2027-01-01', 10), id: 'study', kind: 'etfstudy', source: 'N54 뉴스', certainty: '보도', importance: 2,
      headline: '[새해 투자 공부] NACL은 NACQ와 무엇이 다른가',
      body: [
        'NACQ는 NACSQ 상장사 전부를 비중대로 담는다. 4일에 나오는 NACL은 같은 지수를 하루 등락의 3배로 따라간다. 주식 대신 선물과 스왑을 쓰고, 날마다 배수를 새로 맞춘다.',
        '날마다 맞추기 때문에 결과가 단순한 3배와 달라진다. 지수가 이틀 연속 10%씩 오르면 지수는 21% 오르지만 3배 상품은 69% 오른다. 10% 올랐다가 10% 내리면 지수는 1%를 잃고 3배 상품은 9%를 잃는다.',
        '테마 ETF는 배수가 없다. 업종 ETF와 달리 분류가 다른 회사도 주제에 맞으면 함께 담는다. 로봇을 다루는 ROBX가 반도체 업종 회사와 제약 업종 회사를 같이 담는 식이다.',
      ].join('\n'),
    },
    {
      time: at('2027-01-03', 7), id: 'eve', kind: 'etfeve', source: 'NACSQ 상장부', certainty: market, importance: 2,
      headline: `새 ETF ${n}종 첫 거래 하루 앞으로… 한국 시각 4일 밤 11시 30분`,
      body: [
        `NACSQ가 레버리지·테마 ETF ${n}종의 기준가를 확정했다. 12월 31일 종가로 계산했고, 첫 거래는 뉴욕 시각 1월 4일 오전 9시 30분이다.`,
        `레버리지 NACU와 NACL은 ${get('NACL').price} NUD, 인버스 NACS와 NACD는 ${get('NACD').price} NUD, 테마 상품은 모두 ${get('ROBX').price} NUD에서 출발한다. 기준가는 출발점을 맞춘 숫자라서 낮다고 싼 상품은 아니다.`,
      ].join('\n'),
    },
    {
      time: ETF_LAUNCH, id: 'open', kind: 'etfday', source: 'NACSQ 상장부', certainty: market, importance: 3,
      headline: `레버리지·테마 ETF ${n}종 거래 시작… 새해 첫 거래일 열렸다`,
      body: [
        `새 ETF ${n}종이 정규장 개장과 함께 첫 거래를 시작했다. 이로써 NACSQ에서 거래되는 ETF는 ${ETFS.length}종이 됐다.`,
        'NACSQ Composite의 2배와 3배, 인버스와 3배 인버스, 기술주 3배, 스타크와 사이버다인 2배, 원자재 2배, 변동성, 테마 5종이다. 데이마켓과 프리마켓 거래는 다음 거래일부터 열린다.',
      ].join('\n'),
      push: { ...ALL(0.001), STRK: -0.005, CYDY: -0.008 },
      heat: { ...ALL(0.15), STRK: 0.6, CYDY: 0.8 },
    },
    {
      time: at(REBALANCE, 17), id: 'reb', kind: 'etfreb', source: 'NACSQ 상장부', certainty: market, importance: 2,
      headline: '테마 ETF 첫 정기 변경… 담은 종목 비중 다시 맞춰',
      body: '새해에 나온 테마 ETF 5종이 처음으로 담은 종목의 비중을 다시 맞췄다. 석 달 동안 많이 오른 종목은 덜고 내린 종목은 채웠다. 상장한 지 석 달이 지난 회사는 이번부터 담을 수 있다. 다음 정기 변경은 6월 셋째 금요일이다.',
    },
  ];
}
let plans: Item[] | null = null;
/** 날짜가 정해진 ETF 기사 */
export const etfPlan = (): Item[] => (plans ??= plan());

export interface EtfTally {
  /** 이번 달(1월은 첫 거래일부터) 전체 ETF의 상품별 거래대금 */
  month: Record<string, number>;
  /** 새 상품의 출시 첫 주 */
  week: Record<string, number>;
  /** 가장 최근에 낸 결과 기사에 나온 이름 (커뮤니티 대본의 자리표) */
  v?: Record<string, string>;
  /** 오늘 마감 전에 종목마다 밀 로그수익률 */
  push?: { day: string; A: number[] };
}

function publish(ctx: NewsContext, x: Item, v: Record<string, string> = {}): void {
  const known = (r: Record<string, number> | undefined) => (r ? Object.fromEntries(Object.entries(r).filter(([t]) => TICKER_INDEX[t] < ctx.state.stocks.length)) : undefined);
  const item = emit(ctx, {
    time: x.time, category: 'market', source: x.source, headline: x.headline, body: x.body, certainty: x.certainty, importance: x.importance,
    eventId: `etf-${x.id}`, eventPhase: 'result', heat: known(x.heat),
  });
  for (const [t, A] of Object.entries(known(x.push) ?? {})) {
    ctx.state.impulses.push({ target: TICKER_INDEX[t], A, ...FADE, t0: x.time });
    if (Math.abs(A) >= 0.004) item.impact[t] = Math.round(A * 1000) / 10;
  }
  item.story = { id: `etf:${x.id}`, n: 0, s: 0, kind: x.kind, v };
}

const ranked = (r: Record<string, number>) => Object.entries(r).sort((a, b) => b[1] - a[1]);
const sumOf = (r: Record<string, number>, ok: (e: EtfDef) => boolean = () => true) => ETFS.reduce((a, e) => a + (ok(e) ? (r[e.ticker] ?? 0) : 0), 0);
const list = (r: Record<string, number>, k: number) => ranked(r).slice(0, k).map(([t, v]) => `${t} ${money(v)}`).join(', ');

/** 정규장이 끝난 날의 거래대금을 더하고, 때가 되면 결과 기사를 낸다 */
function settle(ctx: NewsContext, day: string, stocks: DailyBar[], usual: number): void {
  const { state, t0 } = ctx;
  const n = etfDays(day);
  if (!n) return;
  const tally = (state.etf ??= { month: {}, week: {} });
  // 화면의 ETF 거래대금과 같은 식 (etf.ts)
  const market = stocks.reduce((a, b) => a + b.v * b.c, 0);
  const today = Object.fromEntries(ETFS.map((e) => [e.ticker, market * etfShare(state.seed, e, day, usual)]));
  for (const [t, v] of Object.entries(today)) {
    tally.month[t] = (tally.month[t] ?? 0) + v;
    if (n <= 5 && isNew(get(t))) tally.week[t] = (tally.week[t] ?? 0) + v;
  }
  const debut = Object.fromEntries(Object.entries(today).filter(([t]) => isNew(get(t))));
  const say = (r: Record<string, number>, id: string, kind: string, importance: 2 | 3, headline: string, body: string[]) => {
    const top = ranked(r);
    const v = { hot: top[0][0], cold: top[top.length - 1][0], won: money(sumOf(r)) };
    tally.v = v;
    publish(ctx, { time: t0 + 2 * MIN, id, kind, source: 'NACSQ 시황', certainty: '공식', importance, headline, body: body.join('\n') }, v);
  };
  const lev = (r: Record<string, number>) => Math.round((sumOf(r, (e) => isNew(e) && e.group !== 'theme') / sumOf(r)) * 100);
  const top = (r: Record<string, number>) => ranked(r)[0][0];
  if (n === 1)
    say(debut, 'first', 'etfwrap', 3, `새 ETF 첫날 거래대금 ${money(sumOf(debut))}… 1위는 ${top(debut)}`, [
      `새해 첫 거래일에 나온 ETF ${Object.keys(debut).length}종이 첫 정규장을 마쳤다. 거래대금은 모두 ${money(sumOf(debut))}다. 예전부터 있던 상품까지 더한 전체 ETF 거래대금은 ${money(sumOf(today))}로, 같은 날 주식 거래대금의 ${((sumOf(today) / market) * 100).toFixed(1)}%다.`,
      `새 상품 가운데 많이 거래된 것은 ${withJosa(list(debut, 5), ' 순이다.')}`,
      `테마 상품 5종의 몫은 ${100 - lev(debut)}%였다.`,
    ]);
  else if (n === 5)
    say(tally.week, 'week', 'etfwrap', 2, `새 ETF 첫 주 거래대금 ${money(sumOf(tally.week))}… ${withJosa(top(tally.week), '이 가장 많아')}`, [
      `새해에 나온 ETF가 닷새 동안 모두 ${money(sumOf(tally.week))}어치 거래됐다. 상품별로는 ${withJosa(list(tally.week, 5), ' 순이다.')}`,
      `거래가 가장 적었던 상품은 ${ranked(tally.week).at(-1)![0]}이다.`,
    ]);
  // 그달의 마지막 거래일
  let next = addDays(parseYmd(day), 1);
  while (!isTradingDay(next)) next = addDays(next, 1);
  const { y, m } = parseYmd(day);
  if (next.m !== m) {
    say(tally.month, `month-${y}-${m}`, 'etfmonth', 2, `${m}월 ETF 거래대금 ${money(sumOf(tally.month))}… 1위 ${top(tally.month)}`, [
      `${m}월 한 달 동안 많이 거래된 ETF는 ${withJosa(list(tally.month, 5), ' 순이다.')}`,
      `새해에 나온 레버리지·인버스와 변동성 상품이 전체 거래대금의 ${lev(tally.month)}%를 차지했다.`,
    ]);
    tally.month = {};
  }
}

const LEV = ETFS.filter((e) => e.lev !== 1);
/** 배수는 대부분 선물과 스왑으로 맞춘다. 그 상대방의 헤지까지 더해 주식으로 넘어오는 몫 */
const SPOT = 0.3;
/** 마감 전에 시장이 받아 낼 수 있는 몫의 상한 (하루 거래대금 대비) */
const MAX_PART = 0.15;

/** 배수 ETF의 마감 전 매매: 종목마다 하루 거래대금의 몇 배를 사고파나 (−면 판다) */
export function hedgeFlow(state: MarketState, ctx: StaticCtx, day: string): Float64Array {
  const out = new Float64Array(N);
  const size = etfSize(etfDays(day) - 1);
  const px = state.stocks.map((s) => s.display);
  const chg = state.stocks.map((s) => (s.prevClose > 0 ? s.display / s.prevClose - 1 : 0));
  const cap = px.map((p, i) => p * ctx.floatShares[i] * (state.index.calc.factors[i] ?? 0));
  const share = (i: number, own: number[]) => cap[i] / own.reduce((a, k) => a + cap[k], 0);
  const all = px.map((_, i) => i).filter((i) => cap[i] > 0);
  const idx = state.index.prevClose > 0 ? state.index.level / state.index.prevClose - 1 : 0;
  for (const e of LEV) {
    const tr = e.track;
    const money = SPOT * hedge(e) * size;
    if (tr.t === 'index') for (const i of all) out[i] += money * idx * share(i, all);
    else if (tr.t === 'stock') out[TICKER_INDEX[tr.ticker]] += money * chg[TICKER_INDEX[tr.ticker]];
    else if (tr.t === 'basket' && tr.pick.by === 'sector') {
      const { sectors } = tr.pick;
      const own = all.filter((i) => sectors.includes(COMPANIES[i].sector));
      const r = own.reduce((a, i) => a + share(i, own) * chg[i], 0);
      for (const i of own) out[i] += money * r * share(i, own);
    }
  }
  for (let i = 0; i < px.length; i++) out[i] = Math.max(-MAX_PART, Math.min(MAX_PART, out[i] / (px[i] * ctx.floatShares[i] * ctx.turnover[i] || 1)));
  return out;
}

/** 한 바: 때가 된 기사, 장 마감 정리, 마감 전 배수 맞추기 */
export function stepEtf(nctx: NewsContext, ctx: StaticCtx, si: SessionInfo, closed: { day: string; stocks: DailyBar[] } | null, usual: number | undefined): void {
  const { state, t0 } = nctx;
  if (t0 + BAR_MS <= ETF_ANNOUNCE) return;
  for (const x of etfPlan()) if (x.time >= t0 && x.time < t0 + BAR_MS) publish(nctx, x);
  if (t0 < ETF_LAUNCH) return;
  if (closed) settle(nctx, closed.day, closed.stocks, usual ?? state.stocks.reduce((a, s, i) => a + s.display * ctx.floatShares[i] * ctx.turnover[i], 0));
  const left = si.end - t0;
  if (si.session !== 'regular' || left > 30 * MIN || (state.cb.closedForDay && state.cb.day === si.tradingDay)) return;
  const tally = (state.etf ??= { month: {}, week: {} });
  const day = si.tradingDay!;
  // 하루 거래대금만큼 한쪽으로 쏠리면 하루 변동성만큼 움직인다고 본다. 마감 30분 전의 등락으로 얼마를 사고팔지 정하고 여섯 봉에 나눠 낸다
  if (tally.push?.day !== day) tally.push = { day, A: Array.from(hedgeFlow(state, ctx, day), (f, i) => (f * ctx.totalVol[i]) / Math.sqrt(252)) };
  tally.push.A.forEach((A, i) => {
    if (i < state.stocks.length && Math.abs(A) > 1e-7) state.impulses.push({ target: i, A: A / 6, J: 1, tau: HOUR, R: 0.5, tauR: DAY, t0 });
  });
}

/** 커뮤니티의 ETF 이야기: 새해 상품을 발표하기 전에는 따로 하지 않고, 출시 전 기대 → 출시 직후 → 그 뒤 사는 이야기 순서로 바뀐다. n = 하루에 쓸 글 수 */
export function etfTalk(state: MarketState, t0: number): { kind: string; v: Record<string, string>; n: number } | null {
  if (t0 < ETF_ANNOUNCE + HOUR) return null;
  if (t0 < ETF_LAUNCH) return { kind: 'etfpre', v: {}, n: 3 };
  // 첫날은 개장·결과 기사를 두고 얘기하고, 써 본 이야기는 하룻밤 지나서 한다
  if (t0 < ETF_LAUNCH + 12 * HOUR) return null;
  const v = state.etf?.v ?? {};
  return etfDays(ymdKey(etWall(t0))) <= 5 && t0 < ETF_LAUNCH + 7 * DAY ? { kind: 'etfnew', v, n: 3 } : { kind: 'etftalk', v, n: 1 };
}
