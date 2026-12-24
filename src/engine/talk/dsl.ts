// 대본 읽기. 커뮤니티 글과 댓글은 "사안(kind)" 단위로 묶인 대본에서 나온다.
//
//   @key ~ 사안을 부르는 말     사안 시작. {subj} 자리에 들어간다
//   @key                      앞에 나온 사안에 이어 쓰기
//   >+ / >- / >= / >?  글       긍정 / 부정 / 중립 / 질문 글
//   .  댓글                     바로 위 글(또는 댓글)을 읽고 쓴 말
//   .. 답글                     바로 위 댓글에 다는 답글
//   .* 글쓴이 답글              글쓴이가 바로 위 댓글에 다는 답글
//   + / - / = / ?  말           사안 자체를 두고 하는 말. 이 사안의 어느 글·기사에나 달 수 있다
//
// 글에 달린 댓글은 그 글에만 쓰이므로 본문과 어긋날 수 없다. [a|b]는 그중 하나를 고른다.
// {co} 같은 자리표 뒤의 조사(은/는·이/가·을/를·와/과·으로/로·이면/면 …)는 받침에 맞춰 바뀐다.
import { strKey, type Rng } from '../rng';

export type Stance = 1 | -1 | 0;

export interface Line {
  /** 고유 번호 (최근에 쓴 말을 피할 때) */
  key: number;
  s: Stance;
  q: boolean;
  text: string;
  /** 글쓴이가 단 답글 */
  op?: boolean;
  replies: Line[];
}

export interface Kind {
  key: string;
  subj: string;
  /** 글. replies = 그 글의 댓글 */
  posts: Line[];
  /** 사안을 두고 하는 말. replies = 답글 */
  says: Line[];
}

const SIGN: Record<string, Stance> = { '+': 1, '-': -1, '=': 0, '?': 0 };

export function parseTalk(src: string): Record<string, Kind> {
  const out: Record<string, Kind> = {};
  let kind: Kind | undefined;
  /** 지금 글(또는 말), 그 아래 댓글 */
  let top: Line | undefined;
  let sub: Line | undefined;
  for (const raw of src.split('\n')) {
    const row = raw.trim();
    if (!row) continue;
    if (row[0] === '@') {
      const [key, subj] = row.slice(1).split('~').map((x) => x.trim());
      // '~'가 없으면 앞에서 만든 사안에 이어 쓴다
      if (subj === undefined ? !out[key] : !!out[key]) throw new Error(`대본 이름 오류: ${key}`);
      kind = out[key] ??= { key, subj: subj!, posts: [], says: [] };
      top = sub = undefined;
      continue;
    }
    if (!kind) throw new Error(`사안 밖의 줄: ${row}`);
    const m = row.match(/^(>[+\-=?]|\.\.|\.\*|[+\-=?.])\s*(.+)$/);
    if (!m) throw new Error(`대본 형식 오류: ${row}`);
    const [, mark, text] = m;
    const line = (s: Stance, q = false): Line => ({ key: strKey(`${kind!.key}|${mark}|${text}`), s, q, text, replies: [] });
    if (mark[0] === '>') {
      top = line(SIGN[mark[1]], mark[1] === '?');
      sub = undefined;
      kind.posts.push(top);
    } else if (mark in SIGN) {
      top = line(SIGN[mark], mark === '?');
      sub = undefined;
      kind.says.push(top);
    } else {
      if (!top) throw new Error(`붙을 글이 없는 댓글: ${row}`);
      const c = line(0);
      if (mark === '.') top.replies.push((sub = c));
      else {
        c.op = mark === '.*';
        // 말 아래의 '..'는 그 말에, 글 아래의 '..'는 바로 위 댓글에 붙는다
        (sub ?? top).replies.push(c);
      }
    }
  }
  return out;
}

/** 자리표 값. 없는 값이 들어가는 문장은 쓰지 않는다 */
export type Slots = Record<string, string | undefined>;

/** 받침: 0 없음, 1 있음, 2 ㄹ */
function final(word: string): 0 | 1 | 2 {
  const ch = word[word.length - 1] ?? '';
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const f = (code - 0xac00) % 28;
    return f === 0 ? 0 : f === 8 ? 2 : 1;
  }
  if (/[LR178]/i.test(ch)) return 2;
  if (/[MN036]/i.test(ch)) return 1;
  return 0;
}

/** [받침 있을 때, 없을 때]. 긴 것부터 맞춰 본다 */
const JOSA: [string, string][] = [
  ['이라고', '라고'],
  ['이라는', '라는'],
  ['이라도', '라도'],
  ['이라서', '라서'],
  ['이라', '라'],
  ['이면', '면'],
  ['이랑', '랑'],
  ['이네', '네'],
  ['이요', '요'],
  ['이에요', '예요'],
  ['이었', '였'],
  ['이나', '나'],
  ['이든', '든'],
  ['이야', '야'],
  ['으로', '로'],
  ['은', '는'],
  ['이', '가'],
  ['을', '를'],
  ['과', '와'],
];

/** 낱말 뒤에 붙은 조사를 받침에 맞게 고친다. 조사가 아니면 그대로 둔다 */
export function withJosa(word: string, tail: string): string {
  for (const [a, b] of JOSA) {
    for (const j of [a, b]) {
      if (!tail.startsWith(j)) continue;
      const next = tail[j.length];
      // 한 글자 조사는 뒤에 한글이 이어지면 조사가 아니다 (예: 이유, 가끔). '는데'·'로는' 같은 말은 그대로 둔다
      if (j.length === 1 && next && /[가-힣]/.test(next) && !((j === '로' || j === '가' || j === '이' || j === '랑') && /[는도만]/.test(next))) continue;
      const f = final(word);
      const has = a === '으로' ? f === 1 : f !== 0;
      return word + (has ? a : b) + tail.slice(j.length);
    }
  }
  return word + tail;
}

/** 대본 한 줄을 채운다. 값이 없는 자리표가 있으면 null */
export function fillLine(text: string, slots: Slots, rng: Rng): string | null {
  const picked = text.replace(/\[([^\][]*\|[^\][]*)\]/g, (_, body: string) => {
    // 고를 수 있는 것만 남기고 고른다
    const opts = body.split('|').filter((o) => ![...o.matchAll(/\{(\w+)\}/g)].some((m) => !slots[m[1]]));
    return opts.length ? rng.pick(opts) : '{none}';
  });
  let out = '';
  let rest = picked;
  for (;;) {
    const m = rest.match(/\{(\w+)\}/);
    if (!m) return out + rest;
    const v = slots[m[1]];
    if (!v) return null;
    out += rest.slice(0, m.index);
    const tail = rest.slice(m.index! + m[0].length);
    const joined = withJosa(v, tail);
    // 조사가 바뀐 만큼만 확정하고 나머지는 계속 본다
    out += v;
    rest = joined.slice(v.length);
  }
}
