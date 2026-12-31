// NUX Calendar: 일정이 정해진 사건들. 실적 발표, 경제 지표, 연합준비은행 금리 결정, 기업 행사, 정기 주주총회,
// 연합의회 청문회, 인허가 심사 결과, 정부·의회 일정, 세계관 정례 일정(옴닉 위협 등급·루비콘 봉쇄 심의·화성 발사 창), 업종 박람회, 원자재 일정.
// 날짜만으로 정해지는 순수 함수라서 엔진과 화면이 같은 일정을 본다.
//
// 현실 참고:
// - 실적 시즌은 분기 다음 달(1·4·7·10월) 둘째 주 은행·금융부터 시작해 산업재 → 빅테크 → 에너지·헬스케어 → 기타 순서로 4~5주 이어진다.
// - 금융·산업재·에너지는 장 시작 전(BMO), 기술·바이오는 장 마감 뒤(AMC) 발표가 많다.
// - 고용보고서는 매달 첫 금요일 08:30, 소비자물가는 둘째 주 중반 08:30, 금리 결정은 연 8회 수요일 14:00(뉴욕).

import { ALL_COMPANIES, ALL_INDEX, type SectorCode } from './data/companies';
import { AGM_CUSTOM, CIVIC, COMPANY_EVENTS, HEARINGS, MARS_WINDOWS, REVIEWS, type Flavor } from './data/calendarData';
import { EARN_STYLE } from './data/earningsStyle';
import { SPOKES } from './data/companyTraits';
import { shortName } from './data/nicknames';
import { LISTINGS, listedAt, listingOf } from './listings';
import { EARN_GRACE, STAGE_INFO, firstEarningsDay, ipoTimes, movedEarningsDay, stagesOf } from './listings/schedule';
import type { IpoStage, ListingSpec } from './listings/types';
import { VENUES } from './listings/venues';
import { DAY, HOUR, addDays, dow, etToUtc, etWall, isTradingDay, parseYmd, ymdKey, type YMD } from './calendar';
import { Rng, strKey } from './rng';
import { LEADERS, SUMMITS, SUMMIT_HOSTS } from './data/president';
import { opexDayOf } from './futures';
import { ETF_ANNOUNCE, ETF_LAUNCH } from './etfPlan';
import { deadline, filingEventId, quarterEnd, quarterName, quarterOf } from './filings';

export type EventKind =
  | 'earnings'
  | 'macro'
  | 'rate'
  | 'minutes'
  | 'company'
  | 'agm'
  | 'hearing'
  | 'review'
  | 'conference'
  | 'commodity'
  | 'president'
  | 'summit'
  | 'gov'
  | 'world'
  | 'ipo'
  | 'opex'
  | 'futexp'
  | 'filing';

export interface CalEvent {
  id: string;
  time: number;
  kind: EventKind;
  title: string;
  /** 짧은 설명 */
  detail: string;
  tickers: string[];
  sector?: SectorCode;
  /** 실적: 장 시작 전 / 장 마감 뒤 */
  timing?: 'BMO' | 'AMC';
  importance: 1 | 2 | 3;
  /** 지표 코드 (macro) */
  code?: MacroCode;
  /** 실적 분기 (예: 'RE26 4Q') */
  quarter?: string;
  /** 실적: 컨퍼런스콜 시작 (UTC ms) */
  callTime?: number;
  /** 정상회의 key (data/president.ts SUMMITS, 양자 회담은 'bi:정상key') */
  summit?: string;
  /** 정상회의 개막 / 폐막 */
  phase?: 'open' | 'close';
  /** 기업 행사·청문회·심사: 결과 문구 성격 (data/calendarData.ts FLAVOR) */
  flavor?: Flavor;
  /** 결과 문구 직접 지정 */
  good?: string[];
  bad?: string[];
  /** 정부·세계관 일정 key (data/calendarData.ts CIVIC, 화성 발사 창은 'mars-open'·'mars-close') */
  civic?: string;
  /** 신규 상장: 회사 티커와 단계 */
  ipo?: string;
  stage?: IpoStage;
  /** 이 시각이 지나야 달력에 보인다 */
  known?: number;
}

export type MacroCode = 'jobs' | 'cpi' | 'ppi' | 'retail' | 'gdp' | 'sentiment' | 'claims' | 'pmi' | 'pce';

export const MACRO: Record<MacroCode, { name: string; unit: string; base: number; sd: number; good: 1 | -1; sens: number; importance: 1 | 2 | 3; src: string }> = {
  jobs: { name: '비농업 고용', unit: '만 명', base: 18, sd: 6, good: 1, sens: 0.6, importance: 3, src: '연합 노동청' },
  cpi: { name: '소비자물가(전년비)', unit: '%', base: 2.8, sd: 0.15, good: -1, sens: 0.9, importance: 3, src: '연합 통계국' },
  ppi: { name: '생산자물가(전월비)', unit: '%', base: 0.2, sd: 0.15, good: -1, sens: 0.35, importance: 2, src: '연합 통계국' },
  retail: { name: '소매판매(전월비)', unit: '%', base: 0.4, sd: 0.4, good: 1, sens: 0.35, importance: 2, src: '연합 상무청' },
  gdp: { name: 'GDP 속보치(연율)', unit: '%', base: 2.3, sd: 0.6, good: 1, sens: 0.5, importance: 3, src: '연합 통계국' },
  sentiment: { name: '소비자심리지수', unit: '', base: 102, sd: 3, good: 1, sens: 0.2, importance: 1, src: '도시연합 소비자협회' },
  claims: { name: '신규 실업수당 청구', unit: '만 건', base: 22, sd: 1.2, good: -1, sens: 0.12, importance: 1, src: '연합 노동청' },
  pmi: { name: '제조업 구매관리자지수', unit: '', base: 51, sd: 1.5, good: 1, sens: 0.3, importance: 2, src: '연합 제조업협회' },
  pce: { name: '개인소비지출 물가(전년비)', unit: '%', base: 2.6, sd: 0.12, good: -1, sens: 0.45, importance: 2, src: '연합 상무청' },
};

// ── 실적 일정 ──
// 시즌 주차(0 = 시즌 첫 주)와 발표 시간대
const SECTOR_SLOT: Record<SectorCode, { week: number; timing: 'BMO' | 'AMC'; days: number[] }> = {
  FIN: { week: 0, timing: 'BMO', days: [2, 3, 5] },
  DEF: { week: 1, timing: 'BMO', days: [2, 3, 4] },
  CIV: { week: 1, timing: 'BMO', days: [2, 4, 5] },
  TEC: { week: 2, timing: 'AMC', days: [2, 3, 4] },
  SPC: { week: 2, timing: 'AMC', days: [3, 4] },
  BIO: { week: 3, timing: 'BMO', days: [2, 3, 4] },
  NRG: { week: 3, timing: 'BMO', days: [5] },
  RES: { week: 3, timing: 'BMO', days: [4, 5] },
  LAB: { week: 4, timing: 'AMC', days: [2, 3, 4] },
};

function hash01(s: string): number {
  return strKey(s) / 4294967296;
}
/** 비슷한 문자열끼리도 고르게 흩어지는 0~1 값 (고르기용) */
function pick01(s: string): number {
  return Rng.of(strKey(s), 1).next();
}

function earningsSector(i: number): SectorCode {
  const c = ALL_COMPANIES[i];
  return c.sector2 === 'FIN' ? 'FIN' : c.sector;
}

function nextTradingDay(ymd: YMD): YMD {
  let d = ymd;
  for (let k = 0; k < 7 && !isTradingDay(d); k++) d = addDays(d, 1);
  return d;
}

function mondayOfWeek(ymd: YMD): YMD {
  const w = dow(ymd);
  return addDays(ymd, w === 0 ? -6 : 1 - w);
}

function nthWeekdayOf(y: number, m: number, weekday: number, n: number): YMD {
  const first = dow({ y, m, d: 1 });
  return { y, m, d: 1 + ((weekday - first + 7) % 7) + (n - 1) * 7 };
}

function lastWeekdayOf(y: number, m: number, weekday: number): YMD {
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const w = dow({ y, m, d: last });
  return { y, m, d: last - ((w - weekday + 7) % 7) };
}

/** 한 회사의 실적 발표 일정. (y, m)은 시즌 첫 달, on을 주면 그날 발표한다 (신규 상장사의 첫 실적, 옮겨 온 회사가 미뤄 둔 실적) */
function earningsEvent(i: number, y: number, m: number, on?: YMD): CalEvent {
  const c = ALL_COMPANIES[i];
  const q = m === 1 ? 4 : (m - 1) / 3;
  const qy = m === 1 ? y - 1 : y;
  const quarter = `RE${qy - 2000} ${q}Q`;
  const sec = earningsSector(i);
  const slot = SECTOR_SLOT[sec];
  // 시즌 첫 주 = 13일이 든 주의 월요일
  const week0 = mondayOfWeek({ y, m, d: 13 });
  const h = hash01(`earn-${c.ticker}`);
  const weekday = slot.days[Math.floor(h * slot.days.length)];
  // 대형주는 시즌 앞쪽, 소형주는 같은 주 뒤쪽이나 다음 주로 밀리기도 한다
  const extraWeek = c.capT < 1.5 && hash01(`earn2-${c.ticker}`) < 0.4 ? 1 : 0;
  const day = on ?? nextTradingDay(addDays(week0, (slot.week + extraWeek) * 7 + (weekday - 1)));
  const timing = slot.timing;
  const time = etToUtc(day, timing === 'BMO' ? 7 * 60 : 16 * 60 + 5);
  // 컨퍼런스콜: 장 전 발표는 08:00·08:30, 장 후 발표는 16:30·17:00 (뉴욕). 회사마다 고정
  const late = hash01(`call-${c.ticker}`) < 0.6;
  const callMin = timing === 'BMO' ? (late ? 8 * 60 + 30 : 8 * 60) : late ? 17 * 60 : 16 * 60 + 30;
  const callTime = etToUtc(day, callMin);
  const kc = new Date(callTime + 9 * HOUR);
  const callKst = `${String(kc.getUTCHours()).padStart(2, '0')}:${String(kc.getUTCMinutes()).padStart(2, '0')}`;
  return {
    id: `earn-${c.ticker}-${qy}Q${q}`,
    time,
    kind: 'earnings',
    title: `${c.name} ${quarter} ${on && !listingOf(c.ticker)?.transfer ? '첫 실적 발표' : '실적 발표'}`,
    detail: `${timing === 'BMO' ? '장 시작 전' : '장 마감 뒤'} 발표 · 어닝콜 ${callKst}`,
    tickers: [c.ticker],
    sector: sec,
    timing,
    importance: c.capT >= 5 ? 3 : 2,
    quarter,
    callTime,
  };
}

/** 옮겨 온 회사가 이전 준비로 미뤄 둔 분기 실적. 원래 발표일이 첫 거래 직전이면 이전 뒤 1~2주에 나눠 낸다 */
export function movedEarnings(l: ListingSpec): CalEvent | null {
  if (!l.transfer) return null;
  const { y, m } = parseYmd(l.listDay);
  const i = ALL_INDEX[l.company.ticker];
  const season = Math.floor((m - 1) / 3) * 3 + 1;
  const wait = ipoTimes(l).cross - earningsEvent(i, y, season).time;
  // 한참 전에 냈을 실적은 옛 거래소에서 이미 발표한 것으로 본다
  if (wait < 0 || wait > 30 * DAY) return null;
  return earningsEvent(i, y, season, movedEarningsDay(l));
}

function earningsFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  if (m % 3 === 1)
    ALL_COMPANIES.forEach((c, i) => {
      const e = earningsEvent(i, y, m);
      const l = listingOf(c.ticker);
      if (!l || e.time > ipoTimes(l).cross + (l.transfer ? 0 : EARN_GRACE)) out.push(e);
    });
  // 신규 상장사의 첫 실적: 상장 약 5주 뒤. 막 끝난 분기의 정규 시즌 일정이 남아 있으면 그때 함께 낸다
  for (const l of LISTINGS) {
    // 옮겨 온 회사는 원래 하던 대로 정규 시즌에 내고, 첫 거래 전이라 못 낸 분기만 이전 뒤에 낸다
    if (l.transfer) {
      const e = movedEarnings(l);
      const on = e && movedEarningsDay(l);
      if (e && on && on.y === y && on.m === m) out.push(e);
      continue;
    }
    const day = firstEarningsDay(l);
    if (day.y !== y || day.m !== m) continue;
    const season = Math.floor((m - 1) / 3) * 3 + 1;
    const i = ALL_INDEX[l.company.ticker];
    if (earningsEvent(i, y, season).time <= ipoTimes(l).cross + EARN_GRACE) out.push(earningsEvent(i, y, season, day));
  }
  return out;
}

// ── 기업 연례 행사 (data/calendarData.ts) ──
export { COMPANY_EVENTS };

// 업종 박람회 (현실의 CES·JPM 헬스케어 콘퍼런스·에어쇼처럼 업종 전체가 들썩인다)
const CONFERENCES: { m: number; n: number; w: number; sector: SectorCode; title: string; detail: string }[] = [
  { m: 1, n: 2, w: 1, sector: 'BIO', title: 'NUCA 바이오·헬스 콘퍼런스', detail: '생명·의료 업종 경영진이 한자리에. 연간 가이던스가 쏟아진다' },
  { m: 1, n: 1, w: 2, sector: 'TEC', title: '도시연합 기술 박람회', detail: 'AI·반도체·로봇 신제품 공개' },
  { m: 3, n: 1, w: 2, sector: 'NRG', title: '연합 에너지 포럼', detail: '아크 원자로·마황 전력·원자재 전망' },
  { m: 6, n: 3, w: 1, sector: 'DEF', title: 'NUCA 방산 엑스포', detail: '연합군 차기 조달 사업 윤곽이 나온다' },
  { m: 9, n: 1, w: 3, sector: 'SPC', title: '외곽 개척 박람회', detail: '우주·개척 업종 수주 발표가 몰린다' },
  { m: 11, n: 1, w: 2, sector: 'CIV', title: '도시 재건 엑스포', detail: '도시·인프라·통신 업종 대형 계약' },
];

function companyEventsFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  for (const e of COMPANY_EVENTS) {
    const months = Array.isArray(e.m) ? e.m : [e.m];
    if (!months.includes(m)) continue;
    const day = nextTradingDay(nthWeekdayOf(y, m, e.w, e.n));
    const kind = e.f === 'agm' ? 'agm' : 'company';
    out.push({ id: `co-${e.t}-${y}${months.length > 1 ? `-${m}` : ''}${e.f === 'agm' ? '-agm' : ''}-${e.f}`, time: etToUtc(day, 10 * 60), kind, title: e.title, detail: e.detail, tickers: [e.t], importance: e.importance ?? 2, flavor: e.f, good: e.good, bad: e.bad });
  }
  for (const c of CONFERENCES) {
    if (c.m !== m) continue;
    const day = nextTradingDay(nthWeekdayOf(y, m, c.w, c.n));
    const tickers = ALL_COMPANIES.filter((x) => (x.sector === c.sector || x.sector2 === c.sector) && listedAt(x.ticker, etToUtc(day, 9 * 60))).map((x) => x.ticker);
    out.push({ id: `conf-${c.sector}-${y}`, time: etToUtc(day, 9 * 60), kind: 'conference', title: c.title, detail: c.detail, tickers, sector: c.sector, importance: 2 });
  }
  return out;
}

// ── 정기 주주총회 (현실처럼 대부분 4~6월. 회사마다 정해진 달·날) ──
function agmFor(y: number, m: number): CalEvent[] {
  if (m < 4 || m > 6) return [];
  const out: CalEvent[] = [];
  for (const c of ALL_COMPANIES) {
    if (AGM_CUSTOM.has(c.ticker)) continue;
    const mm = 4 + Math.floor(pick01(`agm-m-${c.ticker}`) * 3);
    if (mm !== m) continue;
    const day = nextTradingDay(nthWeekdayOf(y, m, 2 + Math.floor(pick01(`agm-w-${c.ticker}`) * 3), 2 + Math.floor(pick01(`agm-n-${c.ticker}`) * 2)));
    const nm = shortName(c.ticker, c.name);
    out.push({ id: `agm-${c.ticker}-${y}`, time: etToUtc(day, 9 * 60), kind: 'agm', title: `${nm} 정기 주주총회`, detail: EARN_STYLE[c.ticker].dividend ? '재무제표 승인·이사 선임·배당 안건 표결' : '재무제표 승인·이사 선임·보수 한도 안건 표결', tickers: [c.ticker], importance: c.capT >= 3 ? 2 : 1, flavor: 'agm' });
  }
  return out;
}

/** 무게대로 겹치지 않게 k개 고른다 (같은 달이면 늘 같은 결과) */
function pickWeighted(salt: string, entries: [string, number][], k: number): string[] {
  const left = [...entries];
  const out: string[] = [];
  for (let j = 0; j < k && left.length; j++) {
    const tot = left.reduce((a, e) => a + e[1], 0);
    let x = pick01(`${salt}-${j}`) * tot;
    let at = 0;
    while (at < left.length - 1 && x >= left[at][1]) x -= left[at++][1];
    out.push(left[at][0]);
    left.splice(at, 1);
  }
  return out;
}

const witness = (t: string) => {
  const w = SPOKES[t] ?? 'CEO';
  return w === '회사 대변인' ? 'CEO' : w;
};

// ── 연합의회 청문회: 달마다 1~3건, 논란이 많은 회사일수록 자주 불려 간다. 8월은 의회 휴회 ──
function hearingsFor(y: number, m: number): CalEvent[] {
  if (m === 8) return [];
  const k = 1 + (pick01(`hear-k1-${y}-${m}`) < 0.55 ? 1 : 0) + (pick01(`hear-k2-${y}-${m}`) < 0.2 ? 1 : 0);
  const who = pickWeighted(`hear-${y}-${m}`, Object.entries(HEARINGS).filter(([t]) => listedAt(t, etToUtc({ y, m, d: 1 }, 0))).map(([t, h]) => [t, h.w]), k);
  return who.map((t, j) => {
    const h = HEARINGS[t];
    const c = ALL_COMPANIES[ALL_INDEX[t]];
    const nm = shortName(t, c.name);
    const day = nextTradingDay(nthWeekdayOf(y, m, 2 + Math.floor(pick01(`hear-w-${y}-${m}-${j}`) * 3), 2 + ((j + Math.floor(pick01(`hear-n-${y}-${m}`) * 3)) % 3)));
    return { id: `hear-${t}-${ymdKey(day)}`, time: etToUtc(day, 10 * 60), kind: 'hearing' as const, title: `연합의회 ${h.committee} 청문회 · ${nm} ${witness(t)} 출석`, detail: h.topic, tickers: [t], importance: c.capT >= 2 ? 3 : 2, flavor: 'hearing' as const };
  });
}

// ── 인허가 심사 결과: 달마다 1~2건, 결정일이 미리 공개된다 ──
function reviewsFor(y: number, m: number): CalEvent[] {
  const k = 1 + (pick01(`rev-k-${y}-${m}`) < 0.5 ? 1 : 0);
  const who = pickWeighted(`rev-${y}-${m}`, Object.entries(REVIEWS).filter(([t]) => listedAt(t, etToUtc({ y, m, d: 1 }, 0))).map(([t, r]) => [t, r.w]), k);
  return who.map((t, j) => {
    const r = REVIEWS[t];
    const day = nextTradingDay(nthWeekdayOf(y, m, 1 + Math.floor(pick01(`rev-w-${y}-${m}-${j}`) * 5), 1 + Math.floor(pick01(`rev-n-${y}-${m}-${j}`) * 4)));
    const after = pick01(`rev-t-${y}-${m}-${j}`) < 0.6;
    return { id: `rev-${t}-${ymdKey(day)}`, time: etToUtc(day, after ? 16 * 60 + 30 : 8 * 60), kind: 'review' as const, title: `${shortName(t, ALL_COMPANIES[ALL_INDEX[t]].name)} ${r.what} 결정 · ${r.body}`, detail: `${after ? '장 마감 뒤' : '장 시작 전'} 발표`, tickers: [t], importance: 2 as const, flavor: 'review' as const };
  });
}

// ── 정부·의회·연합준비은행, 세계관 정례 일정 ──
function civicFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  for (const c of CIVIC) {
    if (c.months && !c.months.includes(m)) continue;
    const raw = c.n < 0 ? lastWeekdayOf(y, m, c.w % 7) : nthWeekdayOf(y, m, c.w % 7, c.n);
    if (raw.d > new Date(Date.UTC(y, m, 0)).getUTCDate()) continue;
    // 주말 일정(점검 등)은 그대로, 평일 일정은 휴장이면 다음 거래일
    const day = c.w >= 6 ? raw : nextTradingDay(raw);
    const tickers = [...Object.keys(c.tickers ?? {}), ...ALL_COMPANIES.filter((x) => c.sectors?.[x.sector] !== undefined && listedAt(x.ticker, etToUtc(day, c.min))).map((x) => x.ticker)];
    out.push({ id: `civ-${c.key}-${ymdKey(day)}`, time: etToUtc(day, c.min), kind: c.kind, title: c.title, detail: c.detail, tickers: [...new Set(tickers)], importance: c.importance, flavor: c.f, civic: c.key });
  }
  // 베이지북에 해당하는 도시 경기 보고서: 금리 결정 2주 전 수요일
  const rd = rateDay(y, m) ?? rateDay(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1);
  if (rd) {
    const bb = addDays(rd, -14);
    if (bb.m === m && bb.y === y) out.push({ id: `civ-beige-${ymdKey(bb)}`, time: etToUtc(bb, 14 * 60), kind: 'gov', title: '연합준비은행 도시 경기 보고서 공개', detail: '12개 지역 연합준비은행이 모은 노트 시티별 경기 동향', tickers: [], importance: 1, flavor: 'policy', civic: 'beige' });
  }
  // 화성 발사 창
  for (const [open, close] of MARS_WINDOWS) {
    for (const [ds, phase] of [[open, 'open'], [close, 'close']] as const) {
      const [yy, mm, dd] = ds.split('-').map(Number);
      if (yy !== y || mm !== m) continue;
      const d = { y: yy, m: mm, d: dd };
      out.push({
        id: `civ-mars-${phase}-${ds}`,
        time: etToUtc(d, 12 * 60),
        kind: 'world',
        title: phase === 'open' ? '화성 발사 창 열림' : '화성 발사 창 닫힘 · 보급선 발사 결산',
        detail: phase === 'open' ? '약 26개월마다 오는 지구-화성 최적 발사 시기. 루청·브레이·유타니 보급선이 줄줄이 뜬다' : '이번 발사 창에 뜬 보급선과 이주선 결산. 다음 창은 약 2년 뒤',
        tickers: ['LUCH', 'BRAY', 'WYLT', 'ORCA'],
        importance: 2,
        flavor: 'report',
        civic: `mars-${phase}`,
      });
    }
  }
  return out;
}

// ── 경제 지표·금리 ──
// 금리 결정: 1·3·4·6·7·9·10·12월. 분기 첫 달은 마지막 수요일, 나머지는 셋째 수요일(12월은 둘째)
function rateDay(y: number, m: number): YMD | null {
  if (![1, 3, 4, 6, 7, 9, 10, 12].includes(m)) return null;
  if (m % 3 === 1) return lastWeekdayOf(y, m, 3);
  return nthWeekdayOf(y, m, 3, m === 12 ? 2 : 3);
}

function macroFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  const add = (code: MacroCode, ymd: YMD, minute: number) => {
    const d = nextTradingDay(ymd);
    const info = MACRO[code];
    out.push({ id: `macro-${code}-${ymdKey(d)}`, time: etToUtc(d, minute), kind: 'macro', title: `${info.name} 발표`, detail: info.src, tickers: [], importance: info.importance, code });
  };
  add('jobs', nthWeekdayOf(y, m, 5, 1), 8 * 60 + 30);
  const cpi = addDays(mondayOfWeek({ y, m, d: 12 }), 2);
  add('cpi', cpi, 8 * 60 + 30);
  add('ppi', addDays(cpi, 1), 8 * 60 + 30);
  add('retail', { y, m, d: 16 }, 8 * 60 + 30);
  if (m % 3 === 1) add('gdp', lastWeekdayOf(y, m, 4), 8 * 60 + 30);
  add('sentiment', lastWeekdayOf(y, m, 2), 10 * 60);
  // 제조업 구매관리자지수: 매달 첫 거래일 10:00, 개인소비지출 물가: 마지막 금요일 08:30
  add('pmi', { y, m, d: 1 }, 10 * 60);
  add('pce', lastWeekdayOf(y, m, 5), 8 * 60 + 30);
  for (let n = 1; n <= 5; n++) {
    const th = nthWeekdayOf(y, m, 4, n);
    if (th.d > new Date(Date.UTC(y, m, 0)).getUTCDate()) break;
    if (isTradingDay(th)) add('claims', th, 8 * 60 + 30);
  }
  const rd = rateDay(y, m);
  if (rd) {
    out.push({ id: `rate-${ymdKey(rd)}`, time: etToUtc(rd, 14 * 60), kind: 'rate', title: '연합준비은행 기준금리 결정', detail: '성명 14:00, 의장 기자회견 14:30(뉴욕)', tickers: [], importance: 3 });
    const mn = addDays(rd, 21);
    out.push({ id: `minutes-${ymdKey(mn)}`, time: etToUtc(mn, 14 * 60), kind: 'minutes', title: '연합준비은행 회의록 공개', detail: '3주 전 회의의 논의 내용', tickers: [], importance: 2 });
  }
  return out;
}

// ── 원자재 정기 일정 (엔진 news.ts가 실제 처리) ──
function commodityFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  if (m % 3 === 0) {
    const d = nthWeekdayOf(y, m, 4, 2);
    out.push({ id: `wakanda-${ymdKey(d)}`, time: etToUtc(d, 10 * 60), kind: 'commodity', title: '와칸다 수출청 쿼터 회의', detail: '비브라늄(VIB) 다음 분기 수출 쿼터 결정', tickers: [], importance: 3 });
  }
  if (m % 3 === 1) {
    const d = nthWeekdayOf(y, m, 3, 3);
    out.push({ id: `rdaguide-${ymdKey(d)}`, time: etToUtc(d, 16 * 60 + 30), kind: 'commodity', title: 'RDA 언옵테늄 생산 가이던스', detail: '다음 분기 UNO 생산 계획', tickers: ['RDA'], importance: 2 });
  }
  return out;
}

// ── 옵션 만기·선물 롤오버 (엔진 futuresNews.ts가 처리) ──
function opexFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  const d = opexDayOf(y, m);
  const quad = m % 3 === 0;
  out.push({
    id: `opex-${ymdKey(d)}`,
    time: etToUtc(d, 9 * 60 + 30),
    kind: 'opex',
    title: quad ? `옵션 만기 · ${m}월 (선물과 동시 만기)` : `옵션 만기 · ${m}월`,
    detail: quad ? '지수 옵션·주식 옵션 만기. 같은 날 지수 선물도 끝나 장 마감 단일가에 거래가 몰린다' : '지수·주식 옵션 만기. 장 마감 무렵 거래가 몰린다',
    tickers: [],
    importance: quad ? 3 : 2,
  });
  if (quad) {
    const code = `NQ${'HMUZ'[m / 3 - 1]}${String(d.y % 100).padStart(2, '0')}`;
    out.push({
      id: `futexp-${ymdKey(d)}`,
      time: etToUtc(d, 9 * 60 + 30),
      kind: 'futexp',
      title: `선물 만기 · NACSQ 선물 ${m}월물 (${code})`,
      detail: '지수 선물 최종 거래일. 아침 시가로 최종 정산한다. 장 마감 뒤 지수 정기변경',
      tickers: [],
      importance: 3,
    });
    const roll = addDays(d, -8);
    out.push({ id: `roll-${ymdKey(roll)}`, time: etToUtc(roll, 8 * 60), kind: 'futexp', title: 'NQ 선물 롤오버', detail: '거래가 다음 분기물로 넘어간다', tickers: [], importance: 1 });
  }
  return out;
}

// ── 13F 기관 공시 마감: 분기 끝에서 45일 (기사는 filingNews.ts) ──
function filingFor(y: number, m: number): CalEvent[] {
  if (m % 3 !== 2) return [];
  const q = quarterOf({ y, m, d: 1 }) - 1;
  const end = quarterEnd(q);
  return [{ id: filingEventId(q), time: etToUtc(deadline(q), 17 * 60 + 30), kind: 'filing', title: `${quarterName(q)} 기관 공시 마감 (13F)`, detail: `기관과 상장사가 ${end.m}월 ${end.d}일에 갖고 있던 주식을 공개한다. 헤지펀드와 상장사는 마감 직전에 몰린다`, tickers: [], importance: 2 }];
}

/** 주간 원유 재고 (매주 수요일 10:30 뉴욕) */
function oilFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  for (let n = 1; n <= 5; n++) {
    const wd = nthWeekdayOf(y, m, 3, n);
    if (wd.d > new Date(Date.UTC(y, m, 0)).getUTCDate()) break;
    if (isTradingDay(wd)) out.push({ id: `oil-${ymdKey(wd)}`, time: etToUtc(wd, 10 * 60 + 30), kind: 'commodity', title: '주간 원유 재고 발표', detail: '연합 에너지청 · 원유(CL) 선물이 바로 반응', tickers: [], importance: 1 });
  }
  return out;
}

// ── 대통령 일정 (엔진 president.ts가 성명을 낸다) ──
// 주마다 연설·회견 1~2번. 무슨 말이 나올지는 그때 정해진다.
const PRES_SPEECH: { title: string; detail: string; min: number }[] = [
  { title: '스트랜드 대통령 대국민 카이랄 연설', detail: '카이랄망 생중계 · 재건·연결 정책 언급 예상', min: 20 * 60 },
  { title: '스트랜드 대통령 집무실 기자회견', detail: '재건 예산·외교 질문 예상', min: 14 * 60 },
  { title: '스트랜드 대통령 노트 시티 순방', detail: '현지 연설 · 지역 인프라 발표 가능성', min: 11 * 60 },
  { title: '스트랜드 대통령 기업인 간담회', detail: '브리지스·조달 협력사 대표 참석', min: 10 * 60 + 30 },
  { title: '스트랜드 대통령 행정명령 서명식', detail: '서명 뒤 짧은 질의응답', min: 13 * 60 },
  { title: '스트랜드 대통령 재건본부 회의 주재', detail: '노트 시티 재건 일정 점검 · 예산 집행 지시 가능성', min: 9 * 60 + 30 },
  { title: '스트랜드 대통령 국가안보회의 주재', detail: '외곽 성계·옴닉 위협 보고 · 회의 뒤 대변인 브리핑', min: 15 * 60 },
  { title: '스트랜드 대통령 연합의회 지도부 회동', detail: '예산·법안 협상 · 회동 뒤 공동 회견 가능성', min: 11 * 60 + 30 },
  { title: '스트랜드 대통령 재난 현장 방문', detail: '시간비·좌초 피해 지역 · 긴급 지원 발표 가능성', min: 12 * 60 },
];

/** 정상회의 날짜: 연도별로 정해진 날, 없으면 규칙 */
const SUMMIT_DATES: Record<string, Record<number, [number, number]>> = {
  g20: { 2025: [11, 22], 2026: [12, 14], 2027: [11, 27] },
  g7: { 2026: [6, 15] },
  apec: { 2026: [11, 18] },
  nato: { 2026: [7, 7] },
};
function summitStart(key: string, y: number): YMD {
  const fixed = SUMMIT_DATES[key]?.[y];
  if (fixed) return { y, m: fixed[0], d: fixed[1] };
  if (key === 'g20') return nthWeekdayOf(y, 11, 6, 3);
  if (key === 'g7') return nthWeekdayOf(y, 6, 1, 2);
  if (key === 'apec') return nthWeekdayOf(y, 11, 3, 2);
  if (key === 'nato') return nthWeekdayOf(y, 7, 2, 2);
  return { y, m: 1, d: 1 };
}

const SUMMIT_HOST_RULE: Record<string, string> = { g20: '의장국 도시', g7: '의장국 도시', apec: '의장국 도시', nato: '브뤼셀', senate: '원로원 궤도 회의장', vibranium: '와칸다 비르닌 자나', chiral: 'NUCA 캐피털 노트 시티', peace: '중립 성계 만달로어' };
export function summitHost(key: string, y: number): string {
  return SUMMIT_HOSTS[key]?.[y] ?? SUMMIT_HOST_RULE[key] ?? 'NUCA 캐피털 노트 시티';
}

function summitEvents(key: string, start: YMD, days: number, title: string, detail: string, importance: 1 | 2 | 3 = 3): CalEvent[] {
  const end = addDays(start, days - 1);
  const id = `summit-${key}-${ymdKey(start)}`;
  return [
    { id: `${id}-open`, time: etToUtc(start, 9 * 60), kind: 'summit', title: `${title} 개막`, detail, tickers: [], importance: 2, summit: key, phase: 'open' },
    { id: `${id}-close`, time: etToUtc(end, 17 * 60), kind: 'summit', title: `${title} 폐막 · 공동선언`, detail, tickers: [], importance, summit: key, phase: 'close' },
  ];
}

function presidentFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  for (let d = 1; d <= last; d++) {
    const ymd = { y, m, d };
    const w = dow(ymd);
    if (w === 0 || w === 6) continue;
    const h = hash01(`pres-${ymdKey(ymd)}`);
    // 평일 약 30% (주 1.5회)
    if (h < 0.3) {
      const sp = PRES_SPEECH[Math.floor(pick01(`pres-k-${ymdKey(ymd)}`) * PRES_SPEECH.length)];
      out.push({ id: `pres-${ymdKey(ymd)}`, time: etToUtc(ymd, sp.min), kind: 'president', title: sp.title, detail: sp.detail, tickers: [], importance: 2 });
    }
  }
  // 연합 국정연설 (2월 첫째 화요일 21시)
  if (m === 2) {
    const d = nthWeekdayOf(y, 2, 2, 1);
    out.push({ id: `pres-sotu-${ymdKey(d)}`, time: etToUtc(d, 21 * 60), kind: 'president', title: '스트랜드 대통령 연합 국정연설', detail: '연합의회 합동회의 · 한 해 예산·정책 방향', tickers: [], importance: 3 });
  }
  return out;
}

/** 정상회의 일정 (다자 회의 + 달마다 양자 회담 하나) */
function summitsFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  const multi = (key: string, start: YMD) => {
    if (start.m !== m) return;
    const s = SUMMITS[key];
    out.push(...summitEvents(key, start, s.days, s.name, `${summitHost(key, y)} · ${s.detail}`));
  };
  for (const k of ['g20', 'g7', 'apec', 'nato']) multi(k, summitStart(k, y));
  if (m === 3 || m === 9) multi('senate', nthWeekdayOf(y, m, 2, 3));
  if (m === 10) multi('vibranium', nthWeekdayOf(y, 10, 4, 1));
  if (m === 5) multi('chiral', nthWeekdayOf(y, 5, 2, 2));
  // 평화회담: 분기마다 35% 확률로 열린다
  if (m % 3 === 2 && pick01(`peace-${y}-${m}`) < 0.35) multi('peace', nthWeekdayOf(y, m, 4, 3));
  // 양자 정상회담
  const bi = LEADERS.filter((l) => l.key !== 'cis' && l.key !== 'talokan');
  const who = bi[Math.floor(pick01(`summit-who-${y}-${m}`) * bi.length)];
  const sd = nextTradingDay(nthWeekdayOf(y, m, 2 + Math.floor(pick01(`summit-w-${y}-${m}`) * 3), 2 + Math.floor(pick01(`summit-n-${y}-${m}`) * 2)));
  out.push(...summitEvents(`bi:${who.key}`, sd, 1, `스트랜드 대통령 · ${who.nation} ${who.name} ${who.title} 정상회담`, `${pick01(`summit-at-${y}-${m}`) < 0.5 ? 'NUCA 캐피털 노트 시티' : who.nation} · 무역·원자재·안보 논의`, 2));
  return out;
}

// ── 신규 상장 (엔진 ipo.ts가 진행한다) ──
function listingsFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  for (const l of LISTINGS) {
    const t = l.company.ticker;
    const times = ipoTimes(l);
    for (const stage of stagesOf(l)) {
      if (stage === 'deal') continue;
      const et = etWall(times[stage]);
      if (et.y !== y || et.m !== m) continue;
      out.push({
        id: `ipo-${t}-${stage}`,
        time: times[stage],
        kind: 'ipo',
        title: stage === 'cross' ? `${l.nick}(${t}) NACSQ 첫 거래` : `${l.nick} ${STAGE_INFO[stage].name}`,
        detail: stage === 'cross' && !l.transfer ? '모인 주문을 한 가격에 체결해 시초가를 정한다' : l.company.role,
        tickers: times[stage] >= times.cross ? [t] : [],
        importance: l.transfer ? (stage === 'cross' ? 2 : 1) : stage === 'cross' || stage === 'price' || stage === 's1' ? 3 : stage === 'review' || stage === 'close' || stage === 'quiet' ? 1 : 2,
        ipo: t,
        stage,
      });
    }
  }
  for (const v of Object.values(VENUES)) {
    const ls = LISTINGS.filter((l) => l.transfer?.venue === v.key);
    const d = parseYmd(v.deal);
    if (!ls.length || d.y !== y || d.m !== m) continue;
    out.push({ id: `venue-${v.key}`, time: ipoTimes(ls[0]).deal, kind: 'ipo', title: `새해맞이 NACSQ·${v.name} 통합 발표`, detail: `상장사 ${ls.length}곳이 차례로 NACSQ로 옮겨 온다`, tickers: [], importance: 3 });
  }
  for (const e of ETF_EVENTS) {
    const et = etWall(e.time);
    if (et.y === y && et.m === m) out.push(e);
  }
  return out;
}
const ETF_EVENTS: CalEvent[] = [
  { id: 'etf-ann', time: ETF_ANNOUNCE, kind: 'ipo', title: '레버리지·테마 ETF 출시 발표', detail: '새해 첫 거래일에 ETF 15종이 새로 나온다', tickers: [], importance: 3 },
  { id: 'etf-open', time: ETF_LAUNCH, kind: 'ipo', title: '레버리지·테마 ETF 15종 첫 거래', detail: 'NACSQ 2배·3배·인버스, 스타크·사이버다인 2배, 테마 5종이 정규장 개장과 함께 나온다', tickers: [], importance: 3, known: ETF_ANNOUNCE },
];

/** 한 회사의 일정. 상장하기 전 날짜면 뺀다 */
const ONE_COMPANY = new Set<EventKind>(['earnings', 'company', 'agm', 'hearing', 'review']);

const monthCache = new Map<string, CalEvent[]>();

export function eventsOfMonth(y: number, m: number): CalEvent[] {
  const key = `${y}-${m}`;
  let v = monthCache.get(key);
  if (!v) {
    v = [...earningsFor(y, m), ...companyEventsFor(y, m), ...agmFor(y, m), ...hearingsFor(y, m), ...reviewsFor(y, m), ...civicFor(y, m), ...macroFor(y, m), ...commodityFor(y, m), ...opexFor(y, m), ...filingFor(y, m), ...oilFor(y, m), ...presidentFor(y, m), ...summitsFor(y, m), ...listingsFor(y, m)].filter((e) => e.kind === 'ipo' || !ONE_COMPANY.has(e.kind) || listedAt(e.tickers[0], e.time)).sort((a, b) => a.time - b.time);
    // 이 달에 속하는 것만 (공휴일로 밀린 일정은 그대로 둔다)
    monthCache.set(key, v);
    if (monthCache.size > 48) monthCache.delete(monthCache.keys().next().value!);
  }
  return v;
}

/** [from, to) 사이 일정 */
export function eventsBetween(from: number, to: number): CalEvent[] {
  const a = etWall(from - 40 * DAY);
  const b = etWall(to);
  const out: CalEvent[] = [];
  let y = a.y;
  let m = a.m;
  while (y < b.y || (y === b.y && m <= b.m)) {
    for (const e of eventsOfMonth(y, m)) if (e.time >= from && e.time < to) out.push(e);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out.sort((x, z) => x.time - z.time);
}

/** 상장 계획이 아직 알려지지 않은 회사의 일정인가. 달력과 예고 기사에서는 알려진 뒤에만 보여 준다 */
export function isKnown(e: CalEvent, now: number): boolean {
  const l = listingOf(e.ipo ?? (ONE_COMPANY.has(e.kind) ? e.tickers[0] : ''));
  if (l) return ipoTimes(l).draft <= now;
  return e.kind !== 'ipo' || (e.known ?? e.time) <= now;
}

/** 종목의 다음 일정들 */
export function upcomingFor(ticker: string, now: number, days = 120): CalEvent[] {
  return eventsBetween(now, now + days * DAY).filter((e) => e.tickers.includes(ticker) && (e.kind !== 'conference' || e.tickers.length < 12));
}

// ── 예상치 (엔진과 화면이 같은 값을 쓰도록 시드로 정한다) ──
const STREAM_EVENT = strKey('scheduled-event');

export function eventRng(seed: number, id: string, salt = 0): Rng {
  return Rng.of(seed, STREAM_EVENT, strKey(id), salt);
}

/** 경제 지표 컨센서스 */
export function macroConsensus(seed: number, ev: CalEvent): number {
  const info = MACRO[ev.code!];
  const r = eventRng(seed, ev.id, 1);
  const v = info.base + info.sd * 0.8 * r.normal();
  return Math.round(v * 10) / 10;
}

/** 실적 컨센서스 EPS (분기). PER과 성장률로 대략 잡는다 */
export function epsConsensus(ticker: string, price: number): number {
  const c = ALL_COMPANIES[ALL_INDEX[ticker]];
  const per = 16 + c.growth * 140 + c.idio * 10;
  return Math.max(0.01, Math.round((price / per / 4) * 100) / 100);
}

/** 매출 컨센서스 (억 NUD, 분기) */
export function revenueConsensus(ticker: string, price: number): number {
  const c = ALL_COMPANIES[ALL_INDEX[ticker]];
  const cap = c.capT * 1e12 * (price / c.price);
  const ps = 3 + c.growth * 40;
  return Math.round(cap / ps / 4 / 1e8);
}

export const PREVIEW_LEAD = { earnings: 14 * HOUR, macro: 15 * HOUR, rate: 20 * HOUR, event: 18 * HOUR } as const;
