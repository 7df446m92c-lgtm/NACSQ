// 주말·휴장일 뉴스 (REST_FROM부터). 빈도는 현실에 맞춘다: 큰 회사 한 곳을 다룬 매체 기사는 주말 하루가 평일 하루의 3분의 1쯤이고,
// 공시 접수·경제 지표·관보는 쉰다. 그래서 회사 기사는 사고·소문 같은 돌발만 남기고, 빈자리는 읽을거리와 다음 주 일정으로 채운다.
import { BAR_MS, DAY, addDays, dow, etToUtc, etWall, holidayName, isTradingDay, kstWall, nextOpen, type YMD } from './calendar';
import { COMPANIES, N, SECTORS, SECTOR_LIST } from './data/companies';
import { COMPANY_PAST } from './data/companyPast';
import { SPOKES, fits } from './data/companyTraits';
import { CITY_FEATURES, COMPANY_FEATURES, HOLIDAY_FEATURES } from './data/restNews';
import { DARK_FROM } from './dark';
import { COZY, DARK_CITY_FEATURES, DARK_COMPANY_FEATURES } from './dark/features';
import { shortName } from './data/nicknames';
import { eventsBetween, isKnown, type CalEvent } from './events';
import { emit, pickFresh, type NewsContext } from './news';
import { REST_FROM, kstDayHour, type RestDay } from './restDay';
import { placeStands } from './places';
import { Rng, strKey } from './rng';
import { companyVars } from './stories';
import { fillLine, type Slots } from './talk/dsl';
import type { NewsItem } from './types';

const STREAM_REST = strKey('rest-news');

/** 쉬는 날 하루에 나오는 읽을거리 수 (정리·일정 기사 제외) */
const FEATURES = { weekend: 6, holiday: 6.5 };
/** 읽을거리가 나오는 뉴욕 시각대: 새벽은 뜸하고 아침부터 저녁까지 고르다 */
const hourWeight = (hh: number) => (hh < 6 ? 0.5 : hh < 22 ? 1.2 : 0.9);

function tell(ctx: NewsContext, time: number, kind: string, spec: { category: NewsItem['category']; source: string; headline: string; body: string; certainty?: NewsItem['certainty']; importance?: 1 | 2 }, tickers?: string[]): void {
  const item = emit(ctx, { time, certainty: '보도', ...spec });
  item.rest = kind;
  if (tickers) item.tickers = tickers;
}

/** 휴장일은 평일이라 '주말'이 들어간 기사를 쓰지 않는다 */
const dayFits = (f: { h: string; b: string }, holiday: string | null) => !holiday || !/주말|토요일|일요일/.test(f.h + f.b);
/** 만조의 날은 도시들이 이동을 멈추는 날이라 귀성·이동 행렬 기사를 쓰지 않는다 */
export const holidayFits = (f: { id: string }, holiday: string | null) => !(holiday === '만조의 날' && f.id === 'f-htravel');
/** 본거지가 도시 이름이 아니거나 회사 이름과 겹치면 '{city}' 기사를 쓰지 않는다 */
const NOT_CITY = /계열|계보|이사회|본부|조선구|궤도|단지|시설|기지|\(/;

/** 문단마다 자리표를 채운다. 값이 없는 문단은 뺀다 */
const story = (b: string, slots: Slots, rng: Rng): string => b.split('\n').map((p) => fillLine(p, slots, rng)).filter(Boolean).join('\n');

/** DARK_FROM부터는 지나치게 평화로운 기사를 빼고 어두운 기사를 더한다 */
const mixed = <T extends { id: string }>(list: readonly T[], dark: readonly T[], time: number): T[] => (time < DARK_FROM ? [...list] : [...list.filter((f) => !COZY.has(f.id)), ...dark]);

function companyFeature(ctx: NewsContext, rng: Rng, time: number, holiday: string | null): void {
  const t = COMPANIES[rng.int(0, N - 1)].ticker;
  const slots = companyVars(t);
  const list = mixed(COMPANY_FEATURES, DARK_COMPANY_FEATURES, time).filter((f) => placeStands(ctx.state, f.h + f.b.replaceAll('{site}', slots.site).replaceAll('{city}', slots.city), time) && dayFits(f, holiday) && fits(t, f.need, f.avoid) && !f.skip?.includes(t) && !((f.h + f.b).includes('{city}') && (NOT_CITY.test(slots.city) || slots.city.includes(slots.name))) && (!f.boss || (SPOKES[t] && SPOKES[t] !== '회사 대변인')));
  if (!list.length) return;
  // 같은 틀은 회사가 달라도 한동안 다시 쓰지 않는다
  const f = pickFresh(ctx.state, rng, list, (x) => `rest|${x.h}`, time, 14 * DAY);
  // 시설 이름에 회사 이름이 들어 있으면 두 번 적지 않는다 (오스코프 타워 실험실)
  const once = (x: string) => (slots.site.includes(slots.name) ? x.replaceAll('{name} {site}', '{site}') : x);
  tell(ctx, time, f.id, { category: 'company', source: rng.pick(['데일리 뷰글', '브리지스 카이랄 속보', '외곽 성계 방송']), headline: fillLine(once(f.h), slots, rng)!, body: story(once(f.b), { ...slots, past: placeStands(ctx.state, COMPANY_PAST[t] ?? '', time) ? COMPANY_PAST[t] : undefined }, rng) }, [t]);
}

function cityFeature(ctx: NewsContext, rng: Rng, time: number, holiday: string | null, own: boolean): void {
  const stands = (x: { source: string; h: string; b: string }) => placeStands(ctx.state, `${x.source} ${x.h} ${x.b}`, time);
  const f = pickFresh(ctx.state, rng, own ? HOLIDAY_FEATURES.filter((x) => holidayFits(x, holiday) && stands(x)) : mixed(CITY_FEATURES, DARK_CITY_FEATURES, time).filter((x) => dayFits(x, holiday) && stands(x)), (x) => `rest|${x.h}`, time, 28 * DAY);
  const slots = { hol: holiday ?? undefined };
  tell(ctx, time, f.id, { category: time < DARK_FROM ? 'sector' : 'society', source: f.source, headline: fillLine(f.h, slots, rng)!, body: story(f.b, slots, rng) });
}

const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(2)}%`;

/** 토요일 아침: 지난주 정리 */
function weekRecap(ctx: NewsContext, sat: YMD, time: number): void {
  const closes = ctx.state.futures?.closes ?? [];
  let days = 0;
  for (let k = 1; k <= 5; k++) if (isTradingDay(addDays(sat, -k))) days++;
  if (!days || closes.length <= days) return;
  const week = closes.slice(-1 - days);
  const now = week[days];
  const chg = now / week[0] - 1;
  const daily = week.slice(1).map((x, k) => x / week[k] - 1);
  const paras = [
    `NACSQ Composite는 ${now.toLocaleString('en-US', { maximumFractionDigits: 0 })}에서 한 주를 마쳤다. 거래일 ${days}일 동안 ${pct(chg)} 움직였다. ${days > 1 ? `하루씩 보면 ${daily.map(pct).join(', ')} 순서다.` : ''}`.trim(),
  ];
  const moves = weekMoves(ctx, days);
  if (moves.length > 1) {
    const best = moves[0];
    const worst = moves[moves.length - 1];
    const up = moves.filter((m) => m.chg > 0).length;
    paras.push(`${moves.length}개 회사 가운데 ${up}곳이 오르고 ${moves.filter((m) => m.chg < 0).length}곳이 내렸다. 가장 많이 오른 곳은 ${best.name}(${pct(best.chg)}), 가장 부진한 곳은 ${worst.name}(${pct(worst.chg)})다.`);
    paras.push([best, worst].map((m, k) => why(ctx, m, time, k ? -1 : 1)).filter(Boolean).join(' '));
    const sectors = SECTOR_LIST.map((code) => {
      const ms = moves.filter((m) => COMPANIES[m.i].sector === code);
      const cap = ms.reduce((a, m) => a + COMPANIES[m.i].capT, 0);
      return { name: SECTORS[code], n: ms.length, chg: cap ? ms.reduce((a, m) => a + COMPANIES[m.i].capT * m.chg, 0) / cap : 0 };
    }).filter((x) => x.n).sort((a, b) => b.chg - a.chg);
    const low = sectors[sectors.length - 1];
    paras.push(`업종으로 나누면 ${sectors[0].name} 업종(${pct(sectors[0].chg)})이 앞섰고 ${low.name} 업종(${pct(low.chg)})이 가장 뒤처졌다. 회사 크기를 반영해 평균을 낸 값이다.`);
  }
  paras.push(`원자재는 비브라늄이 ${Math.round(ctx.state.vib.display).toLocaleString('en-US')} NUD, 언옵테늄이 ${Math.round(ctx.state.uno.display).toLocaleString('en-US')} NUD에서 한 주를 마쳤다.`);
  tell(
    ctx,
    time,
    'weekrecap',
    { category: 'market', source: 'NACSQ 시황', headline: `[한 주 정리] NACSQ Composite 주간 ${pct(chg)}… 거래일 ${days}일`, body: paras.filter(Boolean).join('\n'), certainty: '공식' },
    // 앞에 적은 회사가 댓글에서 '이번 주 가장 많이 오른 곳'이 된다
    moves.length > 1 && moves[0].chg > 0 ? [COMPANIES[moves[0].i].ticker, COMPANIES[moves[moves.length - 1].i].ticker] : undefined,
  );
}

interface Move {
  i: number;
  name: string;
  chg: number;
}

/** 지난 한 주(거래일 days일) 회사별 등락, 많이 오른 순서 */
function weekMoves(ctx: NewsContext, days: number): Move[] {
  if (!ctx.past) return [];
  const out: Move[] = [];
  for (let i = 0; i < N; i++) {
    const { close } = ctx.past(i);
    // 이번 주에 상장한 회사는 견줄 지난주 종가가 없다
    if (close.length <= days) continue;
    out.push({ i, name: shortName(COMPANIES[i].ticker, COMPANIES[i].name), chg: close[close.length - 1] / close[close.length - 1 - days] - 1 });
  }
  return out.sort((a, b) => b.chg - a.chg);
}

/** 그 주에 나온 소식 가운데 움직인 방향과 맞는 것 */
function why(ctx: NewsContext, m: Move, time: number, dir: 1 | -1): string {
  const c = ctx.state.stocks[m.i].lastCause;
  if (!c || c.dir !== dir || Math.sign(m.chg) !== dir || time - c.time > 6 * DAY) return '';
  const rumor = c.headline.startsWith('[루머] ');
  return `${m.name} 쪽에서는 "${c.headline.replace('[루머] ', '').replace(/"/g, "'")}" ${rumor ? '소문이 돌았다' : '소식이 있었다'}.`;
}

const label = (e: CalEvent) => e.title.split(' · ')[0].replace(/ 발표$/, '').replace(/\(.*?\)/g, '').trim();

/** 일정마다 덧붙이는 설명. 무엇을 보면 되는지 한 줄로 쓴다 */
const NOTES: [RegExp, string][] = [
  [/물가/, '예상보다 높게 나오면 연합준비은행이 금리를 내리기 어려워진다.'],
  [/고용/, '늘어난 일자리 수와 함께 지난달 수정치도 나온다.'],
  [/^minutes/, '위원들의 의견이 어디서 갈렸는지 볼 수 있다.'],
  [/^rate/, '결정 이유를 적은 성명이 함께 나온다.'],
  [/^earnings/, '지난 분기 숫자와 다음 분기 전망이 같이 나온다.'],
  [/^hearing/, '의원들의 질문과 출석자의 답변이 공개된다.'],
];

/** 일요일 아침: 다음 주 일정. 무게가 큰 것부터 고르고 날짜순으로 적는다 */
function weekAhead(ctx: NewsContext, sun: YMD, time: number): void {
  const to = etToUtc(addDays(sun, 6), 0);
  const seen = new Set<string>();
  const list = eventsBetween(time, to)
    .filter((e) => isKnown(e, time))
    .filter((e) => e.importance >= 2 && ['earnings', 'macro', 'rate', 'minutes', 'hearing', 'review', 'ipo', 'summit', 'gov'].includes(e.kind) && !seen.has(label(e)) && !!seen.add(label(e)))
    .sort((a, b) => b.importance - a.importance || a.time - b.time)
    .slice(0, 5)
    .sort((a, b) => a.time - b.time);
  const off: string[] = [];
  for (let k = 1; k <= 5; k++) {
    const d = addDays(sun, k);
    const h = holidayName(d);
    if (h) off.push(`뉴욕 날짜 ${d.d}일은 ${h} 휴장`);
  }
  if (!list.length && !off.length) return;
  const line = (e: CalEvent) => {
    const k = kstWall(e.time);
    const at = kstDayHour(e.time);
    const note = NOTES.find(([re]) => re.test(`${e.kind} ${e.title}`))?.[1];
    return `${k.m}월 ${k.d}일 ${at.dow} ${at.hour.replace('오전 12시', '0시')}${k.mm ? ` ${k.mm}분` : ''}, ${label(e)}. ${[e.detail.replace(/[.]$/, ''), note].filter(Boolean).join('. ')}${note ? '' : '.'}`;
  };
  const top = [...list].sort((a, b) => b.importance - a.importance || a.time - b.time).slice(0, 2).map(label);
  tell(ctx, time, 'weekahead', {
    category: 'macro',
    source: '연합 경제 캘린더',
    headline: top.length ? `[다음 주 일정] ${top.join(', ')}` : `[다음 주 일정] ${off[0]}`,
    body: [list.length ? `다음 주에 챙겨 볼 일정 ${list.length}건을 날짜순으로 정리했다. 시각은 한국 기준이다.` : '', ...list.map(line), off.length ? `${off.join(', ')}이다. 그날은 주식과 옵션 거래가 모두 쉰다.` : ''].filter(Boolean).join('\n'),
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

