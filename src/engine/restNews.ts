// 주말·휴장일 뉴스 (REST_FROM부터). 빈도는 현실에 맞춘다: 큰 회사 한 곳을 다룬 매체 기사는 주말 하루가 평일 하루의 3분의 1쯤이고,
// 공시 접수·경제 지표·관보는 쉰다. 그래서 회사 기사는 사고·소문 같은 돌발만 남기고, 빈자리는 읽을거리와 다음 주 일정으로 채운다.
import { BAR_MS, DAY, addDays, dow, etToUtc, etWall, holidayName, isTradingDay, kstWall, nextOpen, type YMD } from './calendar';
import { COMPANIES, N } from './data/companies';
import { SPOKES, fits } from './data/companyTraits';
import { CITY_FEATURES, COMPANY_FEATURES, HOLIDAY_FEATURES, type RestKind } from './data/restNews';
import { eventsBetween, type CalEvent } from './events';
import { emit, pickFresh, type NewsContext } from './news';
import { REST_FROM, kstDayHour, type RestDay } from './restDay';
import { Rng, strKey } from './rng';
import { companyVars } from './stories';
import { fillLine } from './talk/dsl';
import type { NewsItem } from './types';

const STREAM_REST = strKey('rest-news');

/** 쉬는 날 하루에 나오는 읽을거리 수 (정리·일정 기사 제외) */
const FEATURES = { weekend: 6, holiday: 6.5 };
/** 읽을거리가 나오는 뉴욕 시각대: 새벽은 뜸하고 아침부터 저녁까지 고르다 */
const hourWeight = (hh: number) => (hh < 6 ? 0.5 : hh < 22 ? 1.2 : 0.9);

function tell(ctx: NewsContext, time: number, kind: RestKind, spec: { category: NewsItem['category']; source: string; headline: string; body: string; certainty?: NewsItem['certainty']; importance?: 1 | 2 }, ticker?: string): void {
  const item = emit(ctx, { time, certainty: '보도', ...spec });
  item.rest = kind;
  if (ticker) item.tickers = [ticker];
}

/** 휴장일은 평일이라 '주말'이 들어간 기사를 쓰지 않는다 */
const dayFits = (f: { h: string; b: string }, holiday: string | null) => !holiday || !/주말|토요일|일요일/.test(f.h + f.b);
/** 본거지가 도시 이름이 아니거나 회사 이름과 겹치면 '{city}' 기사를 쓰지 않는다 */
const NOT_CITY = /계열|조선구|궤도|단지|시설|기지/;

function companyFeature(ctx: NewsContext, rng: Rng, time: number, holiday: string | null): void {
  const t = COMPANIES[rng.int(0, N - 1)].ticker;
  const slots = companyVars(t);
  const list = COMPANY_FEATURES.filter((f) => dayFits(f, holiday) && fits(t, f.need, f.avoid) && !((f.h + f.b).includes('{city}') && (NOT_CITY.test(slots.city) || slots.city.includes(slots.name))) && (!f.boss || (SPOKES[t] && SPOKES[t] !== '회사 대변인')));
  if (!list.length) return;
  // 같은 틀은 회사가 달라도 한동안 다시 쓰지 않는다
  const f = pickFresh(ctx.state, rng, list, (x) => `rest|${x.h}`, time, 14 * DAY);
  tell(ctx, time, f.kind, { category: 'company', source: rng.pick(['데일리 뷰글', '브리지스 카이랄 속보', '외곽 성계 방송']), headline: fillLine(f.h, slots, rng)!, body: fillLine(f.b, slots, rng)! }, t);
}

function cityFeature(ctx: NewsContext, rng: Rng, time: number, holiday: string | null, own: boolean): void {
  const f = pickFresh(ctx.state, rng, own ? HOLIDAY_FEATURES : CITY_FEATURES.filter((x) => dayFits(x, holiday)), (x) => `rest|${x.h}`, time, 28 * DAY);
  const slots = { hol: holiday ?? undefined };
  tell(ctx, time, f.kind, { category: 'sector', source: f.source, headline: fillLine(f.h, slots, rng)!, body: fillLine(f.b, slots, rng)! });
}

const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(2)}%`;

/** 토요일 아침: 지난주 정리 */
function weekRecap(ctx: NewsContext, sat: YMD, time: number): void {
  const closes = ctx.state.futures?.closes ?? [];
  let days = 0;
  for (let k = 1; k <= 5; k++) if (isTradingDay(addDays(sat, -k))) days++;
  if (!days || closes.length <= days) return;
  const now = closes[closes.length - 1];
  const chg = now / closes[closes.length - 1 - days] - 1;
  tell(ctx, time, 'weekrecap', {
    category: 'market',
    source: 'NACSQ 시황',
    headline: `[한 주 정리] NACSQ Composite 주간 ${pct(chg)}… 거래일 ${days}일`,
    body: `지수는 ${now.toLocaleString('en-US', { maximumFractionDigits: 0 })}에서 한 주를 마쳤다. 마지막 거래일에는 ${pct(ctx.state.futures?.dayChg ?? 0)} 움직였다. 비브라늄은 ${Math.round(ctx.state.vib.display).toLocaleString('en-US')} NUD, 언옵테늄은 ${Math.round(ctx.state.uno.display).toLocaleString('en-US')} NUD다.`,
    certainty: '공식',
  });
}

const label = (e: CalEvent) => e.title.split(' · ')[0].replace(/ 발표$/, '').replace(/\(.*?\)/g, '').trim();

/** 일요일 아침: 다음 주 일정. 무게가 큰 것부터 고르고 날짜순으로 적는다 */
function weekAhead(ctx: NewsContext, sun: YMD, time: number): void {
  const to = etToUtc(addDays(sun, 6), 0);
  const seen = new Set<string>();
  const list = eventsBetween(time, to)
    .filter((e) => e.importance >= 2 && ['earnings', 'macro', 'rate', 'minutes', 'hearing', 'review', 'ipo', 'summit', 'gov'].includes(e.kind) && !seen.has(label(e)) && !!seen.add(label(e)))
    .sort((a, b) => b.importance - a.importance || a.time - b.time)
    .slice(0, 4)
    .sort((a, b) => a.time - b.time);
  const off: string[] = [];
  for (let k = 1; k <= 5; k++) {
    const d = addDays(sun, k);
    const h = holidayName(d);
    if (h) off.push(`뉴욕 날짜 ${d.d}일은 ${h} 휴장`);
  }
  if (!list.length && !off.length) return;
  const when = (e: CalEvent) => {
    const k = kstWall(e.time);
    return `${k.m}월 ${k.d}일 ${label(e)}`;
  };
  const top = [...list].sort((a, b) => b.importance - a.importance || a.time - b.time).slice(0, 2).map(label);
  tell(ctx, time, 'weekahead', {
    category: 'macro',
    source: '연합 경제 캘린더',
    headline: top.length ? `[다음 주 일정] ${top.join(', ')}` : `[다음 주 일정] ${off[0]}`,
    body: `${list.length ? `한국 시각으로 ${list.map(when).join(', ')} 순서다.` : ''}${off.length ? ` ${off.join(', ')}이다.` : ''}`.trim(),
    certainty: '공식',
    importance: 2,
  });
}

/** 휴장일의 장이 열렸어야 할 때 (뉴욕 전날 20시, 한국은 그날 오전): 휴장 안내 */
function holidayNotice(ctx: NewsContext, name: string, time: number): void {
  const next = kstDayHour(nextOpen(time));
  tell(ctx, time, 'holnotice', {
    category: 'market',
    source: 'NACSQ 시황',
    headline: `${name} NACSQ 휴장… 다음 거래는 ${next.dow} ${next.hour}`,
    body: '주식과 옵션 거래가 모두 쉰다. 데이마켓과 프리마켓도 열리지 않는다. 시각은 한국 기준이다.',
    certainty: '공식',
  });
}

/** 한 바의 쉬는 날 뉴스. rest가 없으면 휴장 안내만 본다 */
export function stepRestNews(ctx: NewsContext, rest: RestDay | null): void {
  const { state, t0, bar } = ctx;
  if (t0 < REST_FROM) return;
  const w = etWall(t0);
  const day = { y: w.y, m: w.m, d: w.d };
  if (w.minuteOfDay === 20 * 60) {
    const tomorrow = addDays(day, 1);
    const name = holidayName(tomorrow);
    if (name && dow(tomorrow) % 6 !== 0) holidayNotice(ctx, name, t0);
  }
  if (!rest) return;
  const rng = Rng.of(state.seed, STREAM_REST, bar);
  if (w.dow === 6 && w.minuteOfDay === 8 * 60) weekRecap(ctx, day, t0 + rng.int(0, 299) * 1000);
  if (w.dow === 0 && w.minuteOfDay === 7 * 60) weekAhead(ctx, day, t0 + rng.int(0, 299) * 1000);
  const rate = (rest.holiday ? FEATURES.holiday : FEATURES.weekend) * hourWeight(w.hh) * (BAR_MS / DAY);
  if (!rng.chance(rate)) return;
  const time = t0 + rng.int(0, 299) * 1000;
  if (rest.holiday && rng.chance(0.4)) cityFeature(ctx, rng, time, rest.holiday, true);
  else if (rng.chance(0.45)) cityFeature(ctx, rng, time, rest.holiday, false);
  else companyFeature(ctx, rng, time, rest.holiday);
}

