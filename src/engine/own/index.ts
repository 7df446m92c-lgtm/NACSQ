// 그 회사에서만 나올 수 있는 기사. OWN_FROM부터 회사 기사는 여기와 COMPANY_SPECIFIC(원작 기사)에서만 고르고,
// 여러 회사가 같이 쓰는 기사(newsTemplates.ts GENERIC_COMPANY)는 그럴 만한 일이 있을 때만 쓴다 (situation.ts).
//
//   #STRK                                            회사
//   @+ 1.5-4 recall [테마] | 제목 | 본문             첫 기사. 부호, 기대 충격 %, 사안(talk/ 대본 이름)
//   60 + 3-8 expand | 제목 | 본문                    이어지는 이야기 (stories/dsl.ts와 같은 형식)
//
// 쓰는 법: 회사 이름을 제목에 넣는다. 리콜·사고·파업도 그 회사 제품과 사람이 나와야 하고, 수량은 제품에 맞게 직접 적는다.
// 자리표: {n} 5~40, {k} 2~9, {p} 4~14 (이야기 내내 같은 값), {d0} 첫 기사 날짜, {d} 앞 기사 날짜.
import { etToUtc } from '../calendar';
import type { CompanyTemplate } from '../data/newsTemplates';
import type { Tag } from '../data/world';
import { parseStories, type Script } from '../stories/dsl';
import { OWN_BASE1 } from './base1';
import { OWN_BASE2 } from './base2';
import { OWN_BASE3 } from './base3';
import { OWN_LISTED } from './listed';

/** 이때부터 나오는 기사에 적용한다. 그 전에 나온 기사와 시세는 그대로다 (한국 시각 2027-01-02 12:00) */
export const OWN_FROM = etToUtc({ y: 2027, m: 1, d: 1 }, 22 * 60);

export interface OwnTemplate extends CompanyTemplate {
  kind: string;
}

export const COMPANY_OWN: Record<string, OwnTemplate[]> = {};
export const OWN_SCRIPTS: Script[] = [];

(() => {
  let list: OwnTemplate[] = [];
  const rows: string[] = [];
  for (const row of [OWN_BASE1, OWN_BASE2, OWN_BASE3, OWN_LISTED].join('\n').split('\n')) {
    if (row[0] === '#') list = COMPANY_OWN[row.slice(1).trim()] = [];
    else if (row[0] === '@') {
      const m = row.match(/^@([+-]) ([\d.]+)-([\d.]+) (\w+)(?: ([^|]+?))? \| (.+?) \| (.+)$/);
      if (!m) throw new Error(`기사 형식 오류: ${row}`);
      list.push({ h: m[6], b: m[7], sign: m[1] === '+' ? 1 : -1, mag: [+m[2], +m[3]], kind: m[4], ...(m[5] ? { tags: [m[5] as Tag] } : {}) });
      rows.push(`@${m[6]}`);
    } else rows.push(row);
  }
  OWN_SCRIPTS.push(...parseStories(rows.join('\n')));
})();

/** 회사가 스스로 공시할 일이 아닌 사안 */
export const NOT_FILED = new Set(['attack', 'protest', 'leak', 'scandal', 'mystery', 'escape', 'ai', 'strike', 'pressure', 'lawsuit', 'feud', 'brain', 'probe', 'churn', 'good', 'growth']);
/** 쉬는 날에도 일어나는 일. 계약·승인·출시는 거래일에 나온다 */
export const ANY_DAY = new Set(['accident', 'attack', 'protest', 'leak', 'outage', 'ai', 'escape', 'mystery', 'scandal', 'good', 'growth', 'csr']);
