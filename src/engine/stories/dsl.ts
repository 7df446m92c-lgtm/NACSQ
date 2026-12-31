// 뉴스 줄거리 대본. 첫 기사 하나가 어떻게 이어지고 어떻게 끝나는지를 가지치는 나무로 적는다.
//
//   @첫 기사 제목의 일부 [!]                      첫 기사 (제목에 이 말이 들어가면 이 줄거리)
//   60 + 1-3 [사안] | 제목 | 본문                  다음 기사. 60 = 나올 비중, 1-3 = 며칠 뒤
//    50 - 2-5 ...                                 한 칸 들여 쓰면 그 기사의 다음 이야기
//   본문 뒤의 ' # 까닭; 안건:o; 안건:x' 는 이 기사가 임시 주주총회 결과라는 뜻이다 (egm.ts). 형제 갈래도 모두 총회 결과여야 한다.
//
// 부호는 그 기사의 방향(+ 좋음, - 나쁨, = 예상된 일). '!'는 '검토'·'…설'처럼 다음 기사에서 사실 여부가 드러나는 줄거리라
// 소문 부인·확인 공시를 따로 내지 않는다. 사안은 커뮤니티 대본 이름(talk/)이고, 비우면 제목으로 정한다.
import type { EgmWhy } from '../types';
import type { Stance } from '../talk/dsl';

export interface Beat {
  w: number;
  s: Stance;
  /** 앞 기사에서 며칠 뒤인가 */
  days: [number, number];
  kind?: string;
  h: string;
  b: string;
  /** 임시 주주총회 결과 기사면 소집 까닭과 안건별 가결 여부 */
  egm?: { why: EgmWhy; votes: [string, boolean][] };
  next: Beat[];
}

export interface Script {
  key: string;
  /** 다음 기사에서 사실 여부가 드러난다 */
  open: boolean;
  next: Beat[];
}

const SIGN: Record<string, Stance> = { '+': 1, '-': -1, '=': 0 };

export function parseStories(src: string): Script[] {
  const out: Script[] = [];
  /** 들여쓰기 깊이마다 지금 붙일 자리 */
  let at: Beat[][] = [];
  for (const row of src.split('\n')) {
    if (!row.trim()) continue;
    if (row[0] === '@') {
      const open = row.endsWith(' !');
      const s: Script = { key: row.slice(1, open ? -2 : undefined).trim(), open, next: [] };
      out.push(s);
      at = [s.next];
      continue;
    }
    const m = row.match(/^( *)(\d+) ([+=-]) ([\d.]+)-([\d.]+)(?: (\w+))? \| (.+?) \| (.+)$/);
    const depth = m?.[1].length ?? 0;
    if (!m || !at[depth]) throw new Error(`줄거리 형식 오류: ${row}`);
    const beat: Beat = { w: +m[2], s: SIGN[m[3]], days: [+m[4], +m[5]], kind: m[6], h: m[7], b: m[8], next: [] };
    const tag = beat.b.match(/^(.+?) # (\w+); (.+)$/);
    if (tag) {
      beat.b = tag[1];
      beat.egm = { why: tag[2] as EgmWhy, votes: tag[3].split('; ').map((x) => [x.slice(0, -2), x.endsWith(':o')]) };
    }
    at[depth].push(beat);
    at = [...at.slice(0, depth + 1), beat.next];
  }
  return out;
}

/**
 * 갈래마다 충격 배수. 좋은 갈래와 나쁜 갈래의 기대값을 0으로 맞춰 후속기사가 주가를 한쪽으로 밀지 않게 한다.
 * 잘 안 나오는 결과일수록 크게 움직이고, 한 방향 결과만 남았으면 이미 예상된 일이라 0이다.
 */
export function branchMoves(list: readonly Beat[]): number[] {
  const sum = (s: Stance) => list.reduce((a, b) => a + (b.s === s ? b.w : 0), 0);
  const up = sum(1);
  const down = sum(-1);
  if (!up || !down) return list.map(() => 0);
  const k = Math.sqrt(down / up);
  return list.map((b) => (b.s > 0 ? k : b.s < 0 ? -1 / k : 0));
}
