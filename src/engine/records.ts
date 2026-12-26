// 신고가: 정규장 종가가 사상 최고가나 52주 신고가를 새로 쓴 종목을 지켜본다.
//  1) 주가: 최고가 바로 아래에서는 출렁임과 시장 민감도가 줄고, 넘어서면 며칠 동안 거래량·출렁임이 커지며 조금 더 오른다 (recordFlow)
//  2) 기사: 돌파 분석, 돌파 뒤 흐름, 최고가 행진, 되밀림, 최고가 턱밑. 같은 돌파에서 나온 기사는 한 이야기로 묶인다
//     돌파 뒤 일주일·한 달을 뒤돌아보는 분석은 모아 두었다가 주말·휴장일에 낸다 (DEEP_FROM부터)
//  3) 커뮤니티: 기사와 상관없이 며칠 동안 그 종목 얘기가 이어진다 (recordTalk → community.ts, 대본은 talk/recordTalk.ts)
//
// 현실 자료:
//  - 52주 최고가 3% 안쪽: 고유 분산 약 -32%, 베타 약 -0.18. 넘어선 다음 날: 고유 분산 약 +46%, 초과수익 하루 약 +0.15%, 며칠 안에 잦아듦 (Driessen·Lin·Van Hemert)
//  - 지난 범위를 벗어나면 거래량이 솟았다가 서서히 준다. 오랜만의 신고가일수록 크다 (Huddart·Lang·Yetman 2009)
//  - 최고가 근처의 좋은 소식은 천천히 반영되고, 그 수익은 길게 되돌려지지 않는다 (George·Hwang 2004)
//
// 판단은 모두 정규장 종가와 바 끝 가격으로 한다. 초 단위 고가는 따라잡기 방식에 따라 조금 달라 기기마다 시장이 어긋날 수 있다.
import { BAR_MS, DAY, HOUR, MIN, addDays, etToUtc, isEarlyClose, isTradingDay, parseYmd } from './calendar';
import { COMPANIES, N, TICKER_INDEX } from './data/companies';
import { shortName } from './data/nicknames';
import { upcomingFor } from './events';
import { addHeat, emit, type NewsContext } from './news';
import { DEEP_FROM } from './restDay';
import { Rng, strKey } from './rng';
import { fillLine, withJosa, type Slots } from './talk/dsl';
import { round2, type DailySeries } from './history';
import type { DailyBar, MarketState, NewsItem, RecordRun, RecordState } from './types';

/**
 * 신고가 규칙을 쓰기 시작하는 때 (한국 2026-12-26 16시, 장이 쉬는 토요일). 그 전 뉴스와 시세는 바뀌지 않는다.
 * 이 뒤를 예전 규칙으로 이미 계산한 기기는 engine.ts가 계좌를 남기고 시장만 다시 계산한다.
 */
export const RECORD_FROM = etToUtc({ y: 2026, m: 12, d: 26 }, 2 * 60);

/** 지난 정규장 종가 전부 (오래된 것부터). vol은 마지막 날부터 거꾸로 맞춘 실제 거래량이고, 기록이 없으면 짧다 */
export interface PastCloses {
  days: string[];
  close: number[];
  vol: number[];
}

const STREAM_RECORD = strKey('records');
const YEAR = 252;
/** 이만큼(거래일) 쉬었다가 새로 쓴 최고가만 '돌파'로 본다. 그보다 잦으면 같은 행진이 이어지는 것 */
const GAP = 20;
/** 상장한 지 얼마 안 된 회사는 최고가를 따지지 않는다 */
const MIN_DAYS = 40;
/** 하루에 내는 돌파 분석과 나머지 신고가 기사 수 */
const MAX_BREAK = 2;
const MAX_OTHER = 2;

const TALK_KINDS = new Set(['recbreak', 'recrun', 'rechold', 'recfail', 'recnear']);
export const isRecordNews = (n: NewsItem): boolean => n.category === 'market' && TALK_KINDS.has(n.story?.kind ?? '');

/** 과거 차트와 시뮬레이션 일봉을 이어 붙인다. 실제 거래량은 시뮬레이션 일봉에만 있다 */
export function joinCloses(days: string[], h: DailySeries, live: DailyBar[]): PastCloses {
  return {
    days: [...days.slice(h.first), ...live.map((b) => b.day)],
    close: [...Array.from(h.close.subarray(h.first), round2), ...live.map((b) => b.c)],
    vol: live.map((b) => b.v),
  };
}

// ── 주가 ──

/** 이번 바의 주가 성격: 시장 민감도·고유 출렁임·거래량 배수와 정규장 한 바의 추가 상승 */
export function recordFlow(state: MarketState, i: number): { beta: number; idio: number; volume: number; drift: number } {
  const r = state.records?.[i];
  if (!r?.top) return CALM;
  const glow = r.glow ?? 0;
  const below = Math.log(r.top) - state.stocks[i].lnP;
  const near = below > 0 && below < 0.03 ? 1 - glow : 0;
  if (!glow && !near) return CALM;
  return { beta: 1 - 0.15 * near, idio: (1 - 0.17 * near) * (1 + 0.21 * glow), volume: 1 + 0.6 * glow, drift: (0.0014 * glow) / 78 };
}
const CALM = { beta: 1, idio: 1, volume: 1, drift: 0 };
/** 돌파의 열기는 정규장 이틀이면 절반으로 준다 */
const COOL = Math.pow(0.5, 1 / (2 * 78));

// ── 지켜보기 ──

const last = <T,>(a: T[]): T => a[a.length - 1];
const daysAgo = (p: PastCloses, day: string): number => {
  let k = p.days.length - 1;
  while (k > 0 && p.days[k] > day) k--;
  return p.days.length - 1 - k;
};

/** 종가 n개째까지의 최고가를 새로 잰다 */
function measure(p: PastCloses): Pick<RecordState, 'top' | 'topDay' | 'ath' | 'athDay'> {
  const n = p.close.length;
  let a = 0;
  let y = Math.max(0, n - YEAR);
  for (let k = 0; k < n; k++) {
    if (p.close[k] >= p.close[a]) a = k;
    if (k >= y && p.close[k] >= p.close[y]) y = k;
  }
  return { top: p.close[y], topDay: p.days[y], ath: p.close[a], athDay: p.days[a] };
}

type Note = 'break' | 'run' | 'hold' | 'below' | 'month' | 'fail' | 'near' | 'tease';

/** 하루 종가를 반영하고, 기사로 쓸 만한 일이 있으면 돌려준다. p에는 오늘 종가까지 들어 있다 */
function closeDay(r: RecordState, p: PastCloses): Note | null {
  const n = p.close.length;
  const c = last(p.close);
  const day = last(p.days);
  const before = { top: r.top, topDay: r.topDay, ath: r.ath, athDay: r.athDay };
  Object.assign(r, measure(p));
  if (n < MIN_DAYS) return null;
  if (r.run) r.run.days++;
  const ath = c > before.ath;
  if (c > before.top) {
    const old = ath ? before.ath : before.top;
    const oldDay = ath ? before.athDay : before.topDay;
    const fresh = daysAgo(p, oldDay) >= GAP;
    if (fresh) {
      r.run = { kind: n < YEAR ? 'ipo' : ath ? 'ath' : 'year', day, old, oldDay, hi: c, hiDay: day, cnt: 1, days: 0, done: ['break'] };
      return 'break';
    }
    // 되밀렸다가 금세 최고가를 되찾으면 앞의 행진이 이어진 것으로 본다
    const run = (r.run ??= r.lost && { ...r.lost, days: daysAgo(p, r.lost.day) });
    if (!run) return null;
    run.hi = c;
    run.hiDay = day;
    run.cnt++;
    const step = [20, 10, 5].find((k) => run.cnt >= k)!;
    if (step && !run.done.includes(`run${step}`) && c > run.old * 1.04) {
      run.done.push(`run${step}`);
      return 'run';
    }
    return null;
  }
  const run = r.run;
  if (!run) {
    // 오래된 최고가 턱밑까지 올라왔다
    const week = p.close[n - 6] ?? c;
    if (r.top === r.ath && c >= r.top * 0.985 && c < r.top && daysAgo(p, r.topDay) >= GAP && c > week * 1.01 && !(r.near && daysAgo(p, r.near) < 30)) {
      r.near = day;
      return 'near';
    }
    return null;
  }
  const once = (k: Note) => !run.done.includes(k) && !!run.done.push(k);
  if (c < run.hi * 0.93 && c < run.old) {
    r.run = undefined;
    r.lost = run;
    return run.days <= 25 ? 'fail' : null;
  }
  if (daysAgo(p, run.hiDay) > GAP) {
    r.run = undefined;
    return null;
  }
  if (run.days === 5 && once('hold')) return c >= run.old ? 'hold' : 'below';
  if (run.days === 20 && once('month')) return 'month';
  return null;
}

/** 저장된 기록이 없는 종목은 지난 종가 한 달치를 되짚어 만든다 */
function replay(p: PastCloses): RecordState {
  const n = p.close.length;
  const cut = (k: number): PastCloses => ({ days: p.days.slice(0, k), close: p.close.slice(0, k), vol: [] });
  const from = Math.max(1, n - 25);
  const r: RecordState = n ? measure(cut(from)) : { top: 0, topDay: '', ath: 0, athDay: '' };
  for (let k = from + 1; k <= n; k++) closeDay(r, cut(k));
  if (r.run) r.glow = Math.pow(0.5, r.run.days / 2);
  return r;
}

/** 처음 켜질 때: 지난 종가로 기록을 만들고, 요 며칠 사이 나온 신고가는 정리 기사로 알린다 */
function initRecords(state: MarketState, t0: number, past: (i: number) => PastCloses): void {
  state.records = [];
  const list: number[] = [];
  for (let i = 0; i < N; i++) {
    const p = past(i);
    const r = (state.records[i] = replay(p));
    if (r.run && r.run.days <= 8 && daysAgo(p, r.run.hiDay) <= 5) list.push(i);
  }
  const rng = Rng.of(state.seed, STREAM_RECORD, 0);
  list.sort((a, b) => weight(state, b) - weight(state, a));
  list.slice(0, 3).forEach((i, k) => queue(state, i, 'break', past(i), t0 + (12 + 95 * k) * MIN + rng.int(0, 600) * 1000, rng));
}

const weight = (state: MarketState, i: number) => (state.records![i].run?.kind === 'ath' ? 100 : 0) + COMPANIES[i].capT;

/** 정규장 마감: 오늘 종가를 반영하고 기사를 예약한다. past에는 어제까지의 종가가 들어 있다 */
export function closeRecords(state: MarketState, t0: number, day: string, past: (i: number) => PastCloses): void {
  if (!state.records) return;
  const rng = Rng.of(state.seed, STREAM_RECORD, strKey(day));
  const notes: { i: number; note: Note; p: PastCloses }[] = [];
  for (let i = 0; i < N; i++) {
    const s = state.stocks[i];
    const q = past(i);
    if (last(q.days) === day) continue;
    const p: PastCloses = { days: [...q.days, day], close: [...q.close, s.display], vol: [...q.vol, s.dayVolume] };
    const r = (state.records[i] ??= replay(q));
    const peeked = r.peek && r.peekTop === r.top && s.display <= r.top;
    r.peek = undefined;
    let note = closeDay(r, p);
    // 장중에만 넘었다가 마감에는 못 지켰다
    if (!note && peeked) note = 'tease';
    if ((note === 'hold' || note === 'month') && t0 >= DEEP_FROM) (state.recLater ??= []).push({ i, note, day: r.run!.day });
    else if (note) notes.push({ i, note, p });
  }
  notes.sort((a, b) => weight(state, b.i) - weight(state, a.i));
  const breaks = notes.filter((x) => x.note === 'break');
  const pick = [...breaks.slice(0, MAX_BREAK), ...notes.filter((x) => x.note !== 'break').slice(0, MAX_OTHER)];
  let at = t0 + rng.int(18, 40) * MIN;
  if (breaks.length > MAX_BREAK) {
    const name = (x: (typeof breaks)[number]) => `${shortName(COMPANIES[x.i].ticker, COMPANIES[x.i].name)} ${price(last(x.p.close))} NUD(종전 ${price(state.records![x.i].run!.old)})`;
    (state.recQueue ??= []).push({ at: t0 + 9 * MIN, tickers: breaks.map((x) => COMPANIES[x.i].ticker), headline: `오늘 신고가 ${breaks.length}곳… ${breaks.slice(0, 2).map((x) => shortName(COMPANIES[x.i].ticker, COMPANIES[x.i].name)).join('·')} 등`, body: `정규장 종가 기준으로 한 달 넘게 깨지지 않던 최고가를 새로 쓴 종목이다. ${breaks.map(name).join(', ')}.`, importance: 1 });
  }
  for (const { i, note, p } of pick) {
    queue(state, i, note, p, at, rng);
    at += rng.int(25, 70) * MIN;
  }
  lookBack(state, day, past, rng);
}

/** 내일이 쉬는 날이면 모아 둔 뒤돌아보기 분석을 그동안에 나눠 낸다. 그사이 돌파가 끝난 종목은 뺀다 */
function lookBack(state: MarketState, day: string, past: (i: number) => PastCloses, rng: Rng): void {
  const slots: number[] = [];
  for (let d = addDays(parseYmd(day), 1); !isTradingDay(d) && slots.length < 4; d = addDays(d, 1)) slots.push(etToUtc(d, 9 * 60), etToUtc(d, 14 * 60));
  if (!slots.length || !state.recLater) return;
  const list = state.recLater.filter((x) => state.records![x.i].run?.day === x.day && (x.note === 'month' || state.stocks[x.i].display >= state.records![x.i].run!.old));
  state.recLater = undefined;
  list.sort((a, b) => weight(state, b.i) - weight(state, a.i));
  list.slice(0, slots.length).forEach(({ i, note }, k) => {
    const s = state.stocks[i];
    const q = past(i);
    const p: PastCloses = last(q.days) === day ? q : { days: [...q.days, day], close: [...q.close, s.display], vol: [...q.vol, s.dayVolume] };
    queue(state, i, note, p, slots[k] + rng.int(0, 90) * MIN, rng);
  });
}

/** 한 바: 예약한 기사를 내고, 장중에 최고가를 넘으면 속보를 낸다 */
export function stepRecords(ctx: NewsContext, past: ((i: number) => PastCloses) | undefined): void {
  const { state, t0 } = ctx;
  if (t0 < RECORD_FROM || !past) return;
  if (!state.records) initRecords(state, t0, past);
  const list = state.recQueue ?? [];
  const due = list.filter((x) => x.at < t0 + BAR_MS);
  if (!due.length) return;
  state.recQueue = list.filter((x) => x.at >= t0 + BAR_MS);
  for (const q of due) publish(ctx, Math.max(t0, q.at), q);
}

/** 정규장 바가 끝난 뒤: 열기를 식히고, 오래된 최고가를 막 넘어선 종목을 찾는다 */
export function watchRecords(ctx: NewsContext): void {
  const { state, t0 } = ctx;
  if (!state.records) return;
  const now = Math.floor(t0 / DAY);
  for (let i = 0; i < N; i++) {
    const r = state.records[i];
    if (!r?.top) continue;
    if (r.glow) r.glow = r.glow * COOL < 0.03 ? 0 : r.glow * COOL;
    const s = state.stocks[i];
    if (s.display <= r.top * 1.001 || r.peek) continue;
    const gap = (t0 - etToUtc(parseYmd(r.topDay), 16 * 60)) / DAY;
    // 달력 28일 = 20거래일쯤
    if (gap < 28) continue;
    r.peek = true;
    if (r.peekTop === r.top && r.peekAt !== undefined && now - r.peekAt < 14) continue;
    r.peekTop = r.top;
    r.peekAt = now;
    r.glow = 1;
    // 오랜만일수록 거래가 더 몰린다
    addHeat(state, i, 0.8 + Math.min(1.4, gap / 180));
    const c = COMPANIES[i];
    const co = shortName(c.ticker, c.name);
    const ath = r.top === r.ath;
    const slots: Slots = { co, hi: ath ? '사상 최고가' : '52주 신고가', px: price(s.display), old: price(r.top), oldday: dayText(r.topDay, state.tradingDay ?? ''), gap: spanText(gap) };
    const rng = Rng.of(state.seed, STREAM_RECORD, ctx.bar, i);
    publish(ctx, t0 + BAR_MS - 1000, {
      at: t0,
      tickers: [c.ticker],
      headline: fillLine(rng.pick(['{co} 장중 {px} NUD… 종전 최고 종가 넘었다', '{co}, 장중 {hi} 영역 진입… {gap} 만', '{co} {px} NUD, {gap} 만에 종전 최고 종가 돌파']), slots, rng)!,
      body: fillLine(`{co} 주가가 장중 {px} NUD까지 올라 {oldday}에 세운 ${ath ? '사상 최고 종가' : '52주 최고 종가'} {old} NUD를 넘었다. 이 위에서 마감하면 {hi}를 새로 쓴다.`, slots, rng)!,
      importance: 2,
      story: { id: `rec:${r.topDay}:${ath ? 'a' : 'y'}:${c.ticker}`, n: 0, kind: 'recbreak' },
      v: talkSlots(slots),
    });
  }
}

// ── 기사 ──

const price = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
const amount = (x: number) => `${Math.abs(x * 100).toFixed(1)}%`;
/** 같은 해면 달과 날만 */
const dayText = (day: string, now: string) => `${day.slice(0, 4) === now.slice(0, 4) ? '' : `${Number(day.slice(0, 4))}년 `}${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
function spanText(days: number): string {
  const m = Math.round(days / 30.4);
  if (m < 2) return '한 달';
  if (m < 12) return `${m}개월`;
  const y = Math.floor(m / 12);
  return m % 12 ? `${y}년 ${m % 12}개월` : `${y}년`;
}
const calGap = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY;
const HI: Record<RecordRun['kind'], string> = { ath: '사상 최고가', year: '52주 신고가', ipo: '상장 후 최고가' };

/** 커뮤니티 대본에 넘기는 값 */
const talkSlots = (s: Slots): Record<string, string> => Object.fromEntries([...['hi', 'px', 'old', 'gap', 'cnt', 'gain', 'off'].flatMap((k) => (s[k] ? [[k, s[k]!]] : [])), ...(s.hi === HI.ath ? [['ath', HI.ath]] : [])]);

export interface PastCase {
  /** 다시 최고가를 쓴 횟수 (결과를 아는 것만), 20거래일 뒤 더 높았던 횟수, 그사이 종전 고점 아래로 마감한 적이 있는 횟수, 평균 등락 */
  n: number;
  up: number;
  dipped: number;
  avg: number;
}

/** 이 종목이 예전에 한 달 넘게 쉬었다가 최고가를 다시 썼을 때 그 뒤 20거래일이 어땠나 */
export function pastCases(p: PastCloses, kind: RecordRun['kind'], until: string): PastCase {
  const out: PastCase = { n: 0, up: 0, dipped: 0, avg: 0 };
  const { close, days } = p;
  let top = 0;
  for (let k = 1; k + 20 < close.length && days[k] < until; k++) {
    if (kind === 'year') {
      if (k - top >= YEAR) {
        top = k - YEAR + 1;
        for (let j = top; j < k; j++) if (close[j] >= close[top]) top = j;
      }
    }
    if (close[k] <= close[top]) continue;
    if (k - top >= GAP && k >= YEAR) {
      const ret = close[k + 20] / close[k] - 1;
      out.n++;
      if (ret > 0) out.up++;
      let dip = false;
      for (let j = k + 1; j <= k + 20; j++) if (close[j] < close[top]) dip = true;
      if (dip) out.dipped++;
      out.avg += ret;
    }
    top = k;
  }
  if (out.n) out.avg /= out.n;
  return out;
}

function caseLine(p: PastCloses, run: RecordRun, co: string): string | null {
  const x = pastCases(p, run.kind, run.day);
  if (x.n < 3) return null;
  const what = run.kind === 'year' ? '한 달 넘게 쉬었다가 52주 신고가를 다시 쓴' : '한 달 넘게 쉬었다가 최고가를 다시 쓴';
  const up = x.up === x.n ? '모두 20거래일 뒤 주가가 더 높았고' : x.up === 0 ? '20거래일 뒤 주가가 더 높았던 적은 없고' : `20거래일 뒤 주가가 더 높았던 것은 ${x.up}번이고`;
  const dip = x.dipped === 0 ? '그사이 종전 고점 아래에서 마감한 적은 없다' : `${x.dipped === x.n ? '모두' : `${x.dipped}번은`} 그사이 한 번은 종전 고점 아래에서 마감했다`;
  return `과거 기록을 보면 ${co} 주가가 ${what} 일은 이번에 앞서 ${x.n}번 있었다. ${up}, 평균 등락은 ${pct(x.avg)}였다. ${dip}.`;
}

interface QueueSpec {
  at: number;
  tickers: string[];
  headline: string;
  body: string;
  importance: 1 | 2;
  story?: { id: string; n: number; kind: string };
  v?: Record<string, string>;
}

function publish(ctx: NewsContext, time: number, q: QueueSpec): void {
  const item = emit(ctx, { time, category: 'market', source: q.story ? 'NACSQ 시장 분석' : 'NACSQ 시황', headline: q.headline, body: q.body, certainty: '공식', importance: q.importance });
  item.tickers = q.tickers.filter((t) => t in TICKER_INDEX);
  if (q.story) item.story = { ...q.story, s: 0, v: q.v };
}

/** 최근 20거래일 가운데 기록이 있는 날들의 평균 거래량과 견준 오늘 거래량 */
function volumeLine(p: PastCloses): string | null {
  const v = p.vol.slice(-21);
  // 일찍 닫은 날은 거래 시간이 짧아 견줄 수 없다
  if (v.length < 6 || isEarlyClose(parseYmd(last(p.days)))) return null;
  const today = v.pop()!;
  const avg = v.reduce((a, b) => a + b, 0) / v.length;
  const x = today / avg;
  if (!(avg > 0) || !(today > 0)) return null;
  return x >= 1.25 ? `거래량은 직전 ${v.length}거래일 평균의 ${x.toFixed(1)}배로 늘었다.` : x <= 0.8 ? `거래량은 직전 ${v.length}거래일 평균의 ${Math.round(x * 100)}%에 그쳤다.` : `거래량은 직전 ${v.length}거래일 평균과 비슷했다.`;
}

const H: Record<Note, string[]> = {
  break: ['{co}, {gap} 만에 {hi} 새로 썼다… {px} NUD 마감', '[분석] {co} {hi}… 종전 고점 {old} NUD 넘어선 다음은', '{co} {hi} 경신, 위에 걸린 매물이 없다'],
  run: ['{co} 최고가 행진… 돌파 뒤 {cnt}번째 경신', '[분석] {co}, 종전 고점보다 {gain} 위… 최고가만 {cnt}번'],
  hold: ['{co}, {hi} 뒤 {n}거래일… 종전 고점 지켰다', '[분석] {co} 돌파 {n}거래일, 종전 고점이 받침대 됐나'],
  below: ['{co}, {hi} 일주일 만에 종전 고점 아래로', '[분석] {co} 돌파 5거래일… {old} NUD 못 지켰다'],
  month: ['{co} {hi} 돌파 한 달… 주가는 {chg}', '[분석] {co}, 신고가에 산 사람들의 한 달 성적 {chg}'],
  fail: ['{co}, 최고가에서 {off} 밀려… 돌파분 모두 반납', '[분석] {co} 신고가 되돌림… 종전 고점 {old} NUD도 내줬다'],
  near: ['{co}, {hi}까지 {off} 남았다', '[분석] {co} 최고가 턱밑… {gap} 전 고점 {old} NUD에 다가서'],
  tease: ['{co}, 장중 최고가 넘고도 {px} NUD로 물러나 마감', '{co} {hi} 문턱에서 뒷걸음… 종전 고점 {old} NUD 위 마감 실패'],
};
const KIND: Record<Note, string> = { break: 'recbreak', run: 'recrun', hold: 'rechold', below: 'recfail', month: 'rechold', fail: 'recfail', near: 'recnear', tease: 'recnear' };

/** 기사 하나를 지어 예약한다. 숫자는 모두 이 종목의 실제 종가에서 나온다 */
function queue(state: MarketState, i: number, note: Note, p: PastCloses, at: number, rng: Rng): void {
  const r = state.records![i];
  const c = COMPANIES[i];
  const co = shortName(c.ticker, c.name);
  const n = p.close.length;
  const px = last(p.close);
  const day = last(p.days);
  const run = note === 'fail' ? r.lost : r.run;
  const top = run ? { p: run.old, day: run.oldDay, kind: run.kind } : { p: r.top, day: r.topDay, kind: (r.top === r.ath ? 'ath' : 'year') as RecordRun['kind'] };
  const start = run ? p.close[p.days.indexOf(run.day)] : px;
  const chg = px / start - 1;
  const later = run ? p.days.length - 1 - p.days.indexOf(run.day) : 0;
  const slots: Slots = {
    co,
    t: c.ticker,
    hi: HI[top.kind],
    px: price(px),
    old: price(top.p),
    oldday: dayText(top.day, day),
    gap: spanText(calGap(top.day, run?.day ?? day)),
    cnt: run ? String(run.cnt) : undefined,
    gain: run && run.hi > run.old ? amount(px / run.old - 1) : undefined,
    off: note === 'near' ? amount(top.p / px - 1) : run ? amount(1 - px / run.hi) : undefined,
    hipx: run ? price(run.hi) : undefined,
    hiday: run ? dayText(run.hiDay, day) : undefined,
    chg: pct(chg),
    n: String(later),
  };
  const say = (t: string): string => fillLine(t, slots, rng)!;
  const paras: (string | null)[] = [];
  const idx = state.futures?.closes ?? [];
  const back = (k: number) => (n > k ? px / p.close[n - 1 - k] - 1 : null);
  const low = Math.min(...p.close.slice(-YEAR));
  /** 최근 한 달 흐름과 지수 */
  const ix = idx.length > 20 ? last(idx) / idx[idx.length - 21] - 1 : null;
  const path = () => {
    const m = back(20);
    return m === null ? null : `최근 20거래일 등락은 ${pct(m)}${ix === null ? '' : `, 같은 기간 NACSQ Composite는 ${pct(ix)}`}다. 최근 52주 최저 종가 ${price(low)} NUD와 견주면 ${amount(px / low - 1)} 높다.`;
  };
  const cause = state.stocks[i].lastCause;
  const why =
    cause && cause.dir === 1 && at - cause.time < 8 * DAY && (note !== 'break' || cause.time < etToUtc(parseYmd(run!.day), 16 * 60))
      ? `${note === 'break' ? '돌파에 앞서' : '그사이'} "${cause.headline.replace('[루머] ', '').replace(/"/g, "'")}" ${cause.headline.startsWith('[루머]') ? '소문이 돌았다' : '소식이 나왔다'}.`
      : note === 'break'
        ? rng.pick(['눈에 띄는 회사 소식 없이 매수세가 이어지며 넘어섰다.', '회사가 따로 낸 큰 소식은 없었다. 며칠째 이어진 매수 주문이 종전 고점의 매물을 받아 냈다.', '하루짜리 재료보다는 꾸준히 쌓인 매수세가 끌어올린 신고가다.'])
        : null;
  const earn = upcomingFor(c.ticker, at, 45).find((e) => e.kind === 'earnings');
  const next = earn ? `다음 실적 발표는 ${dayText(new Date(earn.time + 9 * HOUR).toISOString().slice(0, 10), day)}(한국 시각)이다.` : '';

  if (note === 'break') {
    paras.push(
      say(`${co}(${c.ticker})${withJosa(co, '가').slice(co.length)} ${dayText(run!.day, day)} ${price(start)} NUD로 마감해 {hi}를 새로 썼다. 종전 기록은 {oldday}의 {old} NUD로, {gap} 만이다.`) +
        (!later ? '' : run!.hiDay === day ? ` 그 뒤로도 올라 ${dayText(day, day)} ${price(px)} NUD로 마감했다.` : ` 그 뒤 ${run!.hi > start ? say('{hiday}에는 {hipx} NUD까지 올랐고, ') : ''}${dayText(day, day)} 종가는 ${price(px)} NUD다.`),
    );
    paras.push([why, later ? null : volumeLine(p)].filter(Boolean).join(' '));
    paras.push(path());
    paras.push(caseLine(p, run!, co));
    paras.push(
      (run!.kind === 'year'
        ? `52주 신고가지만 사상 최고 종가 ${price(r.ath)} NUD까지는 ${amount(r.ath / px - 1)}가 남았다. 그 사이에 산 사람들의 매물을 넘어야 한다.`
        : rng.pick([
            '이제 이 종목을 들고 있는 사람 가운데 종가 기준으로 손실인 사람은 거의 없다. 본전을 기다리던 매물은 줄지만, 이익을 챙기려는 매물은 언제든 나올 수 있다.',
            '위로는 견줄 과거 가격이 없다. 그래서 신고가 종목은 며칠 동안 거래와 등락이 함께 커지는 일이 많다.',
            '종전 고점에서 물려 있던 사람도 본전을 넘겼다. 이들의 매물이 소화되고 나면 남는 것은 이익을 언제 챙기느냐의 문제다.',
          ])) + say(rng.pick([' 종전 고점 {old} NUD를 지키는지가 첫 갈림길이다.', ' 되밀리더라도 {old} NUD 위에서 멈추는지를 봐야 한다.', ' {old} NUD 아래로 다시 내려오면 돌파가 실패했다는 신호로 읽힌다.'])) + (next ? ` ${next}` : ''),
    );
  } else if (note === 'run') {
    paras.push(say(`{co}가 ${price(px)} NUD로 마감해 또 최고가를 고쳐 썼다. ${dayText(run!.day, day)} {old} NUD를 넘어선 뒤 {cnt}번째이고, 종전 고점보다 {gain} 높다.`));
    paras.push([why, volumeLine(p)].filter(Boolean).join(' '));
    paras.push(path());
    paras.push(`오름세가 이어지는 동안 늦게 산 사람의 평균 매수가도 함께 올라간다. ${last(p.close) > low * 1.6 ? '1년 사이 오른 폭이 큰 만큼 작은 악재에도 이익 실현이 한꺼번에 나올 수 있다.' : '아직 1년 상승 폭이 지나치게 크지는 않지만, 쉬어 갈 때 거래량이 줄며 버티는지가 중요하다.'} ${next}`.trim());
  } else if (note === 'hold') {
    paras.push(say(`{co}가 {hi}를 새로 쓴 지 {n}거래일이 지났다. 종가는 {px} NUD로 돌파한 날보다 ${amount(chg)} ${chg >= 0 ? '높고' : '낮지만'}, 종전 고점 {old} NUD보다 {gain} 위에 있다.`));
    paras.push([`이 기간 최고 종가는 ${say('{hiday}의 {hipx} NUD')}다.`, why].filter(Boolean).join(' '));
    paras.push(path());
    paras.push(caseLine(p, run!, co));
    paras.push('한때 넘지 못하던 가격이 이제는 아래를 받치고 있다. 이 자리가 무너지지 않으면 돌파가 진짜였다는 쪽에 무게가 실린다.' + (next ? ` ${next}` : ''));
  } else if (note === 'below') {
    paras.push(say('{co}가 {hi}를 새로 쓴 지 5거래일 만에 종전 고점 아래로 내려왔다. 종가는 {px} NUD로, 돌파선이던 {old} NUD를 지키지 못했다. 최고 종가 {hipx} NUD와는 {off} 차이다.'));
    paras.push([volumeLine(p), path()].filter(Boolean).join(' '));
    paras.push('돌파를 보고 따라 산 사람은 손실로 돌아섰다. 며칠 안에 종전 고점을 되찾지 못하면 그 자리가 다시 매물대로 바뀐다.');
  } else if (note === 'month') {
    paras.push(say(`{co}가 ${dayText(run!.day, day)} {hi}를 새로 쓴 지 ${later}거래일이 지났다. 그날 종가 ${price(start)} NUD에 샀다면 지금 수익률은 {chg}다. 그사이 최고가를 {cnt}번 썼고, 가장 높은 종가는 {hiday}의 {hipx} NUD다.`));
    paras.push(`${ix === null ? '' : `같은 기간 NACSQ Composite는 ${pct(ix)}다. `}${chg > 0 ? '신고가에 사도 늦지 않았던 한 달이었다.' : '신고가에 산 사람에게는 기다림이 길어진 한 달이었다.'}`);
    paras.push(caseLine(p, run!, co));
    paras.push([say('종전 고점 {old} NUD와 견주면 지금 가격은 ') + `${amount(px / run!.old - 1)} ${px >= run!.old ? '위' : '아래'}에 있다.`, next].filter(Boolean).join(' '));
  } else if (note === 'fail') {
    paras.push(say(`{co}가 {px} NUD로 마감해 {hiday} 최고 종가 {hipx} NUD에서 {off} 밀렸다. {hi}를 쓴 지 ${later}거래일 만에 돌파로 오른 몫을 모두 내줬다.`));
    const bad = cause && cause.dir === -1 && at - cause.time < 6 * DAY ? `앞서 "${cause.headline.replace('[루머] ', '').replace(/"/g, "'")}" ${cause.headline.startsWith('[루머]') ? '소문이 돌았다' : '소식이 나왔다'}.` : null;
    paras.push([bad, volumeLine(p)].filter(Boolean).join(' '));
    paras.push('신고가에 따라 산 물량이 손실 구간에 들어가면서, 반등할 때마다 본전에 팔려는 주문이 나올 자리가 위에 생겼다.');
  } else if (note === 'near') {
    paras.push(say('{co}가 {px} NUD로 마감해 {oldday}에 세운 {hi} {old} NUD까지 {off}를 남겼다.'));
    paras.push([volumeLine(p), path()].filter(Boolean).join(' '));
    paras.push('최고가 바로 아래에서는 그때 산 사람들의 본전 매물과 이익 실현이 겹쳐 주가 움직임이 줄어드는 일이 많다. 넘어서면 거래량이 붙는지가 관건이다.');
  } else {
    paras.push(say('{co}가 장중 종전 최고 종가 {old} NUD를 넘었지만 지키지 못하고 {px} NUD로 마감했다. 종전 기록은 {oldday}에 나왔다.'));
    paras.push([volumeLine(p), '최고가 부근에서 팔려는 주문이 그만큼 많았다는 뜻이다. 다시 도전할 때 거래량이 더 붙는지가 관건이다.'].filter(Boolean).join(' '));
  }

  const id = `rec:${top.day}:${top.kind === 'year' ? 'y' : 'a'}:${c.ticker}`;
  const order: Note[] = ['near', 'tease', 'break'];
  const heads = H[note].map((h) => ({ h, t: fillLine(h, slots, rng) })).filter((x) => x.t !== null && !(top.kind === 'year' && x.h.includes('매물이 없다')));
  (state.recQueue ??= []).push({
    at,
    tickers: [c.ticker],
    headline: rng.pick(heads).t!,
    body: paras.filter((x) => x).join('\n'),
    importance: 2,
    story: { id, n: order.includes(note) ? 0 : 1, kind: KIND[note] },
    v: talkSlots(slots),
  });
}

// ── 커뮤니티 ──

export interface RecordTalk {
  i: number;
  kind: string;
  slots: Slots;
  w: number;
}

/** 지금 최고가 얘기가 나올 만한 종목. 돌파하거나 되밀린 지 일주일 안이거나 최고가 턱밑인 종목 */
export function recordTalk(state: MarketState, t0: number): RecordTalk[] {
  const out: RecordTalk[] = [];
  if (!state.records) return out;
  const ago = (day: string) => (t0 - etToUtc(parseYmd(day), 16 * 60)) / DAY;
  for (let i = 0; i < N; i++) {
    const r = state.records[i];
    if (!r?.top) continue;
    const px = state.stocks[i].display;
    const cap = Math.pow(COMPANIES[i].capT, 0.4);
    const run = r.run;
    if (run && ago(run.hiDay) <= 8) {
      const slots: Slots = {
        hi: HI[run.kind],
        px: price(px),
        old: price(run.old),
        gap: spanText(calGap(run.oldDay, run.day)),
        cnt: run.cnt >= 2 ? String(run.cnt) : undefined,
        gain: px > run.old * 1.005 ? amount(px / run.old - 1) : undefined,
        off: px < run.hi * 0.99 ? amount(1 - px / run.hi) : undefined,
      };
      const kind = px < run.old ? 'recfail' : run.cnt >= 5 ? 'recrun' : run.days >= 4 ? 'rechold' : 'recbreak';
      out.push({ i, kind, slots: talkSlots(slots), w: cap * (run.kind === 'year' ? 0.6 : 1) });
    } else if (!run && r.top === r.ath && px < r.top && px > r.top * 0.985 && ago(r.topDay) > 28) {
      out.push({ i, kind: 'recnear', slots: talkSlots({ hi: HI.ath, px: price(px), old: price(r.top), gap: spanText(ago(r.topDay)), off: amount(r.top / px - 1) }), w: cap * 0.5 });
    }
  }
  return out;
}
