// NUX Space 피드 생성 (엔진 12장). 가격·뉴스·아크·거래량에 반응해 글이 생긴다.
// - 거래가 몰리는 종목(뉴스·실적·장 시작과 마감)에 글이 더 많이 올라온다.
// - 최근에 올라온 문장은 다시 올라오지 않는다 (state.recentPostKeys).
// 아크 전조 루머의 약 30%만 사실이다 [확정]. 플레이어는 어느 것이 진짜인지 모른다.

import { ALL_COMPANIES, ALL_INDEX, COMPANIES, N, TICKER_INDEX } from './data/companies';
import { seasoning } from './listings';
import { ipoPosts } from './data/ipoTalk';
import {
  EARN_CALL_DOWN,
  EARN_CALL_FLIP_DOWN,
  EARN_CALL_FLIP_UP,
  EARN_CALL_UP,
  GAL_EARN_CALL_DOWN,
  GAL_EARN_CALL_FLIP_DOWN,
  GAL_EARN_CALL_FLIP_UP,
  GAL_EARN_CALL_UP,
  BADGES,
  BUY_PROOF,
  BUY_PROOF_GAL,
  CITY_CODES,
  GAL_ANON,
  GAL_CLOSE,
  GAL_DOWN,
  GAL_EARN_BEAT,
  GAL_EARN_MISS,
  GAL_EARN_PREVIEW,
  GAL_ENDINGS,
  GAL_FLAT,
  GAL_INDEX_DOWN,
  GAL_INDEX_UP,
  GAL_MACRO,
  GAL_NEWS,
  GAL_OPEN,
  GAL_OPENERS,
  GAL_QUESTION,
  GAL_UP,
  GAL_VOLUME,
  HOLD_PROOF,
  HOLD_PROOF_GAL,
  SELL_LOSS,
  SELL_LOSS_GAL,
  SELL_PROFIT,
  SELL_PROFIT_GAL,
  NICK_ADJ,
  NICK_NOUN,
  QUESTION_DOWN,
  QUESTION_UP,
  CLOSE_TALK,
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
  MACRO_REACT,
  PRES_REACT,
  GAL_PRES,
  NEWS_REACT,
  OPENERS,
  OPEN_TALK,
  PERSONAS,
  RUMOR_GENERIC,
  RUMOR_PANDORA,
  SESSION_TALK,
  UP_MORE,
  UP_TEMPLATES,
  VOLUME_TALK,
  BEAR_POSTS,
  BEAR_POSTS_GAL,
  BULL_POSTS,
  BULL_POSTS_GAL,
  type Persona,
} from './data/community';
import { CEOS, CEO_TALK, LIFE_TALK, MACRO_TALK, META_TALK, PANDORA_TALK, PRES_TALK, SLANG, WORLD_TALK } from './data/communityTalk';
import { shortName, slangName } from './data/nicknames';
import { PRESIDENT } from './data/president';
import { POST_COMMENTS, TAILS, baseText, callName, withTail, type PostKind } from './data/reactions';
import { ceoOf, newsSign, reactorFor, rivalOf } from './articleComments';
import { CEO_TALK_MORE, COMPANY_TALK, DEBATE, DEBATE_REPLY_ANY, DEBATE_REPLY_BEAR, DEBATE_REPLY_BULL, GAL_COMPANY_TALK, GAL_MARKET_DEBATE, GAL_NEWS_DEBATE, MARKET_DEBATE, NEWS_DEBATE } from './data/discussion';
import { BAR_MS, DAY, etWall, type Session } from './calendar';
import { pandoraTransitionSoon } from './arcs';
import { Rng, STREAM, strKey } from './rng';
import type { MarketState, NewsItem, Post, TradeProof } from './types';

const BARS_PER_DAY = DAY / BAR_MS;
/** 기사 얘기가 든 토론 문장 (회사 이야기 글 댓글에는 쓰지 않는다) */
const NEWSY = /기사|뉴스|재료|공시|본문|출처/;
const RECENT_KEYS = 2000;
/** 다른 글에 같은 댓글이 겹치지 않게 기억해 두는 최근 댓글 수 */
const RECENT_COMMENT_KEYS = 60;

function rateFor(session: Session, t: number): number {
  const d = etWall(t).dow;
  if (d === 0 || d === 6) return 0.25;
  return session === 'regular' ? 2.5 : session === 'pre' ? 1.5 : session === 'day' ? 1.0 : 0.4;
}

export function tossNick(rng: Rng): string {
  return `${rng.pick(NICK_ADJ)} ${rng.pick(NICK_NOUN)}${rng.chance(0.4) ? rng.int(1, 999) : ''}`;
}

const anon = tossNick;

/** 주식 갤러리식 익명 닉네임: ㅇㅇ(NC.77) */
export function galNick(rng: Rng): string {
  return `${rng.pick(GAL_ANON)}(${rng.pick(CITY_CODES)}.${rng.int(1, 254)})`;
}

const money = (v: number) => `${v >= 0 ? '+' : '-'}${Math.round(Math.abs(v)).toLocaleString('en-US')} NUD`;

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

/** 줄임말·은어로 바꾼다 (연합준비은행 → 연준, 프리마켓 → 프장 …) */
export function slangify(text: string, rng: Rng): string {
  let out = text;
  for (const [re, to, p] of SLANG) {
    if (!re.test(out)) continue;
    re.lastIndex = 0;
    out = out.replace(re, (m) => (rng.chance(p) ? rng.pick(to) : m));
  }
  return out;
}

/** 글에 인용할 기사 제목: 말머리를 떼고, 말줄임표 앞까지 또는 34자 안에서 띄어쓰기 기준으로 자른다 */
export function shortHead(h: string): string {
  let s = h.replace(/^\[(루머|속보)\] /, '');
  const dots = s.indexOf('…');
  if (dots > 8) s = s.slice(0, dots);
  if (s.length > 34) {
    const cut = s.lastIndexOf(' ', 34);
    s = s.slice(0, cut > 12 ? cut : 34);
  }
  return s.trim();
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

/**
 * 장 분위기 (-2 ~ +2): 오늘 지수 등락과 최근 5거래일 흐름. 0.3을 넘으면 불장·하락장 글이 늘어난다.
 * 오늘 ±1.2%면 0.6, 최근 5일 ±4%면 0.4 만큼 더한다.
 */
export function marketMood(state: MarketState): number {
  const lv = state.index.level;
  const day = state.index.prevClose > 0 ? lv / state.index.prevClose - 1 : 0;
  const closes = state.futures?.closes ?? [];
  const base = closes.length >= 5 ? closes[closes.length - 5] : closes[0];
  const trend = base ? lv / base - 1 : 0;
  return Math.max(-2, Math.min(2, (day / 0.012) * 0.6 + (trend / 0.04) * 0.4));
}

/** 커뮤니티에서 부르는 목표가: 지금 가격의 1.2~2배를 보기 좋은 숫자로 */
function niceTarget(px: number, mult: number): string {
  const v = px * mult;
  const step = v >= 1000 ? 100 : v >= 300 ? 50 : v >= 100 ? 10 : 5;
  return Math.max(step, Math.round(v / step) * step).toLocaleString('en-US');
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
  const mood = marketMood(state);
  // 장이 한쪽으로 크게 움직이면 글도 많아진다
  const moodHeat = 1 + 0.35 * Math.max(0, Math.abs(mood) - 0.5);
  const count = rng.poisson(rateFor(session, t0) * 1.6 * (open ? heatMkt * spike : 1) * moodHeat);

  const recent = state.recentPostKeys ?? (state.recentPostKeys = []);
  const seen = new Set(recent);
  const recentCKeys = state.recentCommentKeys ?? (state.recentCommentKeys = []);
  const recentC = new Set(recentCKeys);
  // 지금 만드는 글의 종류 (댓글 고를 때 쓴다)
  let kind: PostKind = 'chatter';
  let srcNews: NewsItem | undefined;
  /** 지금 만드는 글이 토론 글인가 (댓글도 근거를 붙여 다툰다) */
  let debatePost = false;
  const K = (k: PostKind, n?: NewsItem) => {
    kind = k;
    srcNews = n;
    debatePost = false;
  };
  const posts: Post[] = [];
  const pickTicker = (): number => {
    let r = rng.next() * wSum;
    for (let i = 0; i < N; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }
    return N - 1;
  };

  // 이번 글의 말투. 매 글마다 새로 고른다 (절반쯤 주식 갤러리 말투)
  let gall = false;
  const V = (toss: string[], gal: string[]) => rng.pick(gall ? gal : toss);

  const make = (tag: Post['tag'], core: string, ticker?: string, persona?: Persona, truth?: boolean, proof?: TradeProof): boolean => {
    // 거래 인증은 숫자(수량·손익)가 달라야 다른 글로 본다
    const key = proof ? strKey(core) : postKey(core);
    if (seen.has(key)) return false;
    seen.add(key);
    recent.push(key);
    if (recent.length > RECENT_KEYS) recent.splice(0, recent.length - RECENT_KEYS);
    const fixed = persona !== undefined || rng.chance(gall ? 0.3 : 0.15);
    const p = persona ?? personaFor(ticker, rng);
    const author = fixed ? rng.pick(p.nicks) : gall ? galNick(rng) : anon(rng);
    let body = tag === '뇌피셜' || tag === '정보' || tag === '토론' || proof ? core : V(OPENERS, GAL_OPENERS) + core + V(ENDINGS, GAL_ENDINGS);
    if (fixed && !proof && rng.chance(0.4)) body += rng.pick(p.tails);
    body = typo(proof ? body : slangify(body, rng), rng);
    const hot = Math.abs(maxMove) > 0.08 || tag === '뇌피셜' || tag === '인증' || (ticker ? act[TICKER_INDEX[ticker]] > 3 : false);
    // 댓글: 글 종류에 맞는 말만. 뉴스 글은 그 뉴스 내용에 맞춰 많이 달린다. 최근 다른 글에 달린 말은 다시 쓰지 않는다
    const src = kind === 'news' ? srcNews : undefined;
    const nComments = src
      ? Math.min(28, rng.poisson((src.importance === 3 ? 12 : src.importance === 2 ? 6 : 3) * (hot ? 1.4 : 1) * (debatePost ? 1.5 : 1)))
      : Math.min(12, rng.poisson((hot ? 2.4 : 0.9) * (kind === 'earnUp' || kind === 'earnDown' ? 2 : 1) * (tag === '토론' ? 3.5 : 1)));
    const reactor = src ? reactorFor(src) : undefined;
    const sign = src ? newsSign(src) : 0;
    const cFill = (x: string) => (ticker ? x.replaceAll('{t}', ticker).replaceAll('{name}', callName(COMPANIES[TICKER_INDEX[ticker]].name, ticker, rng.next())) : x.replaceAll('{t}', '이거').replaceAll('{name}', '여기'));
    const used = new Set<number>();
    const comments = [];
    for (let k = 0; k < nComments; k++) {
      for (let tries = 0; tries < 6; tries++) {
        let text: string;
        if (reactor) {
          const r = rng.next();
          const st = (sign === 0 ? 0 : r < 0.7 ? sign : r < 0.85 ? -sign : 0) as 1 | -1 | 0;
          text = rng.chance(debatePost ? 0.65 : 0.3) ? reactor.debate(rng, st) : reactor.fill(reactor.pick(rng, st));
        } else if (tag === '토론') {
          // 회사 이야기 토론 글: 근거를 붙여 거들거나 반박
          const r = rng.next();
          const pool = (r < 0.3 ? DEBATE.any.up : r < 0.6 ? DEBATE.any.down : r < 0.75 ? DEBATE.any.any : r < 0.85 ? DEBATE_REPLY_BULL : r < 0.95 ? DEBATE_REPLY_BEAR : DEBATE_REPLY_ANY).filter((x) => !NEWSY.test(x));
          text = cFill(rng.pick(pool.length ? pool : DEBATE_REPLY_BULL)).replaceAll('{rival}', rivalOf(ticker, rng.next())).replaceAll('{ceo}', ceoOf(ticker));
        } else text = cFill(rng.pick(rng.chance(0.8) ? POST_COMMENTS[kind] : POST_COMMENTS.chatter));
        // 같은 글 안에서, 그리고 최근 다른 글들과 같은 말이 겹치지 않게 본 문장으로 비교한다
        const ck = strKey(baseText(text));
        if (used.has(ck) || recentC.has(ck)) continue;
        used.add(ck);
        recentC.add(ck);
        recentCKeys.push(ck);
        text = slangify(text, rng);
        if (rng.chance(0.2)) text = withTail(text, rng.pick(TAILS));
        const g = rng.chance(gall ? 0.75 : 0.3);
        comments.push({ author: rng.chance(0.2) ? rng.pick(rng.pick(PERSONAS).nicks) : g ? galNick(rng) : anon(rng), text });
        break;
      }
    }
    if (recentCKeys.length > RECENT_COMMENT_KEYS) {
      const drop = recentCKeys.splice(0, recentCKeys.length - RECENT_COMMENT_KEYS);
      for (const d of drop) recentC.delete(d);
    }
    posts.push({
      id: `p${state.postSeq++}`,
      time: t0 + rng.int(0, 299) * 1000,
      tag,
      author,
      fixed,
      text: body,
      ticker,
      up: rng.poisson((hot ? 14 : 3) * (tag === '토론' ? 2.2 : 1)),
      down: rng.poisson(hot ? 4 : 1),
      comments,
      truth,
      badge: gall && !fixed ? undefined : badgeOf(rng),
      // 종목 글의 절반 정도는 보유 수익률이 붙는다 (오늘 등락 쪽으로 치우친다). 거래 인증 글은 인증 내역을 따른다
      hold: proof
        ? proof.kind === 'buy'
          ? undefined
          : Math.round((proof.price / proof.avg - 1) * 1000) / 10
        : ticker && !gall && rng.chance(0.5)
          ? Math.round((rng.normal() * 22 + 400 * changes[TICKER_INDEX[ticker]]) * seasoning(ticker, t0) * 10) / 10
          : undefined,
      proof,
      voice: gall ? 'gall' : 'toss',
    });
    return true;
  };

  // 회사는 약칭·은어로 부른다 (리소스 디벨롭먼트 어드미니스트레이션 → RDA, 웨인 엔터프라이즈 → 웨인). 티커도 가끔 약칭으로
  const fillFor = (i: number, keepTicker = false) => (s: string) =>
    s
      .replaceAll('{t}', keepTicker || rng.chance(0.65) ? COMPANIES[i].ticker : shortName(COMPANIES[i].ticker, COMPANIES[i].name))
      .replaceAll('{name}', slangName(COMPANIES[i].ticker, COMPANIES[i].name, rng.next()))
      .replaceAll('{pct}', pctStr(changes[i]))
      .replaceAll('{abs}', String(Math.abs(Math.round(changes[i] * 1000) / 10)))
      .replaceAll('{rival}', rivalOf(COMPANIES[i].ticker, rng.next()))
      .replaceAll('{ceo}', ceoOf(COMPANIES[i].ticker))
      .replaceAll('{x}', String(Math.max(2, Math.round(act[i]))));

  // 뉴스 반응: 실적·지표는 전용 말투
  const reactTo = (n: NewsItem): boolean => {
    if (n.ipo) {
      const c = ALL_COMPANIES[ALL_INDEX[n.ipo]];
      const v = ipoPosts(n.eventId!.split('-').pop()!);
      K('news', n);
      const text = V(v.toss, v.gal).replaceAll('{name}', shortName(c.ticker, c.name)).replaceAll('{t}', c.ticker).replaceAll('{ceo}', ceoOf(c.ticker)).replaceAll('{rival}', rivalOf(c.ticker, rng.next()));
      return make(rng.chance(0.4) ? '토론' : '잡담', text, c.ticker in TICKER_INDEX ? c.ticker : undefined);
    }
    const ti = n.tickers[0] ?? (n.impact.UNO ? 'RDA' : undefined);
    const i = ti && ti in TICKER_INDEX ? TICKER_INDEX[ti] : rng.int(0, N - 1);
    const fill = fillFor(i);
    const headline = shortHead(n.headline);
    if (n.eventId?.startsWith('earn-') && n.eventPhase !== 'transcript') {
      K('earnPre');
      if (n.eventPhase === 'preview') return make('잡담', fill(V(EARN_PREVIEW, GAL_EARN_PREVIEW)).replace('{when}', n.headline.includes('내일') ? '내일' : '오늘'), COMPANIES[i].ticker);
      const A = n.impact[COMPANIES[i].ticker] ?? 0;
      if (n.eventPhase === 'call') {
        K(A > 1 ? 'earnUp' : A < -1 ? 'earnDown' : 'chatter');
        const flip = n.flip === -1 ? 'down' : n.flip === 1 ? 'up' : '';
        const [toss, gal] = flip === 'down' ? [EARN_CALL_FLIP_DOWN, GAL_EARN_CALL_FLIP_DOWN] : flip === 'up' ? [EARN_CALL_FLIP_UP, GAL_EARN_CALL_FLIP_UP] : A >= 0 ? [EARN_CALL_UP, GAL_EARN_CALL_UP] : [EARN_CALL_DOWN, GAL_EARN_CALL_DOWN];
        return make('잡담', fill(V(toss, gal)), COMPANIES[i].ticker);
      }
      K(A > 3 ? 'earnUp' : A < -3 ? 'earnDown' : 'chatter');
      const pool = A > 3 ? (gall ? GAL_EARN_BEAT : EARN_BEAT) : A < -3 ? (gall ? GAL_EARN_MISS : EARN_MISS) : EARN_INLINE;
      return make(rng.chance(0.3) ? '정보' : '잡담', fill(rng.pick(pool)), COMPANIES[i].ticker);
    }
    K('news', n);
    // 절반 가까이는 기사 내용을 두고 의견을 묻는 토론 글
    if (rng.chance(n.importance >= 2 ? 0.55 : 0.4)) {
      debatePost = true;
      const cos = n.tickers.filter((x) => x in TICKER_INDEX);
      const hasCo = cos.length >= 1 && cos.length <= 4;
      const tpl = hasCo ? V(NEWS_DEBATE, GAL_NEWS_DEBATE) : V(MARKET_DEBATE, GAL_MARKET_DEBATE);
      return make('토론', fill(tpl).replaceAll('{headline}', headline), hasCo ? COMPANIES[i].ticker : undefined);
    }
    if (n.category === 'macro') return make('잡담', V(MACRO_REACT, GAL_MACRO).replaceAll('{headline}', headline));
    if (n.category === 'politics') return make(rng.chance(0.5) ? '뇌피셜' : '잡담', V(PRES_REACT, GAL_PRES).replaceAll('{headline}', headline.replace('스트랜드 대통령 ', '')), n.tickers.length === 1 ? n.tickers[0] : undefined);
    return make(rng.chance(0.4) ? '정보' : '잡담', V(NEWS_REACT, GAL_NEWS).replaceAll('{headline}', headline).replaceAll('{t}', COMPANIES[i].ticker), n.tickers[0]);
  };

  // 토스식 거래 인증: 구매 / 판매(익절·손절) / 보유. 수량·평단·손익은 지금 가격으로 맞춘다
  const proofPost = (i: number): boolean => {
    const t = COMPANIES[i].ticker;
    const px = state.stocks[i].display;
    const c = changes[i];
    const amount = Math.exp(Math.log(9000) + 1.25 * rng.normal()); // 한 번에 거래하는 금액 (NUD)
    const n = Math.max(1, Math.round(amount / px));
    const r0 = rng.next();
    const kind: TradeProof['kind'] = r0 < 0.35 ? 'buy' : r0 < 0.75 ? 'sell' : 'hold';
    const round2 = (v: number) => Math.round(v * 100) / 100;
    if (kind === 'buy') {
      K('buy');
      const avg = round2(px);
      return make('인증', fillFor(i, true)(V(BUY_PROOF, BUY_PROOF_GAL)).replaceAll('{n}', String(n)), t, undefined, undefined, { kind, shares: n, avg, price: avg });
    }
    // 수익률: 오늘 오른 종목은 익절, 내린 종목은 손절 쪽으로 치우친다
    const ret = Math.max(-0.7, Math.min(3, (0.04 + 0.22 * rng.normal() + 4 * c) * seasoning(t, t0)));
    const avg = round2(px / (1 + ret));
    const pnl = (px - avg) * n;
    const proof: TradeProof = { kind, shares: n, avg, price: round2(px), pnl };
    K(kind === 'hold' ? 'hold' : pnl >= 0 ? 'profit' : 'loss');
    const tpl = kind === 'hold' ? V(HOLD_PROOF, HOLD_PROOF_GAL) : pnl >= 0 ? V(SELL_PROFIT, SELL_PROFIT_GAL) : V(SELL_LOSS, SELL_LOSS_GAL);
    return make('인증', fillFor(i, true)(tpl).replaceAll('{n}', String(n)).replaceAll('{pnl}', money(pnl)), t, undefined, undefined, proof);
  };

  // 종목 밖 이야기: 거시경제·대통령·CEO·세계관 사건·일상·커뮤 분위기
  const pres = state.president;
  const presHot = (pres?.pending.length ?? 0) > 0;
  const talkFill = (x: string) =>
    x
      .replaceAll('{pres}', rng.pick(['스트랜드', '스트랜드', '대통령', '브리짓']))
      .replaceAll('{chair}', PRESIDENT.chairShort)
      .replaceAll('{rate}', String(state.schedule.policyRate ?? 4.25))
      .replaceAll('{vib}', Math.round(state.vib.display).toLocaleString('en-US'))
      .replaceAll('{uno}', Math.round(state.uno.display).toLocaleString('en-US'));
  const topicTalk = (): boolean => {
    K('chatter');
    const r2 = rng.next();
    // 대통령 위협이 걸려 있으면 대통령 얘기가 늘고, 판도라가 움직이면 판도라 얘기가 는다
    const wPres = presHot ? 0.24 : 0.12;
    const wPand = state.pandora.stage === '휴면' ? 0.03 : 0.12;
    if (r2 < 0.12) return make('잡담', talkFill(rng.pick(MACRO_TALK)));
    if (r2 < 0.12 + wPres) return make(rng.chance(0.25) ? '뇌피셜' : '잡담', talkFill(rng.pick(PRES_TALK)));
    let x = r2 - 0.12 - wPres;
    // CEO 이야기: 대표 이름이 알려진 회사 전부
    if (x < 0.22) {
      const named = COMPANIES.filter((c) => ceoOf(c.ticker) !== '대표');
      const fixedCeo = rng.chance(0.4) ? rng.pick(CEOS) : null;
      const t = fixedCeo ? fixedCeo.t : rng.pick(named).ticker;
      const i = TICKER_INDEX[t];
      if (i === undefined) return false;
      const ceo = fixedCeo ? fixedCeo.ceo : ceoOf(t);
      const tpl = rng.chance(0.5) ? rng.pick(CEO_TALK) : rng.pick(CEO_TALK_MORE);
      return make(rng.chance(0.15) ? '뇌피셜' : '잡담', fillFor(i)(tpl.replaceAll('{ceo}', ceo).replaceAll('{co}', '{name}')), t);
    }
    x -= 0.22;
    // 회사 이야기: 사업·경쟁·밸류 (관심 많은 종목 위주)
    if (x < 0.2) {
      const i = pickTicker();
      return make(rng.chance(0.35) ? '토론' : '잡담', fillFor(i)(V(COMPANY_TALK, GAL_COMPANY_TALK)), COMPANIES[i].ticker);
    }
    x -= 0.2;
    if (x < wPand) return make(rng.chance(0.3) ? '뇌피셜' : '잡담', rng.pick(PANDORA_TALK[state.pandora.stage] ?? PANDORA_TALK['휴면']), 'RDA');
    x -= wPand;
    if (x < 0.08) return make('잡담', talkFill(rng.pick(WORLD_TALK)));
    if (x < 0.18) return make('잡담', fillFor(pickTicker())(rng.pick(LIFE_TALK)));
    return make('잡담', talkFill(rng.pick(META_TALK)));
  };

  // 장 분위기 글: 불장이면 "어디까지 간다·대풀롱", 하락장이면 구조대·한강 수온 같은 밈
  const moodPost = (): boolean => {
    const bull = mood > 0;
    K(bull ? 'bull' : 'bear');
    // 오늘 많이 오른(내린) 종목이 주인공이 된다
    const w = changes.map((c, i) => Math.pow(COMPANIES[i].capT, 0.4) * Math.exp((bull ? c : -c) * 40));
    let x = rng.next() * w.reduce((a, b) => a + b, 0);
    let i = 0;
    for (; i < N - 1; i++) {
      x -= w[i];
      if (x <= 0) break;
    }
    const px = state.stocks[i].display;
    const tpl = bull ? V(BULL_POSTS, BULL_POSTS_GAL) : V(BEAR_POSTS, BEAR_POSTS_GAL);
    const text = fillFor(i)(tpl)
      .replaceAll('{target}', niceTarget(px, rng.pick([1.2, 1.3, 1.5, 1.5, 2])))
      .replaceAll('{avg}', niceTarget(px, rng.range(1.2, 1.8)))
      .replaceAll('{idx}', (Math.round((state.index.level * rng.range(1.04, 1.15)) / 100) * 100).toLocaleString('en-US'))
      .replaceAll('{loss}', String(rng.int(12, 55)));
    const hasT = /\{t\}|\{name\}/.test(tpl);
    return make(bull && rng.chance(0.2) ? '뇌피셜' : '잡담', text, hasT ? COMPANIES[i].ticker : undefined);
  };
  // 분위기 글 비율: 분위기가 0.25를 넘으면 늘기 시작해 ±1.25(지수 하루 ±2% 안팎)에서 글의 약 35%
  const pMood = Math.abs(mood) < 0.25 ? 0 : (0.08 + 0.27 * Math.min(1, Math.abs(mood) - 0.25)) * (open ? 1 : 0.6);

  // 최근 기사 중 고르기: 중요하고 최근일수록 많이 고른다
  const pickNews = (list: NewsItem[]): NewsItem => {
    const w = list.map((n) => n.importance ** 2 * Math.exp(-(t0 - n.time) / (90 * 60_000)) + 0.05);
    let r = rng.next() * w.reduce((a, b) => a + b, 0);
    for (let k = 0; k < list.length; k++) {
      r -= w[k];
      if (r <= 0) return list[k];
    }
    return list[list.length - 1];
  };

  const etMin = etWall(t0).minuteOfDay;
  const nearOpen = session === 'regular' && etMin < 9 * 60 + 30 + 20;
  const nearClose = session === 'regular' && etMin >= 15 * 60 + 40;

  for (let k = 0; k < count; k++) {
    // 같은 말이 걸리면 몇 번 다시 고른다. 그래도 안 되면 그 글은 건너뛴다
    for (let tries = 0; tries < 5; tries++) {
      const r = rng.next();
      gall = rng.chance(0.5);
      let ok = false;
      // 뉴스가 있으면 뉴스 토론이 가장 많고, 그다음 종목 시세·회사·CEO 이야기
      const hasNews = inp.recentNews.length > 0;
      if (pMood > 0 && rng.chance(pMood)) {
        ok = moodPost();
      } else if (open && r < (hasNews ? 0.34 : 0.42)) {
        const i = pickTicker();
        const c = changes[i];
        const fill = fillFor(i);
        const t = COMPANIES[i].ticker;
        const rr = rng.next();
        K(Math.abs(c) < 0.006 ? 'flat' : c > 0 ? 'up' : 'down');
        if ((nearOpen || nearClose) && rr < 0.2) ok = make('잡담', fill(nearOpen ? V(OPEN_TALK, GAL_OPEN) : V(CLOSE_TALK, GAL_CLOSE)), t);
        else if (act[i] > 2.5 && rr < 0.35 && (K('volume'), true)) ok = make('잡담', fill(V(VOLUME_TALK, GAL_VOLUME)), t);
        else if (rr < 0.5 && (Math.abs(c) >= 0.02 || rng.chance(0.35))) ok = proofPost(i);
        else if (Math.abs(c) >= 0.02 && rr < 0.62 && (K(c > 0 ? 'askUp' : 'askDown'), true)) ok = make('질문', fill(gall ? rng.pick(GAL_QUESTION) : rng.pick(c > 0 ? QUESTION_UP : QUESTION_DOWN)), t);
        else if (Math.abs(c) < 0.006) ok = make('잡담', fill(V(FLAT_TALK, GAL_FLAT)), t);
        else if (c >= 0) ok = make('잡담', fill(gall ? rng.pick(GAL_UP) : rng.pick(rng.chance(0.5) ? UP_TEMPLATES : UP_MORE)), t);
        else ok = make('잡담', fill(gall ? rng.pick(GAL_DOWN) : rng.pick(rng.chance(0.5) ? DOWN_TEMPLATES : DOWN_MORE)), t);
      } else if (hasNews && r < 0.64) {
        ok = reactTo(pickNews(inp.recentNews));
      } else if (!hasNews && r < 0.62) {
        // 뉴스가 뜸할 때는 회사 이야기
        K('chatter');
        const i = pickTicker();
        ok = make(rng.chance(0.35) ? '토론' : '잡담', fillFor(i)(V(COMPANY_TALK, GAL_COMPANY_TALK)), COMPANIES[i].ticker);
      } else if (open && r < 0.67) {
        K(idxChange >= 0 ? 'indexUp' : 'indexDown');
        ok = make('잡담', idxChange >= 0 ? V(INDEX_UP, GAL_INDEX_UP) : V(INDEX_DOWN, GAL_INDEX_DOWN));
      } else if (r < 0.86) {
        ok = topicTalk();
      } else if (r < 0.9) {
        K('chatter');
        const p = rng.pick(PERSONAS);
        ok = make('잡담', rng.pick(p.chatter), p.tickers[0], p);
      } else if (r < 0.94) {
        K('chatter');
        const text = rng
          .pick(COMMODITY_TALK)
          .replace('{vib}', Math.round(state.vib.display).toLocaleString('en-US'))
          .replace('{uno}', Math.round(state.uno.display).toLocaleString('en-US'));
        ok = make(rng.chance(0.5) ? '정보' : '잡담', text, 'RDA');
      } else {
        K('chatter');
        ok = make('잡담', rng.pick(SESSION_TALK[session]).replace('{t}', COMPANIES[pickTicker()].ticker));
      }
      if (ok) break;
    }
  }

  // 판도라 루머 (뇌피셜). 단계 전이 10일 전부터는 진짜 루머가 섞인다.
  const w = rateFor(session, t0);
  K('rumor');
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
    make('뇌피셜', rng.pick(RUMOR_GENERIC).replaceAll('{name}', slangName(c.ticker, c.name, rng.next())).replaceAll('{t}', c.ticker), c.ticker);
  }

  posts.sort((a, b) => a.time - b.time);
  return posts;
}
