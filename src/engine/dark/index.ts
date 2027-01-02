// 어두운 세계의 기사. DARK_FROM부터 회사·업종·경제·읽을거리 기사에 섞이고, 도시와 사람을 다루는 '사회' 기사가 새로 나온다.
//
// 말투: 기자는 놀라지 않는다. 담담한 보도문과 관청 말투로 쓰고, 끔찍한 것은 형용사가 아니라 사실 하나로 드러낸다.
//  - 회사에 좋은 일이 사람에게는 나쁜 일일 때가 많다. 부호(+/-)는 늘 회사 쪽에서 본 방향이다.
//  - 나쁜 일의 결말은 반쯤 덮이거나 잊히고 (hush), 반쯤은 벌금·교체·패소로 회사가 대가를 치른다 (reckon).
//  - 상처를 자세히 묘사하거나 죽음을 놀리지 않는다. 주가·증시 얘기는 다른 기사처럼 쓰지 않는다.
//  - 전쟁·정변·대형 참사 같은 매크로 사건은 arcs.ts·sideArcs.ts가 맡는다.
//  - 매크로 사건으로 사라지는 도시나 시설이 나오면 places.ts에 그곳이 있는지 본다.
import { etToUtc } from '../calendar';
import type { SectorCode } from '../data/companies';
import type { SectorTemplate } from '../data/newsTemplates';
import type { Tag } from '../data/world';
import { parseOwn } from '../own/parse';
import { parseStories } from '../stories/dsl';
import { DARK_BASE1 } from './base1';
import { DARK_BASE2 } from './base2';
import { DARK_BASE3 } from './base3';
import { DARK_LISTED } from './listed';
import { DARK_SECTOR } from './sector';
import { SOCIETY } from './society';

/** 이때부터 나오는 기사에 적용한다. 그 전에 나온 기사와 시세는 그대로다 (한국 시각 2027-01-04 00:00) */
export const DARK_FROM = etToUtc({ y: 2027, m: 1, d: 3 }, 10 * 60);
/** 새 소식의 3분의 1을 어두운 기사로 (사용자 선택). 회사 쪽은 30일 안에 쓴 기사와 공용 기사 때문에 못 고르는 만큼 확률을 높여 둔다 */
export const DARK_RATE = { company: 0.48, sector: 1 / 3 };

const company = parseOwn([DARK_BASE1, DARK_BASE2, DARK_BASE3, DARK_LISTED]);
export const COMPANY_DARK = company.list;
export const DARK_SCRIPTS = company.scripts;

/** '@머리 | 제목 | 본문' 줄을 떼어 내고 나머지를 줄거리로 읽는다 */
function split(src: string, head: (meta: string, h: string, b: string) => void) {
  const rows = src.split('\n').map((row) => {
    if (row[0] !== '@') return row;
    const [meta, h, b] = row.slice(1).split(' | ');
    if (!b) throw new Error(`기사 형식 오류: ${row}`);
    head(meta, h, b);
    return `@${h}`;
  });
  return parseStories(rows.join('\n'));
}

export const SECTOR_DARK: SectorTemplate[] = [];
export const DARK_SECTOR_SCRIPTS = split(DARK_SECTOR, (meta, h, b) => {
  const m = meta.match(/^(\w+) ([+-]) ([\d.]+)-([\d.]+)(?: (\S+))?$/);
  if (!m) throw new Error(`업종 기사 형식 오류: ${meta}`);
  SECTOR_DARK.push({ sector: m[1] as SectorCode, h, b, sign: m[2] === '+' ? 1 : -1, mag: [+m[3], +m[4]], ...(m[5] ? { tags: [m[5] as Tag] } : {}) });
});

export interface SocietyTemplate {
  kind: string;
  source: string;
  h: string;
  b: string;
}
export const SOCIETY_NEWS: SocietyTemplate[] = [];
export const SOCIETY_SCRIPTS = split(SOCIETY, (meta, h, b) => {
  const at = meta.indexOf(' ');
  SOCIETY_NEWS.push({ kind: meta.slice(0, at), source: meta.slice(at + 1), h, b });
});

/** 회사·장 얘기를 덧붙이면 어색한 사안 (talk/thread.ts) */
export const isDarkKind = (k: string) => k === 'grim' || k === 'hush' || k === 'reckon' || k.startsWith('soc');
