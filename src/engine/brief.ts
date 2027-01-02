// 마켓 리포트: 매 거래일 정규장 마감 30분 뒤(뉴욕 16:30 = 한국 06:30 무렵, 서머타임엔 05:30) 그날 장을 요약해 발행한다.
// 현실의 증권사·커뮤니티 마감 시황(오늘 요약 → 공포·탐욕/변동성 → 장중 타임라인 → 주요 소식 → 개별 기업 → 다음 거래일 일정) 순서를 따르되,
// NUCA 세계관에 맞게 대통령(브리짓 스트랜드)·정상회의 소식 요약과 원자재(VIB·UNO)를 넣었다.
// 엔진이 가진 일봉·5분봉·뉴스·일정만으로 만든다. 같은 날 리포트는 어느 기기에서 열어도 같다.

import { COMPANIES, N, SECTORS, SECTOR_LIST, type SectorCode } from './data/companies';
import { INDEX_NAME } from './data/world';
import { PRESIDENT } from './data/president';
import { addDays, dow, etToUtc, isTradingDay, parseYmd, regularCloseMin, ymdKey, REG_OPEN_MIN, type YMD } from './calendar';
import { eventsBetween, isKnown, type CalEvent } from './events';
import type { Bar, DailyBar, NewsItem } from './types';

/** 발행 시각: 정규장 마감 30분 뒤 */
export const BRIEF_AFTER_CLOSE_MIN = 30;

export interface BriefMove {
  ticker: string;
  name: string;
  close: number;
  chg: number;
  value: number;
}

export interface Brief {
  /** 리포트 날짜 = 요약하는 거래일 (뉴욕 날짜) */
  day: string;
  /** 요약하는 거래일 (day와 같다) */
  session: string;
  /** 다음 거래일 (일정 소개용) */
  next: string;
  publishedAt: number;
  index: { name: string; close: number; prev: number; chg: number; open: number; high: number; low: number; spark: number[]; hi52: number; lo52: number };
  breadth: { up: number; down: number; flat: number };
  sectors: { code: SectorCode; name: string; chg: number; leader: string; leaderChg: number }[];
  gainers: BriefMove[];
  losers: BriefMove[];
  active: BriefMove[];
  vib: { close: number; chg: number };
  uno: { close: number; chg: number };
  /** 원유 선물 (예전에 저장한 리포트에는 없다) */
  oil?: { close: number; chg: number };
  rate: number | null;
  /** 변동성 지수 NVX (지수 20일 실현 변동성 기반) */
  nvx: { value: number; prev: number; series: number[] };
  fearGreed: { score: number; label: string; prev: number; parts: { k: string; v: number }[] };
  summary: string[];
  president: { posts: NewsItem[]; approval: number; pending: string[] };
  timeline: NewsItem[];
  top: NewsItem[];
  companies: { ticker: string; name: string; items: { headline: string; rumor: boolean; id: string }[] }[];
  commodity: NewsItem[];
  today: CalEvent[];
  week: { label: string; items: string[] }[];
}

export interface BriefInput {
  /** 지수 일봉 (과거 + 실제 진행분, 날짜순) */
  indexDaily: { day: string; o: number; h: number; l: number; c: number }[];
  stocksDaily: DailyBar[][];
  vib: [string, number][];
  uno: [string, number][];
  oil: [string, number][];
  index5m: Bar[];
  news: NewsItem[];
  rate: number | null;
  president: { approval: number; pending: string[] };
}

export function publishTime(day: string): number {
  const d = parseYmd(day);
  return etToUtc(d, regularCloseMin(d) + BRIEF_AFTER_CLOSE_MIN);
}

function nextTradingDay(d: YMD): YMD {
  let x = addDays(d, 1);
  for (let k = 0; k < 10 && !isTradingDay(x); k++) x = addDays(x, 1);
  return x;
}

/** 거래일 T의 리포트 날짜 (그날 장 마감 직후 발행하므로 T 그대로) */
export function pubDayOf(session: string): string {
  return session;
}

/** 이전 거래일 */
function prevTradingDay(d: YMD): YMD {
  let x = addDays(d, -1);
  for (let k = 0; k < 10 && !isTradingDay(x); k++) x = addDays(x, -1);
  return x;
}

const pct = (a: number, b: number) => (b ? (a / b - 1) * 100 : 0);
const pp = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

export function realizedVol(closes: number[]): number {
  const r: number[] = [];
  for (let k = 1; k < closes.length; k++) r.push(Math.log(closes[k] / closes[k - 1]));
  if (r.length < 2) return 0.15;
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1)) * Math.sqrt(252);
}

/** NVX: 최근 20일 실현 변동성 × 1.1 + 위험 프리미엄 (현실의 VIX가 실현 변동성보다 조금 높은 것처럼) */
export function nvxAt(closes: number[], k: number): number {
  const v = realizedVol(closes.slice(Math.max(0, k - 20), k + 1));
  return Math.round((v * 100 * 1.1 + 2.5) * 100) / 100;
}

function fearGreedAt(closes: number[], k: number, breadth: number, nvx: number, nvxAvg: number): { score: number; parts: { k: string; v: number }[] } {
  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  const ma125 = closes.slice(Math.max(0, k - 124), k + 1).reduce((a, b) => a + b, 0) / Math.min(125, k + 1);
  const mom = clamp(50 + ((closes[k] / ma125 - 1) * 100) * 6);
  const win = closes.slice(Math.max(0, k - 251), k + 1);
  const hi = Math.max(...win);
  const lo = Math.min(...win);
  const strength = clamp(hi > lo ? ((closes[k] - lo) / (hi - lo)) * 100 : 50);
  const br = clamp(breadth * 100);
  const vol = clamp(50 - (nvx / Math.max(1, nvxAvg) - 1) * 120);
  const r20 = closes[k] / closes[Math.max(0, k - 20)] - 1;
  const trend = clamp(50 + r20 * 100 * 5);
  const parts = [
    { k: '주가 모멘텀 (125일 평균 대비)', v: Math.round(mom) },
    { k: '52주 고가·저가 위치', v: Math.round(strength) },
    { k: '시장 폭 (오른 종목 비율)', v: Math.round(br) },
    { k: '변동성 (NVX)', v: Math.round(vol) },
    { k: '20일 추세', v: Math.round(trend) },
  ];
  return { score: Math.round(parts.reduce((a, p) => a + p.v, 0) / parts.length), parts };
}

export function fgLabel(s: number): string {
  return s < 25 ? '극단적 공포' : s < 45 ? '공포' : s <= 55 ? '중립' : s <= 75 ? '탐욕' : '극단적 탐욕';
}

/** 뉴스 하나가 지수에 준 영향 (화면 % × 지수 비중 근사) */
function indexImpact(n: NewsItem): number {
  let s = 0;
  for (const c of COMPANIES) s += (n.impact[c.ticker] ?? 0) * c.weight;
  return s / 100;
}

const KIND_ORDER: Record<string, number> = { rate: 0, president: 1, summit: 1, macro: 2, earnings: 3, commodity: 4, company: 5, conference: 6, minutes: 7, ipo: 3, opex: 2, futexp: 2, filing: 4 };

export function buildBrief(pubDay: string, inp: BriefInput): Brief | null {
  const s = parseYmd(pubDay);
  if (!isTradingDay(s)) return null;
  const publishedAt = publishTime(pubDay);
  const session = pubDay;
  const nx = nextTradingDay(s);
  const prevPub = publishTime(ymdKey(prevTradingDay(s)));
  const ix = inp.indexDaily.findIndex((d) => d.day === session);
  if (ix < 1) return null;
  const closes = inp.indexDaily.slice(0, ix + 1).map((d) => d.c);
  const today = inp.indexDaily[ix];
  const prev = inp.indexDaily[ix - 1].c;

  // 종목
  const moves: BriefMove[] = [];
  for (let i = 0; i < N; i++) {
    const arr = inp.stocksDaily[i];
    const k = arr.findIndex((b) => b.day === session);
    if (k < 0) continue;
    const b = arr[k];
    const pc = k > 0 ? arr[k - 1].c : b.o;
    moves.push({ ticker: COMPANIES[i].ticker, name: COMPANIES[i].name, close: b.c, chg: pct(b.c, pc), value: b.v * b.c });
  }
  const up = moves.filter((m) => m.chg > 0.005).length;
  const down = moves.filter((m) => m.chg < -0.005).length;
  const breadth = moves.length ? up / moves.length : 0.5;
  const sorted = [...moves].sort((a, b) => b.chg - a.chg);

  const sectors = SECTOR_LIST.map((code) => {
    const ms = moves.filter((m) => {
      const c = COMPANIES.find((x) => x.ticker === m.ticker)!;
      return c.sector === code;
    });
    let w = 0;
    let sum = 0;
    for (const m of ms) {
      const c = COMPANIES.find((x) => x.ticker === m.ticker)!;
      w += c.capT;
      sum += c.capT * m.chg;
    }
    const lead = [...ms].sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg))[0];
    return { code, name: SECTORS[code], chg: w ? sum / w : 0, leader: lead?.ticker ?? '', leaderChg: lead?.chg ?? 0 };
  }).sort((a, b) => b.chg - a.chg);

  const comm = (arr: [string, number][]) => {
    const k = arr.findIndex(([d]) => d === session);
    if (k < 0) return { close: arr.length ? arr[arr.length - 1][1] : 0, chg: 0 };
    return { close: arr[k][1], chg: k > 0 ? pct(arr[k][1], arr[k - 1][1]) : 0 };
  };

  // 5분봉 정규장
  const open = etToUtc(s, REG_OPEN_MIN);
  const close = etToUtc(s, regularCloseMin(s));
  const spark = inp.index5m.filter((b) => b.t >= open && b.t < close).map((b) => b.c);

  // 변동성·공포탐욕
  const nvxSeries: number[] = [];
  for (let k = Math.max(21, closes.length - 30); k < closes.length; k++) nvxSeries.push(nvxAt(closes, k));
  const nvx = nvxSeries[nvxSeries.length - 1] ?? 18;
  const nvxPrev = nvxSeries[nvxSeries.length - 2] ?? nvx;
  const nvxAvg = (() => {
    const xs: number[] = [];
    for (let k = Math.max(21, closes.length - 50); k < closes.length; k++) xs.push(nvxAt(closes, k));
    return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  })();
  const fg = fearGreedAt(closes, closes.length - 1, breadth, nvx, nvxAvg);
  const fgPrev = fearGreedAt(closes, closes.length - 2, 0.5, nvxPrev, nvxAvg).score;

  // 뉴스 창: 지난 리포트 발행 ~ 이번 발행 (밤사이·프리마켓·정규장. 주말·연휴면 더 길다)
  const inWin = inp.news.filter((n) => n.time >= prevPub && n.time < publishedAt && n.category !== 'market' && n.category !== 'system' && n.category !== 'society');
  const presPosts = inp.news.filter((n) => n.category === 'politics' && n.time >= prevPub && n.time < publishedAt).sort((a, b) => a.time - b.time);
  const maxImp = (n: NewsItem) => Object.entries(n.impact).reduce((m, [t, v]) => (t === 'VIB' || t === 'UNO' ? m : Math.max(m, Math.abs(v))), 0);
  const score = (n: NewsItem) => n.importance * 2 + Math.abs(indexImpact(n)) * 8 + maxImp(n) / 2 + (n.category === 'politics' && n.importance >= 2 ? 1 : 0);
  const notable = (n: NewsItem) => n.importance >= 2 || maxImp(n) >= 1.2 || (n.category === 'politics' && n.importance >= 2) || !!n.eventId?.startsWith('earn-');
  const timeline = inWin
    .filter((n) => notable(n) && n.eventPhase !== 'preview')
    .sort((a, b) => score(b) - score(a))
    .slice(0, 30)
    .sort((a, b) => a.time - b.time);
  const top = [...inWin]
    .filter((n) => n.eventPhase !== 'preview' && (n.importance >= 2 || maxImp(n) >= 0.8 || n.category === 'macro' || n.category === 'sector'))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 8)
    .sort((a, b) => b.time - a.time);
  const byCo = new Map<string, { headline: string; rumor: boolean; id: string }[]>();
  for (const n of inWin) {
    if (n.category !== 'company' || n.tickers.length !== 1) continue;
    if (n.importance < 2 && !n.eventId && Math.abs(n.impact[n.tickers[0]] ?? 0) < 2) continue;
    const t = n.tickers[0];
    const list = byCo.get(t) ?? [];
    if (list.length < 3) list.push({ headline: n.headline.replace('[루머] ', ''), rumor: n.certainty === '루머', id: n.id });
    byCo.set(t, list);
  }
  const companies = [...byCo.entries()]
    .map(([ticker, items]) => ({ ticker, name: COMPANIES.find((c) => c.ticker === ticker)!.name, items }))
    .sort((a, b) => COMPANIES.findIndex((c) => c.ticker === a.ticker) - COMPANIES.findIndex((c) => c.ticker === b.ticker))
    .slice(0, 14);
  const commodity = inWin.filter((n) => n.category === 'commodity' || n.category === 'arc').sort((a, b) => b.time - a.time).slice(0, 6);

  // 일정: 지금부터 다음 거래일 장 마감까지 (애프터마켓 실적·다음 날 지표·실적)
  const todayEv = eventsBetween(publishedAt, etToUtc(nx, regularCloseMin(nx) + 60)).filter((e) => (e.importance >= 2 || e.kind === 'earnings') && isKnown(e, publishedAt));
  const mon = addDays(nx, dow(nx) === 0 ? -6 : 1 - dow(nx));
  const weekEv = eventsBetween(etToUtc(mon, 0), etToUtc(addDays(mon, 5), 0)).filter((e) => isKnown(e, publishedAt));
  const names = (es: CalEvent[]) => es.map((e) => (e.kind === 'earnings' ? COMPANIES.find((c) => c.ticker === e.tickers[0])?.name ?? e.tickers[0] : e.title));
  const uniq = (xs: string[]) => [...new Set(xs)];
  const week = [
    { label: '실적 발표', items: uniq(names(weekEv.filter((e) => e.kind === 'earnings'))) },
    { label: '신규 상장', items: uniq(names(weekEv.filter((e) => e.kind === 'ipo' && e.importance >= 2))) },
    { label: '경제 지표', items: uniq(names(weekEv.filter((e) => e.kind === 'macro' && e.importance >= 2))) },
    { label: '옵션 만기', items: uniq(names(weekEv.filter((e) => e.kind === 'opex' && e.importance >= 2))) },
    { label: '선물 만기', items: uniq(names(weekEv.filter((e) => e.kind === 'futexp' && e.importance >= 2))) },
    { label: '기관 공시', items: uniq(names(weekEv.filter((e) => e.kind === 'filing'))) },
    { label: '금리·연합준비은행', items: uniq(names(weekEv.filter((e) => e.kind === 'rate' || e.kind === 'minutes'))) },
    { label: '대통령 일정', items: uniq(names(weekEv.filter((e) => e.kind === 'president'))) },
    { label: '정상회의', items: uniq(names(weekEv.filter((e) => e.kind === 'summit' && e.phase === 'open'))) },
    { label: '청문회·심사 결과', items: uniq(names(weekEv.filter((e) => e.kind === 'hearing' || e.kind === 'review'))) },
    { label: '정부·의회', items: uniq(names(weekEv.filter((e) => e.kind === 'gov' && e.importance >= 2))) },
    { label: '세계 일정', items: uniq(names(weekEv.filter((e) => e.kind === 'world'))) },
    { label: '원자재·기업 행사', items: uniq(names(weekEv.filter((e) => e.kind === 'commodity' || e.kind === 'company' || e.kind === 'agm' || e.kind === 'conference'))) },
  ].filter((g) => g.items.length);

  // 요약 문단
  const chg = pct(today.c, prev);
  const sessionNews = inWin.filter((n) => n.time < close + 30 * 60_000);
  const driver = [...sessionNews].sort((a, b) => Math.abs(indexImpact(b)) - Math.abs(indexImpact(a)))[0];
  const best = sectors[0];
  const worst = sectors[sectors.length - 1];
  const summary: string[] = [];
  summary.push(
    `${INDEX_NAME}는 ${pp(chg)} ${chg >= 0 ? '오른' : '내린'} ${today.c.toFixed(2)}에 마감했다. 오른 종목 ${up}개, 내린 종목 ${down}개.` +
      (driver && Math.abs(indexImpact(driver)) > 0.05 ? ` "${driver.headline.replace('[루머] ', '')}" 소식이 지수를 가장 크게 움직였다.` : ''),
  );
  summary.push(`업종별로는 ${best.name}(${pp(best.chg)})이 가장 강했고 ${worst.name}(${pp(worst.chg)})이 가장 약했다. ${sorted[0] ? `개별 종목은 ${sorted[0].name} ${pp(sorted[0].chg)}, ${sorted[sorted.length - 1].name} ${pp(sorted[sorted.length - 1].chg)}.` : ''}`);
  if (presPosts.length) {
    const loud = [...presPosts].sort((a, b) => Math.abs(indexImpact(b)) - Math.abs(indexImpact(a)) || b.importance - a.importance)[0];
    summary.push(`${PRESIDENT.call} 관련 소식은 ${presPosts.length}건. ${Math.abs(indexImpact(loud)) > 0.05 ? `그중 "${loud.headline.replace('스트랜드 대통령 ', '')}"에 시장이 가장 크게 반응했다.` : '시장을 크게 흔든 발표는 없었다.'}`);
  }
  summary.push(`변동성 지수 NVX ${nvx.toFixed(2)} (${pp(pct(nvx, nvxPrev))}), 공포·탐욕 지수 ${fg.score} "${fgLabel(fg.score)}".`);

  return {
    day: pubDay,
    session,
    next: ymdKey(nx),
    publishedAt,
    index: { name: INDEX_NAME, close: today.c, prev, chg, open: today.o, high: today.h, low: today.l, spark, hi52: Math.max(...closes.slice(-252)), lo52: Math.min(...closes.slice(-252)) },
    breadth: { up, down, flat: moves.length - up - down },
    sectors,
    gainers: sorted.slice(0, 5),
    losers: sorted.slice(-5).reverse(),
    active: [...moves].sort((a, b) => b.value - a.value).slice(0, 5),
    vib: comm(inp.vib),
    uno: comm(inp.uno),
    oil: inp.oil.some(([d]) => d === session) ? comm(inp.oil) : undefined,
    rate: inp.rate,
    nvx: { value: nvx, prev: nvxPrev, series: nvxSeries },
    fearGreed: { score: fg.score, label: fgLabel(fg.score), prev: fgPrev, parts: fg.parts },
    summary,
    president: { posts: presPosts, ...inp.president },
    timeline,
    top,
    companies,
    commodity,
    today: todayEv.sort((a, b) => a.time - b.time || (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9)),
    week,
  };
}
