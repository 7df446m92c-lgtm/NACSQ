// 세계 사건(매크로 아크) 대본 읽기. 사건 하나가 파일 하나이고, 기사는 아래 형식으로 쓴다.
//
//   = 발화                                단계 묶음. 단계에 들어간 뒤 정해진 때에 한 번씩 나온다
//   +5h 보 데일리 뷰글 | 제목 | 본문 | 효과   h = 시간, d = 일. 공(공식)·보(보도)·루(루머)
//   = 확산 / 5d 3-60                       그 단계 3~60일째에 평균 5일마다 하나씩. 같은 기사는 한 번만 나온다
//   보 데일리 뷰글 | 제목 | 본문 | 효과
//   = 흐름 확산 0-120 | mkt+12 CYDY+40     그 단계 0~120일에 걸쳐 조금씩 오르내리는 몫 (합계 %). 기업 가치도 같이 움직여 되돌리지 않는다
//   = 흐름 결말:burst 0-180 | mkt-20       그 결말이 난 뒤의 여파. 사건이 휴면에 들어가도 이어진다
//   = 뒷이야기                            사건이 끝난 뒤 +며칠에 나오는 기사. 다음 사건의 씨앗을 둔다 (saga.ts)
//   = 결말 truce 휴전                      결말 갈래 (이름이 매크로 탭에 나온다)
//
// 효과: KUAT+1.5 (종목 %), cl·vib·uno (원자재 %), y2·y10 (국채 금리 bp), mkt-2 (시장 전체 %, 베타만큼),
//       !3 (중요도, 기본 2), #군사충돌 또는 #군사충돌=0.8 (테마 반응 %), temp (몇 주에 걸쳐 절반쯤 되돌림),
//       fix (기업 가치까지 바뀜), vibref-30 (비브라늄 균형가 %), ~kind (커뮤니티 대본, 기본은 사건 이름),
//       ?mako=iron,public (그 사건이 이 결말로 끝났을 때만 나온다)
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
  /** 앞 사건이 이 결말로 끝났을 때만 나온다 */
  when?: { key: string; ends: string[] };
}

export interface Periodic {
  stage: ArcStage;
  every: number;
  from: number;
  to: number;
  items: WorldArticle[];
}

/** 여러 달에 걸친 오르내림. 상승장처럼 하루 기사 하나로 끝나지 않는 사건에 쓴다 */
export interface Drift {
  stage: ArcStage;
  /** 결말 갈래 키 (stage가 결말일 때) */
  branch?: string;
  from: number;
  to: number;
  /** 시장 전체 합계 (로그, 베타만큼) */
  mkt: number;
  /** 종목별 합계 (로그). 시장 전체 몫에 더한다 */
  direct: Record<string, number>;
}

export interface Script {
  drifts: Drift[];
  bundles: Partial<Record<ArcStage, WorldArticle[]>>;
  periodic: Periodic[];
  /** 사건이 끝난 뒤의 이야기 (at = 결말에서 지난 시간) */
  echo: WorldArticle[];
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
    else if (tok[0] === '?') {
      const [key, ends] = tok.slice(1).split('=');
      if (!key || !ends) throw new Error(`조건 형식 오류: ${tok} (${row})`);
      a.when = { key, ends: ends.split(',') };
    } else if (tok[0] === '~') a.talk = tok.slice(1);
    else throw new Error(`효과 형식 오류: ${tok} (${row})`);
  }
}

export function parseScript(src: string): Script {
  const out: Script = { drifts: [], bundles: {}, periodic: [], echo: [], endings: {} };
  let list: WorldArticle[] | undefined;
  let timed = true;
  for (const raw of src.split('\n')) {
    const row = raw.trim();
    if (!row) continue;
    if (row[0] === '=') {
      const head = row.slice(1).trim();
      const flow = head.match(/^흐름 ([^\s:]+)(?::(\w+))? (\d+)-(\d+) \| (.+)$/);
      if (flow) {
        const [, st, branch, from, to, fx] = flow;
        if (!STAGE.includes(st as ArcStage) || (st === '결말') !== !!branch || Number(to) <= Number(from)) throw new Error(`흐름 형식 오류: ${row}`);
        const d: Drift = { stage: st as ArcStage, branch, from: Number(from) * DAY, to: Number(to) * DAY, mkt: 0, direct: {} };
        for (const tok of fx.trim().split(/\s+/)) {
          const m = tok.match(/^([A-Z]+|mkt)([+-]\d+(?:\.\d+)?)$/);
          if (!m) throw new Error(`흐름 효과 오류: ${tok} (${row})`);
          const v = Math.log(1 + Number(m[2]) / 100);
          if (m[1] === 'mkt') d.mkt = v;
          else d.direct[m[1]] = v;
        }
        out.drifts.push(d);
        continue;
      }
      const per = head.match(/^(\S+) \/ (\d+)d(?: (\d+)-(\d+))?$/);
      const end = head.match(/^결말 (\w+) (.+)$/);
      if (head === '뒷이야기') {
        list = out.echo;
        timed = true;
        continue;
      }
      const stage = (per?.[1] ?? (end ? '결말' : head)) as ArcStage;
      if (!STAGE.includes(stage)) throw new Error(`단계 이름 오류: ${row}`);
      list = [];
      timed = !per;
      if (per) out.periodic.push({ stage, every: Number(per[2]) * DAY, from: Number(per[3] ?? 1) * DAY, to: Number(per[4] ?? 9999) * DAY, items: list });
      else if (end) out.endings[end[1]] = { name: end[2], articles: list };
      else list = out.bundles[stage] ??= list;
      continue;
    }
    const [head, h, b, fx = ''] = row.split('|').map((x) => x.trim());
    const m = head.match(timed ? /^\+(\d+(?:\.\d+)?)([hd]) ([공보루]) (.+)$/ : /^()()([공보루]) (.+)$/);
    if (!m || !list || !h || !b) throw new Error(`기사 형식 오류: ${row}`);
    const a: WorldArticle = { at: timed ? Number(m[1]) * (m[2] === 'd' ? DAY : HOUR) : 0, certainty: CERT[m[3] as '공'], source: m[4], h: m[3] === '루' ? `[루머] ${h}` : h, b, direct: {}, importance: 2, tags: [], temp: false, fix: false };
    effects(a, fx, row);
    list.push(a);
  }
  // 연대기(saga.ts)에서 덧붙인 기사까지 시각 순서로
  for (const l of [...Object.values(out.bundles), out.echo, ...Object.values(out.endings).map((e) => e.articles)]) l.sort((a, b) => a.at - b.at);
  return out;
}
