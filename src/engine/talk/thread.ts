// 댓글 묶음 만들기. 커뮤니티 글과 기사가 같이 쓴다.
// 댓글은 세 곳에서만 나온다: (1) 그 글에 딸린 댓글, (2) 같은 사안을 두고 하는 말, (3) 그 회사·장 분위기에 맞춘 말.
// 다른 사안의 대본은 섞지 않으므로 본문과 상관없는 댓글이 달리지 않는다.
import { isDarkKind } from '../dark';
import { isPolite } from '../nick';
import { strKey, type Rng } from '../rng';
import { fillLine, type Kind, type Line, type Slots, type Stance } from './dsl';
import { KINDS } from './index';
import type { Topic } from './kinds';
import { LORE } from './lore';

export interface Remark {
  key: number;
  s: Stance;
  text: string;
  op?: boolean;
}

export interface Branch extends Remark {
  replies: Remark[];
}

/** 방향이 없거나 절차만 알리는 사안: 장 분위기·회사 한마디를 붙이면 어색하다 */
const PLAIN = new Set(['deny', 'confirm', 'option', 'earnpre', 'datapre', 'ratepre', 'review', 'transcript', 'hearing', 'fair', 'ops0', 'agm', 'datamid', 'routine']);

/** 장이 열려 있어야 할 수 있는 말 */
export const LIVE = /오늘 (?!휴장|장이 안|당직|은 무슨)|오늘은|방금|지금 (?:사|샀|산|팔|파는|매수|매도|들어가|주가|호가|오르|빠지)|장중|호가|개장|프장|프리마켓|데이마켓|체결|마감|내일/;

/** 줄임말. 존댓말 글에는 쓰지 않는다 */
const SLANG: [RegExp, string, number][] = [
  [/그냥 /g, '걍 ', 0.35],
  [/진짜 (?!고점|돈|수혜|소식|신호|바닥|반등|부족|의미|매출)/g, 'ㄹㅇ ', 0.15],
  [/추가 매수/g, '추매', 0.6],
  [/외국인/g, '외인', 0.7],
  [/프리마켓/g, '프장', 0.6],
  [/레버리지/g, '레버', 0.5],
  [/인정\./g, 'ㅇㅈ.', 0.3],
  [/ㅋㅋㅋ+/g, 'ㅋㅋ', 0.4],
];

/** 사람마다 다른 말끝. 내용은 바꾸지 않는다 */
export function voiceLine(text: string, s: Stance, rng: Rng): string {
  let out = text;
  if (!isPolite(text)) for (const [re, to, p] of SLANG) if (rng.chance(p)) out = out.replace(re, to);
  if (/[가-힣]$/.test(out)) {
    const r = rng.next();
    if (r < 0.035) out += s < 0 ? ' ㅠ' : ' ㅋㅋ';
    else if (r < 0.06 && isPolite(out)) out += ' ㅎㅎ';
    else if (r < 0.09 && s < 0) out += '…';
  }
  return out;
}

export function weightedPick<T>(list: readonly T[], w: (x: T) => number, rng: Rng): T | undefined {
  if (!list.length) return undefined;
  return rng.weighted(list, list.map(w));
}

export interface ThreadInput {
  rng: Rng;
  topic: Pick<Topic, 'kind' | 'sign' | 'ticker' | 'slots' | 'rumor' | 'sequel' | 'read'>;
  /** 이 글에 달리는 댓글이면 그 글, 기사 댓글이면 비운다 */
  post?: Line;
  /** 같이 쓸 수 있는 사안 (장 분위기 글: 비슷한 장세 대본) */
  also?: string[];
  /** 장 분위기 (-2 ~ 2). 기사 댓글처럼 장과 상관없으면 비운다 */
  mood?: number;
  /** 원 댓글과 답글을 합친 대략의 수 */
  count: number;
  /** 최근 다른 글에 쓴 말인가 */
  used: (key: number) => boolean;
  /** 장이 쉬는 날: 거래가 열려 있어야 할 수 있는 말은 뺀다 */
  quiet?: boolean;
}

export function buildThread(inp: ThreadInput): Branch[] {
  const { rng, topic, post, mood = 0, count } = inp;
  const kind: Kind | undefined = KINDS[topic.kind];
  if (!kind) return [];
  const texts = new Set<string>();
  const remark = (l: Line, slots: Slots = topic.slots): Remark | null => {
    const t = fillLine(l.text, slots, rng);
    if (t === null || texts.has(t) || (inp.quiet && LIVE.test(t))) return null;
    texts.add(t);
    return { key: l.key, s: l.s, text: voiceLine(t, l.s, rng), op: l.op };
  };
  const branch = (l: Line, keep: number): Branch | null => {
    const r = remark(l);
    if (!r) return null;
    const replies: Remark[] = [];
    // 글쓴이 답글은 글이 있을 때만 뜻이 통한다
    for (const x of l.replies) {
      if (x.op && !post) break;
      if (!rng.chance(keep)) break;
      const q = remark(x);
      if (!q) break;
      replies.push(q);
    }
    return { ...r, replies };
  };
  const size = (list: Branch[]) => list.reduce((a, b) => a + 1 + b.replies.length, 0);

  // (1) 그 글에 딸린 댓글
  const own: Branch[] = [];
  if (post) {
    for (const l of post.replies) {
      if (own.length && !rng.chance(0.88)) continue;
      const b = branch(l, 0.95);
      if (b) own.push(b);
    }
  }

  // (2) 같은 사안을 두고 하는 말. 기사에는 글 대본의 첫 줄도 댓글로 달린다
  const extra: Branch[] = [];
  const kinds = [kind, ...(inp.also ?? []).map((k) => KINDS[k])];
  // 회사 이름이나 사안 이름이 들어가는 말은 어느 기사에나 맞는다
  const plain = PLAIN.has(topic.kind) || isDarkKind(topic.kind);
  const common = !plain && topic.sign !== 0 ? KINDS[`${topic.ticker ? 'co' : 'ev'}${topic.sign > 0 ? 'good' : 'bad'}`] : undefined;
  const pool = [...kinds.flatMap((k) => k.says), ...(common?.says ?? []), ...(post ? [] : kinds.flatMap((k) => k.posts))].filter((l) => l !== post && !inp.used(l.key));
  let shared = 0;
  // 질문 글에는 그 질문에 맞춘 답만 단다. 같은 사안이라도 답이 아닌 말은 엉뚱하게 들린다
  const room = post?.q && own.length ? 0 : count;
  while (pool.length && size(own) + size(extra) < room) {
    const l = weightedPick(pool, (x) => Math.exp(0.5 * mood * x.s) * (x.q ? 0.5 : 1) * (common?.says.includes(x) ? 0.45 : 1), rng)!;
    pool.splice(pool.indexOf(l), 1);
    const b = branch(l, 0.8);
    if (!b) continue;
    extra.push(b);
    // 이름이 들어가는 말이 한 글에 여럿이면 같은 말처럼 들린다
    if (common?.says.includes(l) && ++shared >= (topic.ticker ? 2 : 1)) for (const x of common.says) if (pool.includes(x)) pool.splice(pool.indexOf(x), 1);
  }

  // (3) 회사·소문·장 분위기에 맞춘 말
  const side = (lines: Line[], p: number) => {
    if (!rng.chance(p)) return;
    const list = lines.filter((l) => !inp.used(l.key));
    const b = list.length ? branch(rng.pick(list), 0.9) : null;
    if (b) extra.push(b);
  };
  if (!post?.q) {
    if (topic.rumor) side(KINDS.rumor.says, 0.8);
    // 경쟁사는 어떻게 되나 따져 보는 사람
    if (topic.read) {
      side(KINDS[topic.read].says, 0.7);
      side(KINDS[topic.read].says, 0.35);
    }
    // 앞 기사를 기억하는 사람이 한마디 한다
    if (topic.sequel) side(KINDS[isDarkKind(topic.kind) ? 'sequel' : topic.sign > 0 ? 'sequelgood' : topic.sign < 0 ? 'sequelbad' : 'sequel'].says, 0.5);
    if (!plain && topic.sign !== 0) {
      if (Math.abs(mood) > 0.4 && topic.slots.subj) side(KINDS[`${topic.sign > 0 ? 'good' : 'bad'}in${mood > 0 ? 'bull' : 'bear'}`].says, 0.55);
      const lore = topic.ticker ? LORE[topic.ticker]?.[topic.sign > 0 ? 0 : 1] : undefined;
      if (lore) side(lore.map((text) => ({ key: strKey(`lore|${text}`), s: topic.sign, q: false, text, replies: [] })), 0.35);
    }
  }

  // 글에 딸린 댓글이 먼저, 나머지는 사이사이에 낀다
  const out = [...own];
  for (const b of extra) out.splice(post ? rng.int(Math.min(1, out.length), out.length) : rng.int(0, out.length), 0, b);
  return out;
}
