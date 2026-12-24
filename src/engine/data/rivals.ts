// 경쟁 구도: 한 회사에 일이 생기면 고객과 투자금이 어디로 옮겨 가는가.
// w = 얼마나 정면으로 부딪치는가 (1 = 같은 고객을 두고 싸운다), field = 부딪치는 시장. "{field} 고객", "{field} 시장"처럼 쓴다.
// 공급망·대체 기술처럼 천천히 번지는 관계는 data/world.ts RELATIONS에 있다.
import { LISTINGS } from '../listings';
import { ALL_COMPANIES } from './companies';
import { traitsOf } from './companyTraits';
import { NICKS } from './nicknames';

export interface Rival {
  ticker: string;
  w: number;
  field: string;
}

const PAIRS: [string, string, number, string][] = [
  ['STRK', 'SHRA', 1, '도시 전력'],
  ['STRK', 'MLTC', 0.35, '첨단 무기'],
  ['WYLT', 'TYRL', 0.7, '인조 노동력'],
  ['WYLT', 'LUCH', 0.6, '식민지 개척'],
  ['KUAT', 'ANHM', 0.7, '함대 조달'],
  ['ARSK', 'MLTC', 1, '군수·보안'],
  ['ARSK', 'KANG', 0.5, '무기'],
  ['ARSK', 'HELX', 0.5, '시설 보안'],
  ['ARSK', 'TRAT', 0.3, '무장 구급'],
  ['KANG', 'MLTC', 0.6, '무기'],
  ['BRAY', 'CYDY', 0.6, 'AI 연산'],
  ['BRAY', 'RDA', 0.4, '초전도 소재'],
  ['ANHM', 'BALM', 0.5, '기동 병기'],
  ['ANHM', 'VSKA', 0.5, '방어 기체'],
  ['ANHM', 'ARQB', 0.4, '기동 병기'],
  ['VSKA', 'MLTC', 0.4, '방위군 조달'],
  ['ARQB', 'BALM', 1, 'AC'],
  ['UMBR', 'OSCP', 0.9, '의약'],
  ['UMBR', 'BIOT', 0.6, '생명공학'],
  ['UMBR', 'INGT', 0.35, '유전자 기술'],
  ['BIOT', 'INGT', 0.4, '유전자 기술'],
  ['OSCP', 'WAYN', 0.35, '응용과학'],
  ['CYDY', 'DPHI', 0.6, '연산 장비'],
  ['CYDY', 'OMNC', 0.5, '자동화'],
  ['TYRL', 'OMNC', 0.35, '산업 노동력'],
  ['DPHI', 'ANHM', 0.4, '작업 기체'],
  ['WAYN', 'VISK', 0.7, '도시 재건'],
  ['ORCA', 'BRGS', 0.6, '화물 운송'],
  ['BLKM', 'APTS', 1, '첨단 물리 연구'],
];

const TABLE: Record<string, Rival[]> = {};
function pair(a: string, b: string, w: number, field: string) {
  (TABLE[a] ??= []).push({ ticker: b, w, field });
  (TABLE[b] ??= []).push({ ticker: a, w, field });
}
for (const p of PAIRS) pair(...p);
// 신규 상장사는 관계표의 경쟁 관계를 그대로 쓴다
for (const l of LISTINGS) for (const r of l.relations) if (r.type === 'competition') pair(r.from, r.to, r.w, traitsOf(l.company.ticker).item);
for (const list of Object.values(TABLE)) list.sort((a, b) => b.w - a.w);

/** 경쟁사 (정면으로 부딪치는 순서) */
export function rivalsOf(ticker: string): Rival[] {
  return TABLE[ticker] ?? [];
}

const squash = (s: string) => s.replace(/ /g, '');

/** 기사에 이름이 나온 대표 경쟁사 (data/companyTraits.ts rival). 상장사가 아니면 없다 */
export function namedRival(ticker: string, text: string): Rival | undefined {
  const name = traitsOf(ticker).rival;
  if (!text.includes(name)) return undefined;
  const c = ALL_COMPANIES.find((x) => x.ticker !== ticker && (squash(name).startsWith(squash(NICKS[x.ticker])) || x.name === name));
  if (!c) return undefined;
  return { field: rivalsOf(ticker).find((r) => r.ticker === c.ticker)?.field ?? traitsOf(ticker).item, ticker: c.ticker, w: 1 };
}
