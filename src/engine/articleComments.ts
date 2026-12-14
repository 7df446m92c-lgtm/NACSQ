// 기사 댓글. 저장하지 않고 (시드, 기사)로 정해지는 함수라서 다시 접속해도 같은 댓글이 같은 시각에 보인다.
// 기사가 나온 뒤 시간이 지날수록 댓글이 하나씩 붙는다.

import { COMPANIES, TICKER_INDEX } from './data/companies';
import { CITY_CODES, PERSONAS } from './data/community';
import { REPLIES, TALK_ANY, TALK_ARC, TALK_COMMODITY, TALK_DOWN, TALK_MACRO, TALK_MARKET, TALK_RUMOR, TALK_UP } from './data/articleTalk';
import { Rng, strKey } from './rng';
import type { NewsItem } from './types';

export interface ArticleComment {
  id: string;
  time: number;
  author: string;
  fixed: boolean;
  text: string;
  likes: number;
  /** 답글이면 원 댓글 번호 */
  replyTo?: number;
}

const STREAM_ARTICLE = strKey('article-comments');
const MIN = 60_000;

/** 기사 하나에 달릴 댓글 전부 (미래 시각 포함). 화면에서는 now 이전 것만 쓴다 */
export function allArticleComments(seed: number, n: NewsItem): ArticleComment[] {
  const rng = Rng.of(seed, STREAM_ARTICLE, strKey(n.id));
  const impacts = Object.values(n.impact);
  const strongest = impacts.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
  const base = n.category === 'market' ? 1.5 : n.importance === 3 ? 16 : n.importance === 2 ? 7 : 3;
  const count = Math.min(40, rng.poisson(base * (1 + Math.min(3, Math.abs(strongest) / 3))));
  const mainTicker = n.tickers[0] ?? Object.keys(n.impact).find((k) => k in TICKER_INDEX);
  const co = mainTicker && mainTicker in TICKER_INDEX ? COMPANIES[TICKER_INDEX[mainTicker]] : undefined;

  const pools: string[][] = [];
  if (n.certainty === '루머') pools.push(TALK_RUMOR, TALK_RUMOR);
  if (n.category === 'macro') pools.push(TALK_MACRO, TALK_MACRO);
  if (n.category === 'commodity') pools.push(TALK_COMMODITY, TALK_COMMODITY);
  if (n.category === 'market') pools.push(TALK_MARKET, TALK_MARKET);
  if (n.category === 'arc') pools.push(TALK_ARC, TALK_ARC);
  if (strongest > 0.3) pools.push(TALK_UP, TALK_UP, TALK_UP);
  else if (strongest < -0.3) pools.push(TALK_DOWN, TALK_DOWN, TALK_DOWN);
  pools.push(TALK_ANY);

  const fill = (s: string) =>
    s
      .replaceAll('{t}', co?.ticker ?? '이거')
      .replaceAll('{name}', co?.name ?? '여기')
      .replaceAll('{pct}', `${strongest >= 0 ? '+' : ''}${strongest.toFixed(1)}%`);

  const out: ArticleComment[] = [];
  const used = new Set<string>();
  let t = n.time + rng.int(10, 120) * 1000;
  // 처음엔 몰리고 갈수록 뜸해진다
  const meanGap = n.importance === 3 ? 2.5 * MIN : 6 * MIN;
  for (let i = 0; i < count; i++) {
    const fixed = rng.chance(0.35);
    const author = fixed ? rng.pick(rng.pick(PERSONAS).nicks) : `ㅇㅇ(${rng.pick(CITY_CODES)}.${rng.int(10, 99)})`;
    const reply = i > 0 && rng.chance(0.18);
    let text = reply ? rng.pick(REPLIES) : fill(rng.pick(rng.pick(pools)));
    // 같은 기사에 같은 말이 겹치지 않게 몇 번 다시 고른다
    for (let k = 0; k < 4 && used.has(text); k++) text = reply ? rng.pick(REPLIES) : fill(rng.pick(rng.pick(pools)));
    used.add(text);
    out.push({
      id: `${n.id}-c${i}`,
      time: Math.round(t),
      author,
      fixed,
      text,
      likes: rng.poisson(i < 3 ? 9 : 2),
      replyTo: reply ? rng.int(0, i - 1) : undefined,
    });
    t += -Math.log(rng.open()) * meanGap * (1 + i * 0.35);
  }
  return out;
}

export function articleComments(seed: number, n: NewsItem, now: number): ArticleComment[] {
  return allArticleComments(seed, n).filter((c) => c.time <= now);
}
