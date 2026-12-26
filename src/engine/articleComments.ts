// 기사 댓글. 저장하지 않고 (시드, 기사)로 정해지는 함수라서 다시 접속해도 같은 댓글이 같은 시각에 보인다.
// 기사가 어떤 사안인지 가려(talk/kinds.ts) 그 사안의 대본에서만 댓글을 고른다. 사안을 모르는 기사에는 댓글이 없다.

import { writerFor } from './nick';
import { Rng, strKey } from './rng';
import { strongestImpact, topicOf } from './talk/kinds';
import { buildThread } from './talk/thread';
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
  /** 이 댓글의 편: 1 좋게 본다, -1 나쁘게 본다, 0 중립 */
  stance: 1 | -1 | 0;
}

const STREAM_ARTICLE = strKey('article-comments');
const MIN = 60_000;

/** 기사에 달릴 댓글 수의 평균 */
export function expectedComments(n: NewsItem): number {
  if (n.category === 'system') return 0;
  // 읽을거리는 천천히 읽고 한마디씩 남기는 사람이 많다
  if (n.rest?.startsWith('f-')) return 9;
  if (n.category === 'market' && n.importance < 3) return 5;
  const base = n.importance === 3 ? 20 : n.importance === 2 ? 9 : 4;
  return base * (1 + Math.min(0.6, Math.abs(strongestImpact(n)) / 12));
}

/** 기사 하나에 달릴 댓글 전부 (미래 시각 포함). 화면에서는 now 이전 것만 쓴다 */
export function allArticleComments(seed: number, n: NewsItem): ArticleComment[] {
  const topic = topicOf(n);
  if (!topic) return [];
  const rng = Rng.of(seed, STREAM_ARTICLE, strKey(n.id));
  const count = Math.min(35, rng.poisson(expectedComments(n)));
  if (!count) return [];
  const hot = n.importance === 3;
  const thread = buildThread({ rng, topic, count, used: () => false });
  const out: ArticleComment[] = [];
  // 처음엔 몰리고 갈수록 뜸해진다
  const gap = hot ? 1.2 * MIN : n.importance === 2 ? 4 * MIN : 8 * MIN;
  let t = n.time + rng.int(20, hot ? 60 : 180) * 1000;
  const add = (r: { text: string; s: 1 | -1 | 0 }, time: number, replyTo?: number) => {
    const w = writerFor(r.text, topic.ticker, rng);
    const no = out.length;
    out.push({ id: `${n.id}-c${no}`, time, author: w.author, fixed: w.fixed, text: r.text, likes: rng.poisson(replyTo !== undefined ? 1.5 : no < 5 ? (hot ? 24 : 7) : hot ? 5 : 2), replyTo, stance: r.s });
    return no;
  };
  for (const b of thread) {
    const no = add(b, Math.round(t));
    let rt = t;
    for (const r of b.replies) {
      rt += 20_000 - Math.log(rng.open()) * gap;
      add(r, Math.round(rt), no);
    }
    t += 5_000 - Math.log(rng.open()) * gap * (1 + out.length * (hot ? 0.12 : 0.3));
  }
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
