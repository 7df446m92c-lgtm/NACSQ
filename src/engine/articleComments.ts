// 기사 댓글. 저장하지 않고 (시드, 기사)로 정해지는 함수라서 다시 접속해도 같은 댓글이 같은 시각에 보인다.
// 기사가 나온 뒤 시간이 지날수록 댓글이 하나씩 붙는다.
// - 기사 제목·본문에서 주제(전쟁, 금리, 번복, 사고…)를 찾아 그 주제에 맞는 반응을 고른다.
// - 속보(중요도 3)·큰 충격 기사는 댓글이 훨씬 많이 달린다.
// - 답글은 원 댓글의 편(오른다/내린다)에 맞춰 달리고, 화면에서는 원 댓글 아래에 묶인다.

import { COMPANIES, TICKER_INDEX } from './data/companies';
import { PERSONAS } from './data/community';
import { galNick, tossNick } from './community';
import { REPLY_ANY, REPLY_TO_BEAR, REPLY_TO_BULL, SENT_ANY, SENT_DOWN, SENT_RUMOR, SENT_UP, TAILS, baseText, withTail, callName, topicsOf, type Topic } from './data/reactions';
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
}

const STREAM_ARTICLE = strKey('article-comments');
const MIN = 60_000;

/** 기사에서 가장 큰 기대 충격 (%) */
export function strongestImpact(n: NewsItem): number {
  return Object.values(n.impact).reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
}

/** 기사의 방향: 1 호재, -1 악재, 0 애매 */
export function newsSign(n: NewsItem): 1 | -1 | 0 {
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
  fill(s: string): string;
  topics: Topic[];
}

/** 기사에 맞는 반응을 고르는 도구. 기사 댓글과 NUX Space 뉴스 글 댓글이 같이 쓴다 */
export function reactorFor(n: NewsItem): Reactor {
  const topics = topicsOf(n.headline, n.body);
  const mainTicker = n.tickers.find((t) => t in TICKER_INDEX) ?? Object.keys(n.impact).find((k) => k in TICKER_INDEX);
  const co = mainTicker ? COMPANIES[TICKER_INDEX[mainTicker]] : undefined;
  const fill = (s: string) => s.replaceAll('{t}', co?.ticker ?? '이거').replaceAll('{name}', co ? callName(co.name, co.ticker) : '여기');
  const rumor = n.certainty === '루머';
  const sign = newsSign(n);
  return {
    topics,
    fill,
    pick(rng, stance) {
      const r = rng.next();
      if (rumor && r < 0.3) return rng.pick(SENT_RUMOR);
      if (topics.length && r < 0.8) {
        // 제목에서 가장 먼저 잡힌 주제를 주로 쓴다
        const tp = topics.length > 1 && rng.chance(0.3) ? rng.pick(topics.slice(1)) : topics[0];
        // 기사 방향과 반대로 보는 댓글은 사실을 뒤집지 않는 중립 반응만 쓴다
        const side = stance !== 0 && stance === sign ? (stance > 0 ? tp.up : tp.down) : [];
        const pool = side.length && rng.chance(0.6) ? side : tp.any;
        return rng.pick(pool.length ? pool : tp.any);
      }
      // 반대편 의견은 사실 판단이 아닌 매매 반응 (숏·줍줍·고점 같은 말)
      if (r < 0.88 && stance !== 0) return rng.pick(stance > 0 ? SENT_UP : SENT_DOWN);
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
    const reply = tops.length > 0 && rng.chance(0.24);
    let stance: 1 | -1 | 0;
    let text: string | null;
    let replyTo: number | undefined;
    if (reply) {
      const k = Math.min(tops.length - 1, Math.floor(Math.pow(rng.next(), 2.2) * tops.length));
      const [parent, pi] = tops[k];
      replyTo = pi;
      text = unique(() => replyText(rng, parent.stance));
      stance = 0;
    } else {
      // 대부분 기사 방향을 따르고, 일부는 반대로 본다
      const r = rng.next();
      stance = sign === 0 ? (r < 0.35 ? 1 : r < 0.7 ? -1 : 0) : r < 0.68 ? sign : r < 0.85 ? (-sign as 1 | -1) : 0;
      text = unique(() => re.fill(re.pick(rng, stance)));
    }
    if (text !== null) {
      const parentTime = replyTo !== undefined ? out[replyTo].time : 0;
      out.push({
        id: `${n.id}-c${out.length}`,
        time: Math.max(Math.round(t), parentTime + 15_000),
        author,
        fixed,
        text,
        likes: rng.poisson(reply ? 1.5 : i < 5 ? (breaking ? 40 : 9) : breaking ? 5 : 2),
        replyTo,
        stance,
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
