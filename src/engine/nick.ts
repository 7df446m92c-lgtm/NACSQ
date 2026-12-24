// 커뮤니티 닉네임. 글·댓글·기사 댓글이 같이 쓴다.
import { CITY_CODES, GAL_ANON, NICK_ADJ, NICK_NOUN, PERSONAS } from './data/community';
import type { Rng } from './rng';

export function tossNick(rng: Rng): string {
  return `${rng.pick(NICK_ADJ)} ${rng.pick(NICK_NOUN)}${rng.chance(0.4) ? rng.int(1, 999) : ''}`;
}

/** 주식 갤러리식 익명 닉네임: ㅇㅇ(NC.77) */
export function galNick(rng: Rng): string {
  return `${rng.pick(GAL_ANON)}(${rng.pick(CITY_CODES)}.${rng.int(1, 254)})`;
}

export interface Writer {
  author: string;
  fixed: boolean;
  voice: 'toss' | 'gall';
}

/** 존댓말로 끝나는 글인가 */
export const isPolite = (text: string) => /(요|니다|죠|니까|까요)[\s.!?~…ㅎㅋㅠ)]*$/.test(text);

/** 말투에 어울리는 글쓴이. 그 종목을 다루는 고정 닉네임이 가끔 나온다 */
export function writerFor(text: string, ticker: string | undefined, rng: Rng): Writer {
  const polite = isPolite(text);
  if (rng.chance(polite ? 0.08 : 0.2)) {
    const fans = ticker ? PERSONAS.filter((p) => p.tickers.includes(ticker)) : [];
    return { author: rng.pick((fans.length && rng.chance(0.6) ? rng.pick(fans) : rng.pick(PERSONAS)).nicks), fixed: true, voice: polite ? 'toss' : 'gall' };
  }
  const gall = !polite && rng.chance(0.6);
  return { author: gall ? galNick(rng) : tossNick(rng), fixed: false, voice: gall ? 'gall' : 'toss' };
}
