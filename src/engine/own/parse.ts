// 회사별 기사 형식(own/index.ts 머리 주석)을 읽는다. 어두운 기사(dark/)도 같은 형식을 쓴다.
import type { CompanyTemplate } from '../data/newsTemplates';
import type { Tag } from '../data/world';
import { parseStories, type Script } from '../stories/dsl';

export interface OwnTemplate extends CompanyTemplate {
  kind: string;
}

export function parseOwn(sources: string[]): { list: Record<string, OwnTemplate[]>; scripts: Script[] } {
  const out: Record<string, OwnTemplate[]> = {};
  let list: OwnTemplate[] = [];
  const rows: string[] = [];
  for (const row of sources.join('\n').split('\n')) {
    if (row[0] === '#') list = out[row.slice(1).trim()] = [];
    else if (row[0] === '@') {
      const m = row.match(/^@([+-]) ([\d.]+)-([\d.]+) (\w+)(?: ([^|]+?))? \| (.+?) \| (.+)$/);
      if (!m) throw new Error(`기사 형식 오류: ${row}`);
      list.push({ h: m[6], b: m[7], sign: m[1] === '+' ? 1 : -1, mag: [+m[2], +m[3]], kind: m[4], ...(m[5] ? { tags: [m[5] as Tag] } : {}) });
      rows.push(`@${m[6]}`);
    } else rows.push(row);
  }
  return { list: out, scripts: parseStories(rows.join('\n')) };
}
