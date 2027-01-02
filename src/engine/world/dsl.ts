// 세계 사건(매크로 아크) 대본 읽기. 사건 하나가 파일 하나이고, 기사는 아래 형식으로 쓴다.
//
//   = 발화                                단계 묶음. 단계에 들어간 뒤 정해진 때에 한 번씩 나온다
//   +5h 보 데일리 뷰글 | 제목 | 본문 | 효과   h = 시간, d = 일. 공(공식)·보(보도)·루(루머)
//   = 확산 / 5d 3-60                       그 단계 3~60일째에 평균 5일마다 하나씩. 같은 기사는 한 번만 나온다
//   보 데일리 뷰글 | 제목 | 본문 | 효과
//   = 결말 truce 휴전                      결말 갈래 (이름이 매크로 탭에 나온다)
//
// 효과: KUAT+1.5 (종목 %), cl·vib·uno (원자재 %), y2·y10 (국채 금리 bp), mkt-2 (시장 전체 %, 베타만큼),
//       !3 (중요도, 기본 2), #군사충돌 또는 #군사충돌=0.8 (테마 반응 %), temp (몇 주에 걸쳐 절반쯤 되돌림),
//       fix (기업 가치까지 바뀜), vibref-30 (비브라늄 균형가 %), ~kind (커뮤니티 대본, 기본은 사건 이름)
// 제목·본문의 {12~30}은 그 사이 숫자로 바뀐다.
import { DAY, HOUR } from '../calendar';
import type { Tag } from '../data/world';
import type { ArcStage } from '../types';

export interface WorldArticle {
  at: number;
  source: string;
  certainty: '공식' | '보도' | '루머';
  h: string;
  b: string;
  direct: Record<string, number>;
  cl?: number;
  vib?: number;
  uno?: number;
  y2?: number;
  y10?: number;
  mkt?: number;
  vibRef?: number;
  importance: 1 | 2 | 3;
  tags: { tag: Tag; I: number }[];
  temp: boolean;
  fix: boolean;
  talk?: string;
}

export interface Periodic {
  stage: ArcStage;
  every: number;
  from: number;
  to: number;
  items: WorldArticle[];
}

export interface Script {
  bundles: Partial<Record<ArcStage, WorldArticle[]>>;
  periodic: Periodic[];
  endings: Record<string, { name: string; articles: WorldArticle[] }>;
}

const CERT = { 공: '공식', 보: '보도', 루: '루머' } as const;
const STAGE: ArcStage[] = ['휴면', '전조', '발화', '확산', '정점', '결말'];

function effects(a: WorldArticle, src: string, row: string): void {
  for (const tok of src.trim().split(/\s+/).filter(Boolean)) {
    const num = tok.match(/^([A-Z]+|cl|vib|uno|y2|y10|mkt|vibref)([+-]\d+(?:\.\d+)?)$/);
    if (num) {
      const v = Number(num[2]) / 100;
      const k = num[1];
      if (k === 'vibref') a.vibRef = Math.log(1 + v);
      else if (/^[A-Z]/.test(k)) a.direct[k] = v;
      else a[k as 'cl' | 'vib' | 'uno' | 'y2' | 'y10' | 'mkt'] = v;
    } else if (/^![123]$/.test(tok)) a.importance = Number(tok[1]) as 1 | 2 | 3;
    else if (tok[0] === '#') {
      const [tag, I] = tok.slice(1).split('=');
      a.tags.push({ tag: tag as Tag, I: Number(I ?? 0.6) / 100 });
    } else if (tok === 'temp') a.temp = true;
    else if (tok === 'fix') a.fix = true;
    else if (tok[0] === '~') a.talk = tok.slice(1);
    else throw new Error(`효과 형식 오류: ${tok} (${row})`);
  }
}

export function parseScript(src: string): Script {
  const out: Script = { bundles: {}, periodic: [], endings: {} };
  let list: WorldArticle[] | undefined;
  let timed = true;
  for (const raw of src.split('\n')) {
    const row = raw.trim();
    if (!row) continue;
    if (row[0] === '=') {
      const head = row.slice(1).trim();
      const per = head.match(/^(\S+) \/ (\d+)d(?: (\d+)-(\d+))?$/);
      const end = head.match(/^결말 (\w+) (.+)$/);
      const stage = (per?.[1] ?? (end ? '결말' : head)) as ArcStage;
      if (!STAGE.includes(stage)) throw new Error(`단계 이름 오류: ${row}`);
      list = [];
      timed = !per;
      if (per) out.periodic.push({ stage, every: Number(per[2]) * DAY, from: Number(per[3] ?? 1) * DAY, to: Number(per[4] ?? 9999) * DAY, items: list });
      else if (end) out.endings[end[1]] = { name: end[2], articles: list };
      else out.bundles[stage] = list;
      continue;
    }
    const [head, h, b, fx = ''] = row.split('|').map((x) => x.trim());
    const m = head.match(timed ? /^\+(\d+(?:\.\d+)?)([hd]) ([공보루]) (.+)$/ : /^()()([공보루]) (.+)$/);
    if (!m || !list || !h || !b) throw new Error(`기사 형식 오류: ${row}`);
    const a: WorldArticle = { at: timed ? Number(m[1]) * (m[2] === 'd' ? DAY : HOUR) : 0, certainty: CERT[m[3] as '공'], source: m[4], h: m[3] === '루' ? `[루머] ${h}` : h, b, direct: {}, importance: 2, tags: [], temp: false, fix: false };
    effects(a, fx, row);
    list.push(a);
  }
  return out;
}
