// 뉴스 줄거리 진행. 첫 기사가 나오면 줄거리를 하나 열어 두고, 며칠에 걸쳐 다음 기사를 내며 결말까지 간다.
// 줄거리는 상태(stories)에 남으므로 껐다 켜도 이어지고, 난수는 (시드, 줄거리, 몇 번째)로 정해져 언제 계산해도 같다.
import { BAR_MS, DAY, HOUR, etToUtc, etWall, isTradingDay } from '../calendar';
import { REST_FROM, restDayAt } from '../restDay';
import { eventsBetween } from '../events';
import { COMPANIES, TICKER_INDEX } from '../data/companies';
import { SPOKES, traitsOf } from '../data/companyTraits';
import { LISTINGS } from '../listings';
import { DARK_SCRIPTS, DARK_SECTOR_SCRIPTS, SOCIETY_NEWS, SOCIETY_SCRIPTS } from '../dark';
import { OWN_SCRIPTS } from '../own';
import { shortName } from '../data/nicknames';
import { wordFor } from '../data/recallWords';
import { ROLES, execOf, makeName } from '../data/people';
import { emit, labelFor, type NewsContext } from '../news';
import { placeStands } from '../places';
import { josa } from '../president';
import { Rng, strKey } from '../rng';
import { fillLine } from '../talk/dsl';
import { pickIssues } from '../ledger';
import type { AgmRecord, MarketState, NewsItem, Story } from '../types';
import { COMMON_STORIES } from './common';
import { COMPANY_STORIES1 } from './company1';
import { COMPANY_STORIES2 } from './company2';
import { branchMoves, parseStories, type Beat, type Script } from './dsl';
import { COMMODITY_STORIES, EVENT_STORIES, SECTOR_STORIES } from './world';

export const SCRIPTS: Record<Story['scope'], Script[]> = {
  company: parseStories([COMMON_STORIES, COMPANY_STORIES1, COMPANY_STORIES2, ...LISTINGS.flatMap((l) => l.stories ?? [])].join('\n')).concat(OWN_SCRIPTS, DARK_SCRIPTS),
  sector: parseStories(SECTOR_STORIES).concat(DARK_SECTOR_SCRIPTS),
  society: SOCIETY_SCRIPTS,
  vib: [],
  uno: [],
  event: parseStories(EVENT_STORIES),
};
SCRIPTS.vib = SCRIPTS.uno = parseStories(COMMODITY_STORIES);

const found = new Map<string, Script | undefined>();
/** 첫 기사 틀(제목)에 맞는 줄거리. 제목 전체가 같은 것이 먼저다 */
export function scriptFor(scope: Story['scope'], head: string): Script | undefined {
  const k = `${scope}|${head}`;
  if (!found.has(k)) found.set(k, SCRIPTS[scope].find((s) => s.key === head) ?? (scope === 'event' ? undefined : SCRIPTS[scope].find((s) => !s.key.includes('{') && head.includes(s.key))));
  return found.get(k);
}

const STREAM_STORY = strKey('story');

/** 줄거리 내내 같은 값을 쓰는 자리표: 숫자, 드나드는 임원 */
export function storyVars(state: MarketState, ticker: string | undefined, rng: Rng): Record<string, string> {
  const v: Record<string, string> = { n: String(rng.int(2, 40) * (rng.chance(0.3) ? 10 : 1)), p: String(rng.int(4, 14)), k: String(rng.int(2, 9)) };
  if (!ticker) return v;
  v.role = rng.pick(ROLES);
  v.ex = execOf(state, ticker, v.role);
  v.acting = makeName(ticker, rng, [v.ex]);
  v.new = makeName(ticker, rng, [v.ex, v.acting]);
  const tr = traitsOf(ticker);
  v.from = shortName(rng.pick(COMPANIES.filter((c) => c.ticker !== ticker && !tr.rival.includes(shortName(c.ticker, c.name)))).ticker, '');
  const spoke = SPOKES[ticker];
  v.boss = spoke && spoke !== '회사 대변인' ? spoke : `${execOf(state, ticker, '최고운영책임자')} 최고운영책임자`;
  return v;
}

/** 회사에 딸린 자리표 */
export function companyVars(ticker: string): Record<string, string> {
  const c = COMPANIES[TICKER_INDEX[ticker]];
  const tr = traitsOf(ticker);
  return { name: shortName(ticker, c.name), t: ticker, who: SPOKES[ticker] ?? '회사 대변인', city: c.home.split(',')[0], item: tr.item, unit: tr.unit, site: tr.site, client: tr.client, rival: tr.rival };
}

/** 하루 안에 이어지는 속보가 아니면 뉴욕 거래일 낮으로 옮긴다 (REST_FROM 전에는 평일이면 휴장일에도 냈다) */
function slot(t: number, urgent: boolean, rng: Rng): number {
  if (urgent) return t;
  let at = t;
  let w = etWall(at);
  while (w.dow === 0 || w.dow === 6 || (at >= REST_FROM && !isTradingDay(w))) w = etWall((at += DAY));
  if (w.hh >= 7 && w.hh < 18) return at;
  // 밤이면 그날 낮으로, 이미 지난 시각이 되지 않게 새벽은 같은 날 낮·늦은 밤은 조금 이른 시각으로
  return Math.max(etToUtc({ y: w.y, m: w.m, d: w.d }, rng.int(7 * 60, 17 * 60 + 50)), t - 12 * HOUR);
}

function plan(state: MarketState, st: Story, list: readonly Beat[], from: number): void {
  if (!list.length) return;
  const rng = Rng.of(state.seed, STREAM_STORY, strKey(st.id), st.n);
  const i = list.indexOf(rng.weighted(list, list.map((b) => b.w)));
  const [a, b] = list[i].days;
  const days = rng.range(a, b);
  st.path.push(i);
  st.at = Math.max(from + 0.15 * DAY, slot(from + days * DAY, b <= 1, rng));
  delete st.egm;
  const egm = list[i].egm;
  if (egm && st.ticker) {
    // 소집을 알린 뒤 적어도 두 주는 있어야 총회를 열 수 있다
    if (from >= EGM_FROM) st.at = meetingAt(st.ticker, from + Math.max(days, 14 + (days - a)) * DAY);
    st.egm = { id: `egm-${st.ticker}-${Math.round(st.at / 60_000)}`, why: egm.why, items: egm.votes.map(([x]) => fillLine(x, { ...companyVars(st.ticker!), ...st.v }, rng) ?? x), called: from };
  }
  (state.stories ??= []).push(st);
}

/** 이날부터 임시 주주총회를 두 주 넘게 앞서 알리고 연다 (egm.ts) */
export const EGM_FROM = etToUtc({ y: 2027, m: 1, d: 11 }, 0);

/** 총회 시각: 뉴욕 거래일 아침 9시. 그 회사의 실적 발표·정기 주주총회와 겹치면 미룬다 */
function meetingAt(t: string, from: number): number {
  let at = from;
  for (;;) {
    const w = etWall(at);
    const nine = etToUtc({ y: w.y, m: w.m, d: w.d }, 9 * 60);
    if (nine >= from && isTradingDay(w) && !eventsBetween(nine - 1.2 * DAY, nine + 1.2 * DAY).some((e) => (e.kind === 'earnings' || e.kind === 'agm') && e.tickers[0] === t)) return nine;
    at += DAY;
  }
}

/** 총회 날짜 안내 한 줄 */
const dayLine = (st: Story | undefined, now: number) => (st?.egm && now >= EGM_FROM ? ` 임시 주주총회는 ${kst(st.at).getUTCMonth() + 1}월 ${kst(st.at).getUTCDate()}일에 열린다.` : '');

/** 하루 앞둔 임시 주주총회를 알린다. 주가에는 영향이 없다 */
function remind(ctx: NewsContext, st: Story): void {
  const nm = shortName(st.ticker!, '');
  st.egm!.told = true;
  emit(ctx, {
    time: ctx.t0,
    category: 'company',
    source: 'NACSQ 공시',
    headline: `내일 ${nm} 임시 주주총회… 안건은 ${st.egm!.items.join(', ')}`,
    body: `${dateWord(st.egm!.called, ctx.t0)} 소집이 알려진 총회다. ${/^(merge|shares|purpose|spin)$/.test(st.egm!.why) ? '참석한 의결권의 3분의 2가 넘게 찬성해야 통과된다.' : '참석한 의결권의 절반이 넘게 찬성해야 통과된다.'}`,
    certainty: '공식',
    direct: { [st.ticker!]: 0 },
    heat: { [st.ticker!]: 0.4 },
    alone: true,
    eventId: st.egm!.id,
    eventPhase: 'preview',
  });
}

export interface Opening {
  scope: Story['scope'];
  /** 첫 기사 틀(제목) 또는 일정 결과 이름 */
  head: string;
  ticker?: string;
  sector?: string;
  /** 후속기사 충격의 기준 크기 (로그) */
  size: number;
  vars: Record<string, string>;
  /** 소문으로 나간 첫 기사의 충격. 부인·확인 공시가 먼저 나온다 */
  rumor?: number;
  /** 첫 기사의 사안 (own/). 없으면 제목으로 정한다 */
  kind?: string;
  id?: string;
}

/** 첫 기사에 줄거리를 연결한다 */
export function openStory(state: MarketState, item: NewsItem, o: Opening): void {
  const script = scriptFor(o.scope, o.head);
  if (!script) return;
  const st: Story = { id: o.id ?? item.id, scope: o.scope, key: script.key, ticker: o.ticker, sector: o.sector, path: [], n: 1, at: 0, t0: item.time, last: item.time, size: o.size, v: o.vars };
  item.story = { id: st.id, n: 0, ...(o.kind ? { kind: o.kind } : {}) };
  st.read = item.read?.k;
  if (o.rumor && !script.open) {
    const rng = Rng.of(state.seed, STREAM_STORY, strKey(st.id));
    st.check = { headline: item.headline.replace(/^\[루머\] /, ''), A: o.rumor, deny: rng.chance(0.45) };
    st.at = item.time + rng.range(2, 40) * HOUR;
    // 쉬는 날에는 공시가 접수되지 않으므로 다음 거래일 낮에 확인된다
    if (restDayAt(st.at)) st.at = slot(st.at, false, rng);
    (state.stories ??= []).push(st);
    return;
  }
  plan(state, st, script.next, item.time);
  item.body += dayLine(st, item.time);
}

/** 이 회사에서 지금 진행 중인 줄거리 수 */
export function openStories(state: MarketState, ticker: string): number {
  return (state.stories ?? []).reduce((a, s) => a + (s.ticker === ticker ? 1 : 0), 0);
}

const kst = (t: number) => new Date(t + 9 * HOUR);
/** 앞 기사를 부르는 날짜. 달이 바뀌었으면 달까지 적는다 */
function dateWord(t: number, now: number): string {
  const d = kst(t);
  return `${d.getUTCMonth() === kst(now).getUTCMonth() ? '' : `${d.getUTCMonth() + 1}월 `}${d.getUTCDate()}일`;
}

/** 낱말이 잘리지 않게 n자 안으로 줄인다 */
function cutHead(h: string, n: number): string {
  if (h.length <= n) return h;
  const at = h.lastIndexOf(' ', n);
  return `${h.slice(0, at > n / 2 ? at : n).replace(/[…,]$/, '')}…`;
}

function checkRumor(ctx: NewsContext, st: Story, script: Script): void {
  const { headline, A, deny } = st.check!;
  const nm = shortName(st.ticker!, '');
  // 제목에 회사 이름이 두 번 나오지 않게 앞머리를 떼고 낱말 단위로 자른다
  const what = cutHead(headline.replace(new RegExp(`^${nm}(,)? `), ''), 26);
  const item = emit(ctx, {
    time: st.at,
    category: 'company',
    source: 'NACSQ 공시',
    headline: `${nm}, "${what}" 보도 ${deny ? '부인' : '사실 확인'}`,
    body: `${josa(nm, '은/는')} 앞서 나온 "${headline}" 보도${deny ? '에 대해 "사실무근"이라고' : '가 사실이라고'} 공시했다.`,
    certainty: '공식',
    direct: { [st.ticker!]: (deny ? -0.8 : 0.4) * A },
    kernel: deny ? { J: 0.7, tau: HOUR, R: 0, tauR: DAY } : undefined,
    // 소문에 움직였던 경쟁사도 부인하면 되돌리고 확인되면 더 간다
    read: { ticker: st.ticker!, prior: st.read, keep: true, of: st.id },
  });
  item.story = { id: st.id, n: st.n, s: Math.sign(deny ? -A : A) as -1 | 0 | 1 };
  if (!deny) plan(ctx.state, { ...st, check: undefined, n: st.n + 1, last: item.time }, script.next, item.time);
}

const PEOPLE = ['role', 'ex', 'acting', 'new'];

function tell(ctx: NewsContext, st: Story): void {
  const { state } = ctx;
  const script = SCRIPTS[st.scope].find((s) => s.key === st.key);
  if (!script) return;
  if (st.check) return checkRumor(ctx, st, script);
  let list = script.next;
  for (const i of st.path.slice(0, -1)) list = list[i]?.next ?? [];
  const at = st.path[st.path.length - 1];
  const beat = list[at];
  if (!beat) return;
  const rng = Rng.of(state.seed, STREAM_STORY, strKey(st.id), st.n, 7);
  const c = st.ticker ? COMPANIES[TICKER_INDEX[st.ticker]] : undefined;
  const slots: Record<string, string> = { ...(c ? companyVars(c.ticker) : {}), ...st.v, d0: dateWord(st.t0, st.at), d: dateWord(st.last, st.at) };
  const headline = fillLine(wordFor(st.ticker, beat.h), slots, rng);
  const body = fillLine(wordFor(st.ticker, beat.b), slots, rng);
  if (headline === null || body === null) return;
  // 이야기의 무대가 그사이 사라졌으면 거기서 끝난다
  if (!placeStands(state, `${headline} ${body}`, st.at)) return;
  // 이야기가 뒤로 갈수록 새로 놀랄 일이 줄어든다
  const move = branchMoves(list)[at] * st.size * Math.pow(0.8, st.n - 1) * rng.range(0.7, 1.3);
  const { certainty, source } = c ? labelFor(headline, c.home, rng.chance(0.5) && headline.startsWith(slots.name) ? '공식' : '보도', rng, body) : { certainty: '보도' as const, source: headline.match(/^(연합 [가-힣]+[청부원단]|연합의회|자율기계 안전위원회|비브라늄 수출청)(?=[, "])/)?.[1] ?? (st.scope === 'sector' ? '연합 관보' : st.v.src ?? '브리지스 카이랄 속보') };
  const social = st.scope === 'society' ? SOCIETY_NEWS.find((t) => t.h === st.key) : undefined;
  const direct: Record<string, number> = {};
  if (c) direct[c.ticker] = move;
  else if (st.sector) for (const x of COMPANIES) if (x.sector === st.sector || x.sector2 === st.sector) direct[x.ticker] = move * rng.range(0.7, 1.3);
  const item = emit(ctx, {
    time: st.at,
    category: st.scope === 'sector' || st.scope === 'society' ? st.scope : c ? 'company' : 'commodity',
    source,
    headline,
    body,
    certainty,
    importance: Math.abs(move) > 0.08 ? 3 : Math.abs(move) > 0.03 ? 2 : 1,
    direct,
    vib: st.scope === 'vib' ? move : undefined,
    uno: st.scope === 'uno' ? move : undefined,
    ...(st.egm ? { source: 'NACSQ 공시', certainty: '공식' as const, eventId: st.egm.id, eventPhase: 'result' as const } : {}),
    read: c ? { ticker: c.ticker, prior: st.read, kind: beat.kind, sequel: true, of: st.id } : undefined,
  });
  const text = `${headline} ${body}`;
  const people = Object.fromEntries(PEOPLE.filter((k) => st.v[k] && text.includes(st.v[k])).map((k) => [k, st.v[k]]));
  const kind = beat.kind ?? social?.kind;
  item.story = { id: st.id, n: st.n, s: beat.s, ...(kind ? { kind } : {}), ...(Object.keys(people).length ? { v: people } : {}) };
  // 새로 뽑힌 사람은 다음 기사부터 그 자리의 임원이다
  const hired = beat.h.match(/신임 \{role\}에 \{(new|acting)\}/)?.[1];
  if (hired && c) (state.execs ??= {})[`${c.ticker}|${st.v.role}`] = st.v[hired];
  if (st.egm && c) item.agm = egmRecord(state, c.ticker, st, beat, headline);
  const then: Story = { ...st, path: [...st.path], n: st.n + 1, last: item.time, read: item.read?.k ?? st.read };
  plan(state, then, beat.next, item.time);
  if (beat.next.length) item.body += dayLine(then, item.time);
}

/** 임시 주주총회 결과. 같은 일을 놓고 다시 묻지 않게 이 총회의 이야기는 이슈에서 뺀다 */
function egmRecord(state: MarketState, t: string, st: Story, beat: Beat, headline: string): AgmRecord {
  const { why, votes } = beat.egm!;
  const band = why === 'fight' ? (votes.some(([, ok]) => ok) ? 'bad' : 'good') : why === 'redo' ? 'mid' : votes.every(([, ok]) => ok) ? 'good' : 'bad';
  return {
    t,
    band,
    phrase: headline.slice(headline.indexOf('임시 주총, ') + 7),
    issues: pickIssues(state, t, st.at, st.at - 90 * DAY, st.at, 3).filter((x) => x.id !== st.id).slice(0, 2),
    egm: { why, votes: votes.map(([, ok], k) => [st.egm!.items[k], ok]), called: st.egm!.called, v: Object.fromEntries(Object.entries({ item: companyVars(st.ticker!).item, ...st.v }).filter(([k, x]) => ['target', 'field', 'm', 'item', 'k'].includes(k) && x)) },
  };
}

/** 이번 바에 나올 후속기사 */
export function processStories(ctx: NewsContext): void {
  const { state, t0 } = ctx;
  const t1 = t0 + BAR_MS;
  for (const s of state.stories ?? []) if (s.egm && !s.egm.told && s.egm.called >= EGM_FROM && s.at - DAY < t1 && s.at > t1) remind(ctx, s);
  const due = (state.stories ?? []).filter((s) => s.at < t1);
  if (!due.length) return;
  state.stories = state.stories!.filter((s) => s.at >= t1);
  for (const s of due) tell(ctx, { ...s, at: Math.max(s.at, t0) });
}
