// 기사 댓글. 저장하지 않고 (시드, 기사)로 정해지는 함수라서 다시 접속해도 같은 댓글이 같은 시각에 보인다.
// 기사가 나온 뒤 시간이 지날수록 댓글이 하나씩 붙는다.
// - 기사 제목·본문에서 주제(전쟁, 금리, 번복, 사고…)를 찾아 그 주제에 맞는 반응을 고른다.
// - 속보(중요도 3)·큰 충격 기사는 댓글이 훨씬 많이 달린다.
// - 답글은 원 댓글의 편(오른다/내린다)에 맞춰 달리고, 화면에서는 원 댓글 아래에 묶인다.

import { ALL_COMPANIES, ALL_INDEX, COMPANIES, TICKER_INDEX } from './data/companies';
import { IPO_DEBATE, ipoTopic } from './data/ipoTalk';
import { PERSONAS } from './data/community';
import { galNick, tossNick } from './community';
import { REPLY_ANY, REPLY_TO_BEAR, REPLY_TO_BULL, SENT_ANY, SENT_DOWN, SENT_RUMOR, SENT_UP, TAILS, baseText, withTail, callName, topicsOf, type Topic } from './data/reactions';
import { DEBATE, DEBATE_REPLY_ANY, DEBATE_REPLY_BEAR, DEBATE_REPLY_BULL } from './data/discussion';
import { SPOKES } from './news';
import { hookComment, hooksOf } from './articleHooks';
import { Rng, strKey } from './rng';
import type { NewsItem } from './types';

export interface ArticleComment {
  id: string;
  time: number;
  author: string;
  fixed: boolean;
  text: string;
  likes: number;
  /** 답글이면 원 댓글 번호 (원 댓글 id 끝의 숫자) */
  replyTo?: number;
  /** 이 댓글의 편: 1 오른다, -1 내린다, 0 중립 */
  stance: 1 | -1 | 0;
  /** 근거를 붙인 토론 댓글인가 (답글도 토론으로 받는다) */
  debate?: boolean;
}

const STREAM_ARTICLE = strKey('article-comments');
const MIN = 60_000;

/** 기사에서 가장 큰 기대 충격 (%) */
export function strongestImpact(n: NewsItem): number {
  return Object.values(n.impact).reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
}

/** 기사의 방향: 1 호재, -1 악재, 0 애매 */
export function newsSign(n: NewsItem): 1 | -1 | 0 {
  // 상장 절차 기사는 방향이 없다 (종목 자체에 충격이 있을 때만)
  if (n.ipo && !n.impact[n.ipo]) return 0;
  // 종목 충격을 먼저 본다 (원자재 값이 오르는 뉴스가 종목엔 악재인 경우가 많다)
  const main = n.tickers.find((t) => t in TICKER_INDEX && n.impact[t] !== undefined);
  const stocks = Object.entries(n.impact).filter(([t]) => t in TICKER_INDEX);
  const s = main ? n.impact[main] : stocks.length ? stocks.reduce((m, [, v]) => (Math.abs(v) > Math.abs(m) ? v : m), 0) : strongestImpact(n);
  if (s > 0.3) return 1;
  if (s < -0.3) return -1;
  if (/급등|상회|인하|승인|성공|확대|강세|사상 최대/.test(n.headline)) return 1;
  if (/급락|하회|인상|사고|강등|폭락|발동|중단/.test(n.headline)) return -1;
  return 0;
}

export interface Reactor {
  /** 이 기사에 맞는 반응 한 줄과 그 반응의 편 */
  pick(rng: Rng, stance: 1 | -1 | 0): string;
  /** 근거를 붙여 기사 내용을 두고 다투는 댓글 */
  debate(rng: Rng, stance: 1 | -1 | 0): string;
  /** 토론 댓글에 다는 답글 */
  debateReply(rng: Rng, parent: 1 | -1 | 0): string;
  fill(s: string): string;
  topics: Topic[];
}

/** 같은 업종의 다른 회사 (토론에서 비교 대상) */
export function rivalOf(ticker: string | undefined, salt: number): string {
  const co = ticker ? ALL_COMPANIES[ALL_INDEX[ticker]] : undefined;
  const pool = COMPANIES.filter((c) => c.ticker !== ticker && (!co || c.sector === co.sector || c.sector === co.sector2 || c.sector2 === co.sector));
  const list = pool.length ? pool : COMPANIES.filter((c) => c.ticker !== ticker);
  const c = list[Math.abs(Math.floor(salt * 7919)) % list.length];
  return callName(c.name, c.ticker);
}

/** 회사 대표 (없으면 '대표') */
export function ceoOf(ticker: string | undefined): string {
  const s = ticker ? SPOKES[ticker] : undefined;
  if (!s || s === '회사 대변인') return '대표';
  return s.replace(/ (CEO|회장|부사장|연구 책임자|국장|박사|관리인)$/, '');
}

/** 기사에 맞는 반응을 고르는 도구. 기사 댓글과 NUX Space 뉴스 글 댓글이 같이 쓴다 */
export function reactorFor(n: NewsItem): Reactor {
  const topics = n.ipo ? [ipoTopic(n)] : topicsOf(n.headline, n.body);
  // 종목이 여럿(시장 전체·업종 전체 기사)이면 특정 회사 얘기를 하지 않는다
  const wide = n.tickers.length > 4 || Object.keys(n.impact).filter((k) => k in TICKER_INDEX).length > 6;
  const mainTicker = n.ipo ? n.ipo : wide ? undefined : (n.tickers.find((t) => t in TICKER_INDEX) ?? Object.keys(n.impact).find((k) => k in TICKER_INDEX));
  const co = mainTicker ? ALL_COMPANIES[ALL_INDEX[mainTicker]] : undefined;
  const rival = rivalOf(mainTicker, strKey(n.id) / 4294967296);
  const fill = (s: string) =>
    s
      .replaceAll('{t}', co?.ticker ?? '이거')
      .replaceAll('{name}', co ? callName(co.name, co.ticker) : '여기')
      .replaceAll('{rival}', rival)
      .replaceAll('{ceo}', ceoOf(mainTicker));
  const rumor = n.certainty === '루머';
  const sign = newsSign(n);
  const dkey = topics.find((t) => DEBATE[t.key])?.key ?? 'any';
  const hooks = hooksOf(n);
  const hasHooks = !n.ipo && (hooks.events.length > 0 || hooks.nums.length > 0 || !!hooks.quote || !!hooks.place);
  return {
    topics,
    fill,
    debate(rng, stance) {
      const d = n.ipo ? IPO_DEBATE : DEBATE[dkey];
      // 회사가 없는 기사(거시·원자재·만기)는 회사 얘기가 든 일반 토론을 쓰지 않는다
      const generic = co && !n.ipo ? DEBATE.any : { up: [], down: [], any: [] };
      const side = stance !== 0 && stance === sign ? (stance > 0 ? d.up : d.down) : [];
      const gside = stance !== 0 && stance === sign ? (stance > 0 ? generic.up : generic.down) : [];
      const r = rng.next();
      const pool = r < 0.55 && side.length ? side : r < 0.8 ? d.any : gside.length ? gside : generic.any.length ? generic.any : d.any;
      return fill(rng.pick(pool.length ? pool : d.any));
    },
    debateReply(rng, parent) {
      const pool = parent > 0 ? DEBATE_REPLY_BULL : parent < 0 ? DEBATE_REPLY_BEAR : DEBATE_REPLY_ANY;
      return fill(rng.pick(rng.chance(0.75) ? pool : DEBATE_REPLY_ANY));
    },
    pick(rng, stance) {
      const r = rng.next();
      if (rumor && r < 0.25) return rng.pick(SENT_RUMOR);
      // 절반 가까이는 기사에 나온 숫자·발언·장소·사건을 직접 짚는 댓글
      if (hasHooks && r < 0.7) {
        const h = hookComment(hooks, rng);
        if (h) return h;
      }
      if (topics.length && r < 0.92) {
        // 제목에서 가장 먼저 잡힌 주제를 주로 쓴다
        const tp = topics.length > 1 && rng.chance(0.3) ? rng.pick(topics.slice(1)) : topics[0];
        // 기사 방향과 반대로 보는 댓글은 사실을 뒤집지 않는 중립 반응만 쓴다
        const side = stance !== 0 && stance === sign ? (stance > 0 ? tp.up : tp.down) : [];
        const pool = side.length && rng.chance(0.6) ? side : tp.any;
        return rng.pick(pool.length ? pool : tp.any);
      }
      // 반대편 의견은 사실 판단이 아닌 매매 반응 (숏·줍줍·고점 같은 말)
      if (r < 0.95 && stance !== 0) return rng.pick(stance > 0 ? SENT_UP : SENT_DOWN);
      return rng.pick(SENT_ANY);
    },
  };
}

function replyText(rng: Rng, parent: 1 | -1 | 0): string {
  if (parent !== 0 && rng.chance(0.7)) return rng.pick(parent > 0 ? REPLY_TO_BULL : REPLY_TO_BEAR);
  return rng.pick(REPLY_ANY);
}

/** 기사에 달릴 댓글 수의 평균 */
export function expectedComments(n: NewsItem): number {
  if (/동시 만기|옵션 만기|감마|단일가/.test(n.headline)) return n.importance === 3 ? 60 : 24;
  if (n.category === 'market' || n.category === 'system') return /급등|급락|발동|서킷/.test(n.headline) ? 14 : 2;
  const base = n.importance === 3 ? 42 : n.importance === 2 ? 13 : 4;
  return base * (1 + Math.min(2, Math.abs(strongestImpact(n)) / 4));
}

/** 기사 하나에 달릴 댓글 전부 (미래 시각 포함). 화면에서는 now 이전 것만 쓴다 */
export function allArticleComments(seed: number, n: NewsItem): ArticleComment[] {
  const rng = Rng.of(seed, STREAM_ARTICLE, strKey(n.id));
  const count = Math.min(120, rng.poisson(expectedComments(n)));
  const sign = newsSign(n);
  const re = reactorFor(n);
  const breaking = n.importance === 3 || count > 25;

  const out: ArticleComment[] = [];
  const used = new Set<string>();
  const unique = (gen: () => string): string | null => {
    for (let k = 0; k < 10; k++) {
      const base = gen();
      // 같은 기사에 같은 말(끝만 다른 것 포함)이 두 번 달리지 않는다
      if (used.has(baseText(base))) continue;
      used.add(baseText(base));
      return rng.chance(0.25) ? withTail(base, rng.pick(TAILS)) : base;
    }
    return null;
  };

  let t = n.time + rng.int(5, breaking ? 40 : 120) * 1000;
  // 처음엔 몰리고 갈수록 뜸해진다
  const meanGap = breaking ? 0.6 * MIN : n.importance === 2 ? 3 * MIN : 6 * MIN;
  for (let i = 0; i < count; i++) {
    const gall = rng.chance(0.4);
    const fixed = rng.chance(0.35);
    const author = fixed ? rng.pick(rng.pick(PERSONAS).nicks) : gall ? galNick(rng) : tossNick(rng);
    // 답글: 앞에 달린 댓글 중 하나 (좋아요 많은 앞쪽 댓글에 몰린다)
    const tops = out.map((c, k) => [c, k] as const).filter(([c]) => c.replyTo === undefined);
    const reply = tops.length > 0 && rng.chance(0.32);
    let stance: 1 | -1 | 0;
    let text: string | null;
    let replyTo: number | undefined;
    let debate = false;
    if (reply) {
      // 토론 댓글에는 답글이 더 잘 달린다
      const weighted = tops.flatMap((x) => (x[0].debate ? [x, x, x] : [x]));
      const k = Math.min(weighted.length - 1, Math.floor(Math.pow(rng.next(), 2.2) * weighted.length));
      const [parent, pi] = weighted[k];
      replyTo = pi;
      debate = !!parent.debate && rng.chance(0.7);
      text = unique(() => (debate ? re.debateReply(rng, parent.stance) : replyText(rng, parent.stance)));
      stance = 0;
    } else {
      // 대부분 기사 방향을 따르고, 일부는 반대로 본다
      const r = rng.next();
      stance = sign === 0 ? (r < 0.35 ? 1 : r < 0.7 ? -1 : 0) : r < 0.62 ? sign : r < 0.85 ? (-sign as 1 | -1) : 0;
      // 절반쯤은 근거를 붙인 토론 댓글 (기사 내용이 무슨 뜻인지를 두고 다툰다)
      debate = rng.chance(0.48);
      text = unique(() => (debate ? re.debate(rng, stance) : re.fill(re.pick(rng, stance))));
    }
    if (text !== null) {
      const parentTime = replyTo !== undefined ? out[replyTo].time : 0;
      out.push({
        id: `${n.id}-c${out.length}`,
        time: Math.max(Math.round(t), parentTime + 15_000),
        author,
        fixed,
        text,
        likes: rng.poisson((reply ? 1.5 : i < 5 ? (breaking ? 40 : 9) : breaking ? 5 : 2) * (debate ? 1.8 : 1)),
        replyTo,
        stance,
        debate: debate || undefined,
      });
    }
    t += -Math.log(rng.open()) * meanGap * (1 + i * (breaking ? 0.08 : 0.35));
  }
  // 답글은 원 댓글보다 늦게 달리므로 시간순으로 다시 세운다 (replyTo는 id 번호라 그대로 맞는다)
  return out.sort((a, b) => a.time - b.time);
}

export function articleComments(seed: number, n: NewsItem, now: number): ArticleComment[] {
  return allArticleComments(seed, n).filter((c) => c.time <= now);
}

/** 화면용: 원 댓글 순서대로, 각 원 댓글 아래에 답글을 묶는다. 원 댓글이 아직 안 보이면 답글도 숨긴다 */
export function threadComments(list: ArticleComment[]): { top: ArticleComment; replies: ArticleComment[] }[] {
  const groups = new Map<number, { top: ArticleComment; replies: ArticleComment[] }>();
  const out: { top: ArticleComment; replies: ArticleComment[] }[] = [];
  for (const c of list) {
    if (c.replyTo !== undefined) continue;
    const g = { top: c, replies: [] as ArticleComment[] };
    groups.set(commentNo(c), g);
    out.push(g);
  }
  for (const c of list) if (c.replyTo !== undefined) groups.get(c.replyTo)?.replies.push(c);
  return out;
}

export function commentNo(c: ArticleComment): number {
  return Number(c.id.slice(c.id.lastIndexOf('-c') + 2));
}
