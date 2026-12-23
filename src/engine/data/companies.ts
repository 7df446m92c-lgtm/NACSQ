// 30개사 기준 데이터 (최종 기획서 3장 = 세계관 6.1 · 엔진 4장 V5 종목표).
// 기준가·시총·지수 비중은 확정값. 베타·변동성·성장률 등 엔진 계수는 [제안] 시작값이다.

import { LISTINGS } from '../listings';

export type SectorCode = 'SPC' | 'RES' | 'NRG' | 'DEF' | 'FIN' | 'TEC' | 'CIV' | 'BIO' | 'LAB';
export type Exposure = '생산' | '높음' | '중간' | '낮음';

export const SECTORS: Record<SectorCode, string> = {
  SPC: '우주·개척',
  RES: '자원',
  NRG: '에너지',
  DEF: '군수',
  FIN: '금융',
  TEC: 'AI·반도체·로봇',
  CIV: '도시·인프라·통신',
  BIO: '생명·의료',
  LAB: '기초연구·보안',
};

export const SECTOR_LIST: SectorCode[] = ['SPC', 'RES', 'NRG', 'DEF', 'TEC', 'CIV', 'BIO', 'LAB'];

export const EXPOSURE_COEF: Record<Exposure, number> = {
  생산: 0.8,
  높음: -0.2,
  중간: -0.1,
  낮음: -0.03,
};

export interface Company {
  ticker: string;
  name: string;
  sector: SectorCode;
  sector2?: SectorCode;
  /** 기준가 NUD (첫 실행 직전 종가) */
  price: number;
  /** 시가총액 조 NUD */
  capT: number;
  /** 지수 비중 % (V5 표) */
  weight: number;
  vib: Exposure;
  uno: Exposure;
  /** 시장 베타 */
  beta: number;
  /** 고유 변동성 (연) */
  idio: number;
  /** 적정가치(이익) 성장률 (연) */
  growth: number;
  /** 적정가치 복원 반감기 (년) */
  halfLife: number;
  /** 상장일 (뉴욕 날짜) */
  listed: string;
  /** 시대별 초과 성장 [RE5~14, RE15~20, RE21~] — 과거 차트 내러티브용 */
  eraAlpha: [number, number, number];
  home: string;
  role: string;
}

const RE5 = '2005-01-03';

/** 처음부터 상장돼 있던 30개사 */
const BASE: Company[] = [
  { ticker: 'STRK', name: '스타크 인더스트리', sector: 'NRG', price: 688, capT: 17.2, weight: 10, vib: '높음', uno: '중간', beta: 1.15, idio: 0.22, growth: 0.1, halfLife: 1.0, listed: RE5, eraAlpha: [0.0, -0.02, 0.06], home: '뉴욕', role: '아크 원자로, 수트·자동화. 에너지 구독 매출이 방산을 넘었다' },
  { ticker: 'WYLT', name: '웨이랜드 유타니', sector: 'SPC', price: 316, capT: 15.8, weight: 10, vib: '중간', uno: '중간', beta: 0.85, idio: 0.16, growth: 0.07, halfLife: 0.8, listed: RE5, eraAlpha: [0.02, 0.0, 0.01], home: '런던·도쿄 계보, 뉴욕', role: '대기 정화기, 식민지 건설, 인조인간. LV-426 의혹' },
  { ticker: 'KUAT', name: '쿠앗 드라이브 야드', sector: 'SPC', price: 243.5, capT: 14.6, weight: 10, vib: '높음', uno: '높음', beta: 1.1, idio: 0.2, growth: 0.08, halfLife: 1.0, listed: RE5, eraAlpha: [0.03, -0.02, 0.03], home: '쿠앗 궤도 조선구', role: '연합 함대·하이퍼드라이브 선박. 클론 전쟁의 최대 수혜·위험' },
  { ticker: 'ARSK', name: '아라사카', sector: 'DEF', sector2: 'FIN', price: 285, capT: 11.4, weight: 6.07, vib: '중간', uno: '중간', beta: 0.95, idio: 0.18, growth: 0.06, halfLife: 0.8, listed: RE5, eraAlpha: [0.02, 0.0, 0.04], home: '도쿄, 나이트시티', role: '보안·은행·제조. 가문 지배, 렐릭 기술' },
  { ticker: 'RDA', name: '리소스 디벨롭먼트 어드미니스트레이션', sector: 'RES', price: 202, capT: 10.1, weight: 6.83, vib: '낮음', uno: '생산', beta: 1.2, idio: 0.25, growth: 0.06, halfLife: 1.0, listed: '2008-03-03', eraAlpha: [-0.03, -0.03, 0.0], home: '뉴욕 이사회, 판도라 헬스 게이트', role: '언옵테늄 독점 채굴, 아바타 프로그램' },
  { ticker: 'BRAY', name: '클로비스 브레이', sector: 'TEC', price: 310, capT: 9.3, weight: 5.21, vib: '낮음', uno: '중간', beta: 1.3, idio: 0.25, growth: 0.09, halfLife: 1.0, listed: RE5, eraAlpha: [0.03, 0.02, -0.01], home: '화성, 유로파', role: '엑소 의식 이식, 워마인드, 합성 초전도체 연구' },
  { ticker: 'ANHM', name: '애너하임 일렉트로닉스', sector: 'DEF', price: 210, capT: 8.4, weight: 6.81, vib: '높음', uno: '중간', beta: 0.9, idio: 0.16, growth: 0.07, halfLife: 0.8, listed: RE5, eraAlpha: [0.01, 0.01, 0.01], home: '애너하임, 달 폰 브라운', role: '기동 병기·전자. 모든 진영에 파는 장사꾼' },
  { ticker: 'MLTC', name: '밀리테크', sector: 'DEF', price: 142, capT: 7.1, weight: 4.97, vib: '높음', uno: '낮음', beta: 0.85, idio: 0.17, growth: 0.06, halfLife: 0.8, listed: RE5, eraAlpha: [0.0, 0.0, 0.0], home: '아틀란틱 회랑, 나이트시티', role: '연합군 최대 조달업체. 아라사카의 숙적' },
  { ticker: 'UMBR', name: '엄브렐러', sector: 'BIO', price: 310, capT: 6.2, weight: 5.89, vib: '낮음', uno: '낮음', beta: 0.8, idio: 0.17, growth: 0.07, halfLife: 0.8, listed: RE5, eraAlpha: [0.02, 0.02, 0.03], home: '라쿤시티, 유럽', role: '의약·백신 1위. 뒤로는 T-바이러스' },
  { ticker: 'SHRA', name: '신라 일렉트릭 파워 컴퍼니', sector: 'NRG', price: 108, capT: 5.4, weight: 3.37, vib: '낮음', uno: '낮음', beta: 0.7, idio: 0.15, growth: 0.02, halfLife: 0.8, listed: RE5, eraAlpha: [0.03, 0.02, -0.04], home: '미드가르', role: '마황 전력 독점. 아크 원자로에 밀리는 고배당 가치주' },
  { ticker: 'CYDY', name: '사이버다인 시스템즈', sector: 'TEC', price: 230, capT: 4.6, weight: 4.3, vib: '낮음', uno: '높음', beta: 1.5, idio: 0.35, growth: 0.11, halfLife: 1.2, listed: RE5, eraAlpha: [-0.02, 0.0, 0.07], home: '실리콘 하이랜드', role: '신경망 칩, 국방 AI. 스카이넷의 그림자' },
  { ticker: 'WAYN', name: '웨인 엔터프라이즈', sector: 'CIV', price: 107.5, capT: 4.3, weight: 2.54, vib: '중간', uno: '낮음', beta: 0.7, idio: 0.13, growth: 0.05, halfLife: 0.8, listed: RE5, eraAlpha: [0.0, -0.01, -0.01], home: '고담', role: '고담 재건, 응용과학. 변동성 낮은 방어주' },
  { ticker: 'TYRL', name: '타이렐 코퍼레이션', sector: 'BIO', price: 233.5, capT: 3.5, weight: 2.33, vib: '낮음', uno: '낮음', beta: 1.2, idio: 0.3, growth: 0.08, halfLife: 1.0, listed: RE5, eraAlpha: [0.0, 0.01, 0.08], home: '로스앤젤레스', role: '넥서스 리플리컨트. 대정전 이후 규제 속 재건' },
  { ticker: 'LUCH', name: '루청 인터스텔라', sector: 'SPC', price: 106.5, capT: 3.2, weight: 2.44, vib: '낮음', uno: '중간', beta: 1.5, idio: 0.38, growth: 0.11, halfLife: 1.2, listed: RE5, eraAlpha: [0.02, 0.0, 0.02], home: '호라이즌 달 기지, 화성', role: '달 기지, 레드 프로미스 화성 테라포밍' },
  { ticker: 'BIOT', name: '바이오테크니카', sector: 'BIO', price: 100, capT: 3.0, weight: 2.57, vib: '낮음', uno: '낮음', beta: 0.75, idio: 0.17, growth: 0.04, halfLife: 0.8, listed: RE5, eraAlpha: [0.0, 0.0, -0.03], home: '그레인 벨트', role: '유전자 곡물, CHOOH2 연료' },
  { ticker: 'ARQB', name: '아르카부스 코퍼레이션', sector: 'DEF', price: 93.5, capT: 2.8, weight: 2.18, vib: '중간', uno: '중간', beta: 1.3, idio: 0.35, growth: 0.06, halfLife: 1.0, listed: '2012-01-03', eraAlpha: [0.04, 0.0, 0.02], home: '외곽 산업권', role: '에너지 무장 AC, 코랄 연구' },
  { ticker: 'ORCA', name: '오르카 에어로스페이스 컴퍼니', sector: 'SPC', price: 83.5, capT: 2.5, weight: 2.26, vib: '낮음', uno: '높음', beta: 1.35, idio: 0.35, growth: 0.08, halfLife: 1.0, listed: '2009-01-02', eraAlpha: [0.02, -0.01, 0.0], home: '태평양 하이포트', role: '궤도 엘리베이터, UNO 하역 터미널' },
  { ticker: 'BALM', name: '발람 인더스트리', sector: 'DEF', price: 55, capT: 2.2, weight: 1.88, vib: '중간', uno: '낮음', beta: 1.2, idio: 0.33, growth: 0.04, halfLife: 1.0, listed: '2012-01-03', eraAlpha: [0.02, 0.0, -0.02], home: '다펑 계열, 외곽 생산기지', role: '중장갑·실탄 AC. 코랄 경쟁에서 밀리는 중' },
  { ticker: 'VISK', name: '비슈카르 코퍼레이션', sector: 'CIV', price: 65, capT: 1.95, weight: 1.58, vib: '낮음', uno: '중간', beta: 1.1, idio: 0.3, growth: 0.07, halfLife: 1.0, listed: RE5, eraAlpha: [0.02, -0.01, 0.01], home: '우토페아(인도), NUCA 재건본부', role: '하드라이트 건축, 계획도시' },
  { ticker: 'OMNC', name: '옴니카 코퍼레이션', sector: 'TEC', price: 85, capT: 1.7, weight: 1.69, vib: '낮음', uno: '중간', beta: 1.4, idio: 0.4, growth: 0.07, halfLife: 1.2, listed: '2018-06-18', eraAlpha: [0.0, 0.0, 0.03], home: '감독신탁 본부', role: '옴닉·옴니움 자동화. 감독신탁 아래 재상장' },
  { ticker: 'BRGS', name: '브리지스', sector: 'CIV', price: 155, capT: 1.55, weight: 0.83, vib: '낮음', uno: '낮음', beta: 0.6, idio: 0.14, growth: 0.05, halfLife: 0.8, listed: RE5, eraAlpha: [0.01, 0.0, 0.03], home: '캐피털 노트 시티', role: '카이랄 네트워크, 도시 간 물류. 연합 51%' },
  { ticker: 'KANG', name: '캉 타오', sector: 'DEF', price: 72.5, capT: 1.45, weight: 1.28, vib: '중간', uno: '중간', beta: 1.1, idio: 0.3, growth: 0.06, halfLife: 1.0, listed: RE5, eraAlpha: [0.0, 0.01, -0.01], home: '타이베이 계보, 나이트시티', role: '스마트 무기, 유도탄' },
  { ticker: 'DPHI', name: '델파이 코퍼레이션', sector: 'TEC', price: 67.5, capT: 1.35, weight: 0.97, vib: '중간', uno: '중간', beta: 1.25, idio: 0.33, growth: 0.05, halfLife: 1.0, listed: RE5, eraAlpha: [0.02, 0.0, -0.03], home: '달 연구 단지', role: '달 소재 프린팅, M4 워커' },
  { ticker: 'VSKA', name: '볼스카야 인더스트리', sector: 'DEF', price: 55, capT: 1.1, weight: 0.66, vib: '높음', uno: '낮음', beta: 1.0, idio: 0.3, growth: 0.05, halfLife: 1.0, listed: RE5, eraAlpha: [-0.01, 0.02, -0.01], home: '상트페테르부르크', role: '스뱌토고르 방어 기체, 중공업' },
  { ticker: 'OSCP', name: '오스코프', sector: 'BIO', price: 47.5, capT: 0.95, weight: 0.86, vib: '낮음', uno: '낮음', beta: 1.2, idio: 0.38, growth: 0.05, halfLife: 1.0, listed: RE5, eraAlpha: [0.0, 0.0, -0.01], home: '뉴욕', role: '화학·생명공학. 지배주주 독단' },
  { ticker: 'BLKM', name: '블랙 메사', sector: 'LAB', price: 80, capT: 0.8, weight: 0.56, vib: '낮음', uno: '중간', beta: 1.3, idio: 0.42, growth: 0.06, halfLife: 1.2, listed: RE5, eraAlpha: [0.0, 0.0, 0.0], home: '뉴멕시코', role: '이론·응용 물리, 연합 특별주' },
  { ticker: 'TRAT', name: '트라우마 팀 인터내셔널', sector: 'BIO', price: 72, capT: 0.72, weight: 0.73, vib: '낮음', uno: '낮음', beta: 0.7, idio: 0.25, growth: 0.05, halfLife: 0.8, listed: RE5, eraAlpha: [0.01, -0.01, 0.0], home: '나이트시티', role: '무장 구급 회원제' },
  { ticker: 'APTS', name: '애퍼처 사이언스', sector: 'LAB', price: 55, capT: 0.55, weight: 0.43, vib: '낮음', uno: '중간', beta: 1.6, idio: 0.55, growth: 0.08, halfLife: 1.25, listed: '2016-06-01', eraAlpha: [0.0, 0.0, 0.0], home: '미시간 지하 단지', role: '포털 장치, 실험 시설' },
  { ticker: 'INGT', name: '인터내셔널 제네틱 테크놀로지스', sector: 'BIO', price: 48, capT: 0.48, weight: 0.45, vib: '낮음', uno: '낮음', beta: 1.4, idio: 0.45, growth: 0.07, halfLife: 1.2, listed: RE5, eraAlpha: [0.0, 0.0, 0.01], home: '샌디에이고, 이슬라 누블라', role: '멸종 생물 복원, 클론 배양 기술' },
  { ticker: 'HELX', name: '헬릭스 시큐리티 인터내셔널', sector: 'LAB', price: 32, capT: 0.32, weight: 0.31, vib: '낮음', uno: '낮음', beta: 1.2, idio: 0.45, growth: 0.06, halfLife: 1.2, listed: RE5, eraAlpha: [0.0, 0.02, 0.0], home: '기자, 아누비스 시설', role: '격리 시설 방호, 위험 통제' },
];

export const BASE_N = BASE.length;
/** 앞으로 상장할 회사까지 모두 (번호 = 상장 순서). 일정·관계표처럼 시각과 상관없는 자료를 만들 때만 쓴다 */
export const ALL_COMPANIES: readonly Company[] = [...BASE, ...LISTINGS.map((l) => l.company)];
export const ALL_INDEX: Readonly<Record<string, number>> = Object.fromEntries(ALL_COMPANIES.map((c, i) => [c.ticker, i]));

/**
 * 지금 상장돼 있는 종목. 회사가 상장하면 늘어난다 (setListedCount).
 * 아직 상장 전인 회사는 COMPANIES에도 TICKER_INDEX에도 없으므로 모듈을 불러올 때 이 값으로 표를 만들어 두면 안 된다.
 */
export const COMPANIES: Company[] = [...BASE];
export let N = BASE_N;
export const TICKER_INDEX: Record<string, number> = Object.fromEntries(BASE.map((c, i) => [c.ticker, i]));

/** 상장 종목 수를 시장 상태(state.stocks 길이)에 맞춘다. 엔진은 바마다, 화면은 시세를 받을 때마다 부른다 */
export function setListedCount(n: number): void {
  if (n === N) return;
  if (n < BASE_N || n > ALL_COMPANIES.length) throw new Error(`bad listed count ${n}`);
  for (let i = COMPANIES.length; i < n; i++) {
    COMPANIES.push(ALL_COMPANIES[i]);
    TICKER_INDEX[ALL_COMPANIES[i].ticker] = i;
  }
  for (const c of COMPANIES.splice(n)) delete TICKER_INDEX[c.ticker];
  N = n;
}

export function idx(ticker: string): number {
  const i = TICKER_INDEX[ticker];
  if (i === undefined) throw new Error(`unknown ticker ${ticker}`);
  return i;
}

/** 발행주식 수 = 시총 / 기준가 */
export function sharesOf(c: Company): number {
  return (c.capT * 1e12) / c.price;
}

/**
 * 유동주식 비율 (ALL_COMPANIES 순서). V5 표의 지수 비중이 그대로 나오도록 역산한다.
 * 상한(10%)에 걸린 세 종목은 상한을 넘을 만큼 넉넉히 둔다.
 */
export function floatRatios(): number[] {
  const ratio = BASE.map((c) => c.weight / c.capT);
  const maxR = Math.max(...BASE.map((c, i) => (c.weight < 10 ? ratio[i] : 0)));
  // 신규 상장사는 공모 물량만 돈다. 보호예수가 풀리면 늘어난다 (ipo.ts syncListings)
  return [...BASE.map((c, i) => (c.weight >= 10 ? 0.75 : Math.min(1, (ratio[i] / maxR) * 0.98))), ...LISTINGS.map((l) => l.offered / sharesOf(l.company))];
}

/** 비브라늄·언옵테늄 즉시 계수 */
export function exposureCoefs(c: Company): { vib: number; uno: number } {
  return { vib: EXPOSURE_COEF[c.vib], uno: EXPOSURE_COEF[c.uno] };
}

/** 종목별 섹터 민감도(γ) — 보조 섹터가 있으면 나눠 받는다 */
export function sectorLoadings(c: Company): Partial<Record<SectorCode, number>> {
  if (c.sector2) return { [c.sector]: 0.7, [c.sector2]: 0.5 };
  return { [c.sector]: 1 };
}
