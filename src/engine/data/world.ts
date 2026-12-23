// 세계관 수치: 지수·원자재 키프레임, 과거 사건, 기업 관계, 사건 태그.
// 출처: 세계관 기획서 V5 4·7장, 엔진 설계 기획서 V5 3·5·7장, 최종 기획서 12장(명칭).
import { LISTINGS } from '../listings';

export const INDEX_NAME = 'NACSQ Composite';
export const INDEX_NAME_KO = '낙스큐 종합지수';
export const EXCHANGE = 'NACSQ';
export const EXCHANGE_FULL = 'National Association of Cities Stock Quotations';
export const EXCHANGE_KO = '도시 연합 증권 협회 자동 호가 시장';

/** 지수 키프레임 (뉴욕 날짜, 지수). 연말 종가 + S급 저점 + A급 흔들림. */
export const INDEX_KEYFRAMES: [string, number][] = [
  ['2005-01-03', 1000],
  ['2005-12-30', 1060],
  ['2006-12-29', 1150],
  ['2007-12-31', 1270],
  ['2008-12-31', 1410],
  ['2009-12-31', 1500],
  ['2010-06-15', 1640], // 궤도 엘리베이터 개통 기대
  ['2010-08-20', 1440], // A급 흔들림 -12%
  ['2010-12-31', 1700],
  ['2011-07-06', 1790],
  ['2011-08-24', 1565], // 아크레이 산지 사건 -12.6%
  ['2011-12-30', 1640],
  ['2012-12-31', 1880],
  ['2013-12-31', 2250],
  ['2014-12-31', 2480],
  ['2015-02-06', 2520], // 신용경색 직전 고점
  ['2015-03-20', 2120], // 검은 주간
  ['2015-04-02', 1960], // 첫 서킷브레이커
  ['2015-07-29', 1700],
  ['2015-11-18', 1560], // S급 저점
  ['2015-12-31', 1720],
  ['2016-12-30', 2150],
  ['2017-01-10', 2190],
  ['2017-03-15', 1885], // 시베리아 옴니움 -14%
  ['2017-12-29', 2280],
  ['2018-12-31', 2600],
  ['2019-08-01', 2700],
  ['2019-09-10', 2380], // 아이비스의 불 -12%
  ['2019-12-31', 2560],
  ['2020-12-31', 2950],
  ['2021-03-01', 3060],
  ['2021-04-20', 2740], // A급 흔들림 -10.5%
  ['2021-05-21', 2860], // 아크 원자로 승인 +4%
  ['2021-11-15', 3250], // RE21 고점
  ['2021-12-31', 3200],
  ['2022-02-10', 3230],
  ['2022-02-17', 2840], // 재개장 -12%
  ['2022-03-25', 2240], // S급 저점
  ['2022-12-30', 3200],
  ['2023-12-29', 3600],
  ['2024-12-31', 4150],
  ['2025-12-31', 4600],
];

/** 첫 실행 직전 종가의 지수. RE26 연초 대비 +7.8% */
export const INDEX_AT_GENESIS = 4960;

/** 위기 구간의 하루 변동성 배수 */
export const HISTORY_VOL_WINDOWS: [string, string, number][] = [
  ['2015-02-01', '2015-12-31', 2.3],
  ['2022-02-01', '2022-05-31', 2.4],
  ['2010-06-01', '2010-09-30', 1.5],
  ['2011-07-01', '2011-09-30', 1.5],
  ['2017-01-01', '2017-04-30', 1.6],
  ['2019-08-01', '2019-10-15', 1.5],
  ['2021-03-01', '2021-05-31', 1.4],
];

/** 원자재 과거 키프레임. GENESIS는 첫 실행 직전 종가(VIB 9,000, UNO 20,000). */
export const VIB_KEYFRAMES: [string, number][] = [
  ['2005-01-03', 4200],
  ['2007-06-01', 4400],
  ['2008-07-01', 4800],
  ['2010-07-01', 5000],
  ['2013-07-01', 5600],
  ['2015-07-01', 5000],
  ['2017-04-03', 6900],
  ['2019-09-03', 7400],
  ['2021-07-01', 8100],
  ['2022-06-01', 10200],
  ['2024-07-01', 8800],
  ['2025-06-02', 9300],
  ['GENESIS', 9000],
];

export const UNO_START = '2008-03-03';
export const UNO_KEYFRAMES: [string, number][] = [
  ['2008-03-03', 6000],
  ['2010-07-01', 7200],
  ['2013-12-02', 21000],
  ['2015-02-27', 9500],
  ['2015-12-31', 13300],
  ['2017-07-03', 11000],
  ['2019-09-03', 13000],
  ['2021-07-01', 14500],
  ['2022-07-01', 15000],
  ['2024-07-01', 18500],
  ['GENESIS', 20000],
];

export type Grade = 'S' | 'A' | 'B';

export interface HistoryEvent {
  id: string;
  grade: Grade;
  /** 충격 시작·끝 (뉴욕 날짜). 끝까지 선형으로 쌓인다 */
  start: string;
  end: string;
  title: string;
  /** 차트 깃발 설명 */
  summary: string;
  /** 같은 기간 "나머지 종목"의 움직임 (초과 반응 계산 기준) */
  rest: number;
  /** 종목별 총 반응 */
  reactions: Record<string, number>;
  /** 이 기간 뒤 이만큼의 거래일에 걸쳐 초과 반응이 되돌아간다 (없으면 영구) */
  recoverDays?: Record<string, number>;
}

export const HISTORY_EVENTS: HistoryEvent[] = [
  { id: 're5-open', grade: 'B', start: '2005-01-03', end: '2005-01-03', title: 'NACSQ 개장', summary: '캐피털 노트 시티에서 NACSQ가 열리고 NACSQ Composite가 1,000으로 출발했다.', rest: 0, reactions: {} },
  { id: 're7-bonds', grade: 'B', start: '2007-05-01', end: '2007-07-31', title: '재건채권 발행, 카이랄 네트워크 완공', summary: '브리지스의 카이랄망이 완공되며 재건 투자가 시작됐다.', rest: 0.03, reactions: { BRGS: 0.18, VISK: 0.12, WAYN: 0.06 } },
  { id: 're8-pandora', grade: 'B', start: '2008-03-03', end: '2008-04-30', title: 'RDA 판도라 채굴 개시', summary: 'RDA가 판도라 언옵테늄 채굴을 시작하며 상장했다. UNO 거래 개시.', rest: 0.02, reactions: { KUAT: 0.1, ORCA: 0.0, WYLT: 0.04 } },
  { id: 're10-elevator', grade: 'A', start: '2010-06-15', end: '2010-06-30', title: '태평양 궤도 엘리베이터 개통', summary: '오르카의 궤도 엘리베이터가 열리며 발사 비용이 1/20로 떨어졌다.', rest: 0, reactions: { ORCA: 0.6, KUAT: 0.25, LUCH: 0.25, DPHI: 0.25, RDA: 0.15, WYLT: 0.05, VSKA: -0.08 } },
  { id: 're11-arklay', grade: 'A', start: '2011-07-20', end: '2011-08-05', title: '아크레이 산지 사건 (은폐)', summary: '라쿤시티 외곽 엄브렐러 연구소 "화학 화재". 시장은 은폐를 절반만 믿었다.', rest: -0.1, reactions: { UMBR: -0.25, HELX: 0.2, TRAT: 0.08, BIOT: 0.05, OSCP: 0.05, INGT: 0.05, WYLT: -0.05 }, recoverDays: { UMBR: 65 } },
  { id: 're13-rush', grade: 'B', start: '2013-03-01', end: '2013-12-02', title: '언옵테늄 러시', summary: '판도라 화물을 담보로 한 대출이 쏟아지며 UNO가 고점을 찍었다.', rest: 0.15, reactions: { RDA: 0.55, KUAT: 0.22, ORCA: 0.22, VISK: 0.2 } },
  { id: 're15-credit', grade: 'S', start: '2015-02-09', end: '2015-11-18', title: '나이트시티 신용경색', summary: '아라사카 은행발 신용경색. 검은 주간과 첫 서킷브레이커, 지수 -38%.', rest: -0.25, reactions: { ARSK: -0.45, RDA: -0.35, KUAT: -0.3, VISK: -0.32, ORCA: -0.2, LUCH: -0.2, MLTC: 0.08, KANG: 0.05, CYDY: 0.06, DPHI: 0.06, BRGS: -0.05, TRAT: -0.15 } },
  { id: 're17-omnium', grade: 'A', start: '2017-01-10', end: '2017-03-15', title: '시베리아 옴니움 재가동', summary: '봉인된 시베리아 옴니움이 다시 움직였다. 볼스카야 스뱌토고르 긴급 증산.', rest: -0.14, reactions: { VSKA: 0.45, MLTC: 0.12, KANG: 0.12, ANHM: 0.12, HELX: 0.1, CYDY: -0.15, DPHI: -0.15, VISK: -0.1 } },
  { id: 're18-safety', grade: 'B', start: '2018-06-18', end: '2018-07-31', title: '자율기계 안전법, 옴니카 재상장', summary: '자율기계 안전위원회 출범. 옴니카가 감독신탁 체제로 재상장했다.', rest: 0.02, reactions: { CYDY: -0.08, VSKA: 0.06 } },
  { id: 're19-ibis', grade: 'A', start: '2019-08-12', end: '2019-09-10', title: '아이비스의 불', summary: '루비콘 3에서 코랄이 불타며 성계가 오염됐다. 행성봉쇄기구가 루비콘을 닫았다.', rest: -0.12, reactions: { ARQB: -0.5, BALM: -0.4, KUAT: -0.15, ANHM: 0.1, SHRA: 0.12, BRAY: -0.1, BLKM: -0.1, HELX: 0.08 } },
  { id: 're21-arc', grade: 'A', start: '2021-05-20', end: '2021-06-04', title: '스타크 아크 원자로 상용 승인', summary: '아크 원자로가 도시 전력망 승인을 받았다. 마황 대체의 시작.', rest: 0.04, reactions: { STRK: 0.4, SHRA: -0.3, WAYN: 0.1, VISK: 0.1, MLTC: -0.05, BIOT: -0.08 } },
  { id: 're22-blackout', grade: 'S', start: '2022-02-11', end: '2022-03-25', title: '대정전 (블랙아웃 22)', summary: 'LA 상공 EMP와 마황망 연쇄 차단으로 11일간의 어둠. 개장 이래 첫 휴장.', rest: -0.28, reactions: { TYRL: -0.7, SHRA: -0.4, STRK: 0.35, WYLT: -0.15, ARSK: 0.1, BRGS: 0.15, TRAT: -0.2, HELX: 0.08, MLTC: 0.08, VISK: 0.12, WAYN: 0.12, CYDY: -0.1 }, recoverDays: { WYLT: 160 } },
  { id: 're23-plan', grade: 'B', start: '2023-03-01', end: '2023-05-31', title: '제3차 재건 계획', summary: '인프라 예산이 풀리며 재건주가 올랐다.', rest: 0.04, reactions: { VISK: 0.14, BRGS: 0.1, WAYN: 0.08, TYRL: 0.12 } },
  { id: 're24-leak', grade: 'B', start: '2024-09-02', end: '2024-09-30', title: '"독립 성계 선언" 초안 유출', summary: '외계 개척지 대표들의 독립 선언 초안이 새어 나왔다. 군비 기대와 항로 불안.', rest: 0.0, reactions: { KUAT: 0.12, ANHM: 0.06, RDA: -0.1, LUCH: -0.08 } },
  { id: 're25-tight', grade: 'B', start: '2025-04-01', end: '2025-05-30', title: '준비은행 긴축 조정', summary: '연합준비은행의 긴축 조정. 성장주 약세, 방어주 강세.', rest: -0.02, reactions: { CYDY: -0.08, LUCH: -0.1, BRAY: -0.06, APTS: -0.1, BRGS: 0.04, TRAT: 0.04, WAYN: 0.03 } },
];

// ── 기업 관계 (공급망·경쟁·대체 채널) ──
export type RelType = 'competition' | 'supplier' | 'logistics' | 'credit' | 'substitution' | 'customer' | 'risk_demand';

export interface Relation {
  from: string;
  to: string;
  type: RelType;
  /** 노출 비중 0~1 */
  w: number;
}

export const RELATIONS: Relation[] = [
  { from: 'ARSK', to: 'MLTC', type: 'competition', w: 1 },
  { from: 'KANG', to: 'MLTC', type: 'competition', w: 0.6 },
  { from: 'KANG', to: 'ARSK', type: 'competition', w: 0.5 },
  { from: 'ARQB', to: 'BALM', type: 'competition', w: 1 },
  { from: 'CYDY', to: 'DPHI', type: 'competition', w: 0.6 },
  { from: 'WYLT', to: 'TYRL', type: 'competition', w: 0.6 },
  { from: 'UMBR', to: 'BIOT', type: 'competition', w: 0.4 },
  { from: 'UMBR', to: 'OSCP', type: 'competition', w: 0.5 },
  { from: 'ANHM', to: 'BALM', type: 'competition', w: 0.4 },
  { from: 'RDA', to: 'KUAT', type: 'supplier', w: 0.8 },
  { from: 'RDA', to: 'CYDY', type: 'supplier', w: 0.6 },
  { from: 'ANHM', to: 'KUAT', type: 'supplier', w: 0.5 },
  { from: 'DPHI', to: 'LUCH', type: 'supplier', w: 0.6 },
  { from: 'DPHI', to: 'KUAT', type: 'supplier', w: 0.3 },
  { from: 'CYDY', to: 'MLTC', type: 'supplier', w: 0.5 },
  { from: 'CYDY', to: 'ANHM', type: 'supplier', w: 0.4 },
  { from: 'MLTC', to: 'KUAT', type: 'supplier', w: 0.3 },
  { from: 'ORCA', to: 'KUAT', type: 'logistics', w: 0.6 },
  { from: 'ORCA', to: 'RDA', type: 'logistics', w: 0.6 },
  { from: 'ORCA', to: 'LUCH', type: 'logistics', w: 0.5 },
  { from: 'BRGS', to: 'VISK', type: 'logistics', w: 0.4 },
  { from: 'STRK', to: 'WAYN', type: 'logistics', w: 0.3 },
  { from: 'STRK', to: 'VISK', type: 'logistics', w: 0.3 },
  { from: 'WYLT', to: 'LUCH', type: 'logistics', w: 0.3 },
  { from: 'HELX', to: 'UMBR', type: 'logistics', w: 0.3 },
  { from: 'ARSK', to: 'VISK', type: 'credit', w: 0.7 },
  { from: 'ARSK', to: 'KUAT', type: 'credit', w: 0.4 },
  { from: 'ARSK', to: 'LUCH', type: 'credit', w: 0.4 },
  { from: 'STRK', to: 'SHRA', type: 'substitution', w: 1 },
  { from: 'BRAY', to: 'RDA', type: 'substitution', w: 0.5 },
  { from: 'WYLT', to: 'OMNC', type: 'substitution', w: 0.2 },
  { from: 'KANG', to: 'TRAT', type: 'customer', w: 0.6 },
  { from: 'ARSK', to: 'TRAT', type: 'customer', w: 0.3 },
  { from: 'OMNC', to: 'VSKA', type: 'risk_demand', w: 1 },
  { from: 'CYDY', to: 'VSKA', type: 'risk_demand', w: 0.5 },
  { from: 'UMBR', to: 'HELX', type: 'risk_demand', w: 1 },
  { from: 'BLKM', to: 'HELX', type: 'risk_demand', w: 0.7 },
  { from: 'APTS', to: 'HELX', type: 'risk_demand', w: 0.5 },
  // 신규 상장사 (listings/)
  ...LISTINGS.flatMap((l) => l.relations),
];

// ── 사건 태그와 기업 민감도 ──
export type Tag = '군사충돌' | '항로차단' | '생물재난' | 'AI사고' | '에너지위기' | '금융경색' | '실험사고' | '도시재건';

export const TAG_SENSITIVITY: Record<Tag, { plus: string[]; minus: string[] }> = {
  군사충돌: { plus: ['MLTC', 'KANG', 'ANHM', 'KUAT', 'VSKA', 'ARQB', 'BALM', 'HELX', 'TRAT'], minus: ['VISK', 'WAYN', 'LUCH', 'BRGS'] },
  항로차단: { plus: ['BRAY'], minus: ['KUAT', 'RDA', 'WYLT', 'ORCA', 'LUCH'] },
  생물재난: { plus: ['HELX', 'TRAT', 'BIOT', 'OSCP'], minus: ['UMBR', 'INGT', 'WYLT', 'BRGS'] },
  AI사고: { plus: ['VSKA', 'HELX', 'TYRL', 'WYLT'], minus: ['OMNC', 'CYDY', 'DPHI', 'VISK'] },
  에너지위기: { plus: ['STRK', 'BRGS'], minus: ['SHRA', 'KUAT', 'BRAY'] },
  금융경색: { plus: ['BRGS', 'TRAT'], minus: ['ARSK', 'VISK', 'KUAT', 'LUCH', 'CYDY', 'APTS'] },
  실험사고: { plus: ['HELX'], minus: ['BLKM', 'APTS', 'BRAY', 'UMBR'] },
  도시재건: { plus: ['WAYN', 'VISK', 'BRGS'], minus: [] },
};
for (const l of LISTINGS)
  for (const [tag, sign] of Object.entries(l.tags) as [Tag, 1 | -1][]) TAG_SENSITIVITY[tag][sign > 0 ? 'plus' : 'minus'].push(l.company.ticker);
