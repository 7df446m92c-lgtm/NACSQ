// NUX Space 피드 생성 (엔진 12장). 가격·뉴스·아크·거래량에 반응해 글이 생긴다.
// - 거래가 몰리는 종목(뉴스·실적·장 시작과 마감)에 글이 더 많이 올라온다.
// - 최근에 올라온 문장은 다시 올라오지 않는다 (state.recentPostKeys).
// 아크 전조 루머의 약 30%만 사실이다 [확정]. 플레이어는 어느 것이 진짜인지 모른다.

import { COMPANIES, N, TICKER_INDEX } from './data/companies';
import {
  BADGES,
  NICK_ADJ,
  NICK_NOUN,
  QUESTION_DOWN,
  QUESTION_UP,
  CLOSE_TALK,
  COMMENTS,
  COMMODITY_TALK,
  DOWN_MORE,
  DOWN_TEMPLATES,
  EARN_BEAT,
  EARN_INLINE,
  EARN_MISS,
  EARN_PREVIEW,
  ENDINGS,
  FLAT_TALK,
  INDEX_DOWN,
  INDEX_UP,
  LOSS_TEMPLATES,
  MACRO_REACT,
  NEWS_REACT,
  OPENERS,
  OPEN_TALK,
  PERSONAS,
  PROFIT_TEMPLATES,
  RUMOR_GENERIC,
  RUMOR_PANDORA,
  SESSION_TALK,
  UP_MORE,
  UP_TEMPLATES,
  VOLUME_TALK,
  type Persona,
} from './data/community';
import { BAR_MS, DAY, etWall, type Session } from './calendar';
import { pandoraTransitionSoon } from './arcs';
import { Rng, STREAM, strKey } from './rng';
import type { MarketState, NewsItem, Post } from './types';

const BARS_PER_DAY = DAY / BAR_MS;
const RECENT_KEYS = 2000;

function rateFor(session: Session, t: number): number {
  const d = etWall(t).dow;
  if (d === 0 || d === 6) return 0.25;
  return session === 'regular' ? 2.5 : session === 'pre' ? 1.5 : session === 'day' ? 1.0 : 0.4;
}

export function tossNick(rng: Rng): string {
  return `${rng.pick(NICK_ADJ)} ${rng.pick(NICK_NOUN)}${rng.chance(0.4) ? rng.int(1, 999) : ''}`;
}

const anon = tossNick;

function badgeOf(rng: Rng): string | undefined {
  let r = rng.next();
  for (const [b, p] of BADGES) {
    if (r < p) return b;
    r -= p;
  }
  return undefined;
}

function personaFor(ticker: string | undefined, rng: Rng): Persona {
  if (ticker) {
    const fans = PERSONAS.filter((p) => p.tickers.includes(ticker));
    if (fans.length && rng.chance(0.6)) return rng.pick(fans);
  }
  return rng.pick(PERSONAS);
}

function pctStr(x: number): string {
  const v = Math.round(x * 1000) / 10;
  return `${v >= 0 ? '+' : ''}${v}%`;
}

function typo(text: string, rng: Rng): string {
  if (!rng.chance(0.05)) return text;
  const i = text.indexOf(' ', rng.int(0, Math.max(0, text.length - 1)));
  return i > 0 ? text.slice(0, i) + text.slice(i + 1) : text;
}

export interface CommunityInput {
  state: MarketState;
  bar: number;
  t0: number;
  session: Session;
  /** 최근 30분 뉴스 */
  recentNews: NewsItem[];
  /** 종목별 상대 거래량 (평소 = 1) */
  activity?: Float64Array;
}

/** 문장의 중복 판정 키: 숫자·공백·문장부호를 빼서 "같은 말"이면 같은 키 */
export function postKey(text: string): number {
  return strKey(text.replace(/[\d.,+\-%\s!?~…ㅋㅠ]/g, ''));
}

export function generatePosts(inp: CommunityInput): Post[] {
  const { state, bar, t0, session } = inp;
  const rng = Rng.of(state.seed, STREAM.community, bar);
  const changes = state.stocks.map((s) => (s.prevClose > 0 ? s.display / s.prevClose - 1 : 0));
  const idxChange = state.index.prevClose > 0 ? state.index.level / state.index.prevClose - 1 : 0;
  const maxMove = Math.max(...changes.map(Math.abs));
  const open = session !== 'closed';
  const act = inp.activity ?? new Float64Array(N).fill(1);

  // 종목별 관심도 = 시총 크기 × 거래 활발함. 시장 전체가 뜨거우면 글도 많아진다
  const weights = COMPANIES.map((c, i) => Math.pow(c.capT, 0.55) * Math.pow(Math.max(0.2, act[i]), 1.3) * (1 + 6 * Math.abs(changes[i])));
  const baseW = COMPANIES.map((c) => Math.pow(c.capT, 0.55));
  const wSum = weights.reduce((a, b) => a + b, 0);
  const heatMkt = open ? Math.min(5, Math.max(0.6, wSum / baseW.reduce((a, b) => a + b, 0))) : 1;
  const spike = Math.min(3, 1 + Math.max(0, maxMove - 0.05) * 25 + Math.max(0, Math.abs(idxChange) - 0.02) * 60);
  const count = rng.poisson(rateFor(session, t0) * 1.6 * (open ? heatMkt * spike : 1));

  const recent = state.recentPostKeys ?? (state.recentPostKeys = []);
  const seen = new Set(recent);
  const posts: Post[] = [];
  const pickTicker = (): number => {
    let r = rng.next() * wSum;
    for (let i = 0; i < N; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }
    return N - 1;
  };

  const make = (tag: Post['tag'], core: string, ticker?: string, persona?: Persona, truth?: boolean): boolean => {
    const key = postKey(core);
    if (seen.has(key)) return false;
    seen.add(key);
    recent.push(key);
    if (recent.length > RECENT_KEYS) recent.splice(0, recent.length - RECENT_KEYS);
    const fixed = persona !== undefined || rng.chance(0.3);
    const p = persona ?? personaFor(ticker, rng);
    const author = fixed ? rng.pick(p.nicks) : anon(rng);
    let body = tag === '뇌피셜' || tag === '정보' ? core : rng.pick(OPENERS) + core + rng.pick(ENDINGS);
    if (fixed && rng.chance(0.4)) body += rng.pick(p.tails);
    body = typo(body, rng);
    const hot = Math.abs(maxMove) > 0.08 || tag === '뇌피셜' || tag === '인증' || (ticker ? act[TICKER_INDEX[ticker]] > 3 : false);
    const nComments = rng.poisson(hot ? 2.2 : 0.7);
    const used = new Set<string>();
    const comments = [];
    for (let k = 0; k < Math.min(5, nComments); k++) {
      const text = rng.pick(COMMENTS);
      if (used.has(text)) continue;
      used.add(text);
      comments.push({ author: rng.chance(0.25) ? rng.pick(rng.pick(PERSONAS).nicks) : anon(rng), text });
    }
    posts.push({
      id: `p${state.postSeq++}`,
      time: t0 + rng.int(0, 299) * 1000,
      tag,
      author,
      fixed,
      text: body,
      ticker,
      up: rng.poisson(hot ? 14 : 3),
      down: rng.poisson(hot ? 4 : 1),
      comments,
      truth,
      badge: badgeOf(rng),
      // 종목 글의 절반 정도는 보유 인증이 붙는다 (수익률은 오늘 등락 쪽으로 치우친다)
      hold: ticker && rng.chance(0.5) ? Math.round((rng.normal() * 22 + 400 * changes[TICKER_INDEX[ticker]]) * 10) / 10 : undefined,
    });
    return true;
  };

  const fillFor = (i: number) => (s: string) =>
    s
      .replaceAll('{t}', COMPANIES[i].ticker)
      .replaceAll('{name}', COMPANIES[i].name)
      .replaceAll('{pct}', pctStr(changes[i]))
      .replaceAll('{abs}', String(Math.abs(Math.round(changes[i] * 1000) / 10)))
      .replaceAll('{x}', String(Math.max(2, Math.round(act[i]))));

  // 뉴스 반응: 실적·지표는 전용 말투
  const reactTo = (n: NewsItem): boolean => {
    const ti = n.tickers[0] ?? (n.impact.UNO ? 'RDA' : undefined);
    const i = ti && ti in TICKER_INDEX ? TICKER_INDEX[ti] : rng.int(0, N - 1);
    const fill = fillFor(i);
    const headline = n.headline.replace('[루머] ', '').slice(0, 30);
    if (n.eventId?.startsWith('earn-')) {
      if (n.eventPhase === 'preview') return make('잡담', fill(rng.pick(EARN_PREVIEW)).replace('{when}', n.headline.includes('내일') ? '내일' : '오늘'), COMPANIES[i].ticker);
      const A = n.impact[COMPANIES[i].ticker] ?? 0;
      const pool = A > 3 ? EARN_BEAT : A < -3 ? EARN_MISS : EARN_INLINE;
      return make(rng.chance(0.3) ? '정보' : '잡담', fill(rng.pick(pool)), COMPANIES[i].ticker);
    }
    if (n.category === 'macro') return make('잡담', rng.pick(MACRO_REACT).replaceAll('{headline}', headline));
    return make(rng.chance(0.4) ? '정보' : '잡담', rng.pick(NEWS_REACT).replaceAll('{headline}', headline).replaceAll('{t}', COMPANIES[i].ticker), n.tickers[0]);
  };

  const etMin = etWall(t0).minuteOfDay;
  const nearOpen = session === 'regular' && etMin < 9 * 60 + 30 + 20;
  const nearClose = session === 'regular' && etMin >= 15 * 60 + 40;

  for (let k = 0; k < count; k++) {
    // 같은 말이 걸리면 몇 번 다시 고른다. 그래도 안 되면 그 글은 건너뛴다
    for (let tries = 0; tries < 5; tries++) {
      const r = rng.next();
      let ok = false;
      if (open && r < 0.5) {
        const i = pickTicker();
        const c = changes[i];
        const fill = fillFor(i);
        const t = COMPANIES[i].ticker;
        const rr = rng.next();
        if ((nearOpen || nearClose) && rr < 0.2) ok = make('잡담', fill(rng.pick(nearOpen ? OPEN_TALK : CLOSE_TALK)), t);
        else if (act[i] > 2.5 && rr < 0.35) ok = make('잡담', fill(rng.pick(VOLUME_TALK)), t);
        else if (Math.abs(c) >= 0.02 && rr < 0.5) ok = make('인증', fill(rng.pick(c > 0 ? PROFIT_TEMPLATES : LOSS_TEMPLATES)), t);
        else if (Math.abs(c) >= 0.02 && rr < 0.62) ok = make('질문', fill(rng.pick(c > 0 ? QUESTION_UP : QUESTION_DOWN)), t);
        else if (Math.abs(c) < 0.006) ok = make('잡담', fill(rng.pick(FLAT_TALK)), t);
        else if (c >= 0) ok = make('잡담', fill(rng.pick(rng.chance(0.5) ? UP_TEMPLATES : UP_MORE)), t);
        else ok = make('잡담', fill(rng.pick(rng.chance(0.5) ? DOWN_TEMPLATES : DOWN_MORE)), t);
      } else if (inp.recentNews.length && r < 0.72) {
        ok = reactTo(rng.pick(inp.recentNews));
      } else if (open && r < 0.78) {
        ok = make('잡담', rng.pick(idxChange >= 0 ? INDEX_UP : INDEX_DOWN));
      } else if (r < 0.88) {
        const p = rng.pick(PERSONAS);
        ok = make('잡담', rng.pick(p.chatter), p.tickers[0], p);
      } else if (r < 0.94) {
        const text = rng
          .pick(COMMODITY_TALK)
          .replace('{vib}', Math.round(state.vib.display).toLocaleString('en-US'))
          .replace('{uno}', Math.round(state.uno.display).toLocaleString('en-US'));
        ok = make(rng.chance(0.5) ? '정보' : '잡담', text, 'RDA');
      } else {
        ok = make('잡담', rng.pick(SESSION_TALK[session]).replace('{t}', COMPANIES[pickTicker()].ticker));
      }
      if (ok) break;
    }
  }

  // 판도라 루머 (뇌피셜). 단계 전이 10일 전부터는 진짜 루머가 섞인다.
  const w = rateFor(session, t0);
  const soon = pandoraTransitionSoon(state.pandora, t0, 10);
  if (soon && rng.chance((0.5 / BARS_PER_DAY) * w * 2)) {
    const insider = PERSONAS.find((p) => p.key === 'pandora')!;
    make('뇌피셜', rng.pick(RUMOR_PANDORA), 'RDA', rng.chance(0.5) ? insider : undefined, true);
  }
  if (state.pandora.stage !== '휴면' && rng.chance((0.06 / BARS_PER_DAY) * w * 2)) {
    make('뇌피셜', rng.pick(RUMOR_PANDORA), 'RDA', undefined, false);
  }
  if (rng.chance((0.5 / BARS_PER_DAY) * w)) {
    const c = COMPANIES[rng.int(0, N - 1)];
    make('뇌피셜', rng.pick(RUMOR_GENERIC).replaceAll('{name}', c.name).replaceAll('{t}', c.ticker), c.ticker);
  }

  posts.sort((a, b) => a.time - b.time);
  return posts;
}
