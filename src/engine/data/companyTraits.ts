// 기업별 사업 성격표. 일반 기사 틀이 회사에 맞는지 가르는 데 쓴다.
// 예: 리콜은 물건을 파는 회사만, 공장 가동률은 생산 시설이 있는 회사만, 행동주의 펀드는 정부 지배 회사 빼고.
// 원작 설정 조사 메모는 각 줄 끝 주석.
import { listingTable } from '../listings';

/**
 * product  완제품을 만들어 판다 (리콜·신제품 출시가 말이 된다. 기계가 아니면 recallWords.ts에 리콜 문장도 쓴다)
 * plant    공장·생산 라인이 있다 (가동률·라인 중단·파업)
 * service  계약·구독으로 서비스를 판다 (서비스 장애·재입찰)
 * security 경비·방호·보안 (침입·경비 공백·감사 지적)
 * finance  은행·금융 부문
 * mining   채굴·자원
 * utility  전력·요금 규제를 받는다
 * pharma   의약·임상
 * research 연구 성과가 곧 사업
 * defense  정부·군 조달
 * gov      정부가 지배하거나 감독신탁 아래 있다 (행동주의 펀드·분할 요구 안 맞음)
 */
export type Biz = 'product' | 'plant' | 'service' | 'security' | 'finance' | 'mining' | 'utility' | 'pharma' | 'research' | 'defense' | 'gov';

export interface Traits {
  biz: Biz[];
  /** 대표 제품·서비스 (기사 {item}) */
  item: string;
  /** 리콜 수량 단위 (기사 {unit}) */
  unit: string;
  /** 대표 시설 (기사 {site}) */
  site: string;
  /** 대표 고객 (기사 {client}) */
  client: string;
  /** 경쟁사 (기사 {rival}) */
  rival: string;
}

export const TRAITS: Record<string, Traits> = {
  // 마블: 아크 원자로, 아이언맨 수트, 스타크 엑스포, 상원 군사위 청문회(아이언맨 2)
  STRK: { biz: ['product', 'plant', 'service', 'utility', 'defense'], item: '아크 원자로', unit: '기', site: '뉴욕 아크 원자로 공장', client: '도시 전력공사', rival: '신라' },
  // 에일리언: 대기 정화기, 식민지 개척, 인조인간(비숍·데이비드), "Building Better Worlds"
  WYLT: { biz: ['product', 'plant', 'service', 'defense'], item: '인조인간', unit: '기', site: '대기 정화기 조립 공장', client: '식민지 개척청', rival: '루청' },
  // 스타워즈: 궤도 조선소, 스타 디스트로이어, 하이퍼드라이브
  KUAT: { biz: ['product', 'plant', 'defense'], item: '하이퍼드라이브 선박', unit: '척', site: '궤도 조선구 독', client: '연합 함대', rival: '애너하임' },
  // 사이버펑크: 보안·은행·제조, 사부로·요리노부·하나코, 렐릭
  ARSK: { biz: ['product', 'plant', 'security', 'finance', 'defense'], item: '사이버웨어 보안 모듈', unit: '개', site: '나이트시티 아라사카 타워', client: '나이트시티 시청', rival: '밀리테크' },
  // 아바타: 언옵테늄 채굴, 헬스 게이트, 아바타 프로그램
  RDA: { biz: ['mining', 'plant', 'service'], item: '언옵테늄', unit: '톤', site: '판도라 광구', client: '궤도 정제소', rival: '외곽 독립 광산' },
  // 데스티니: 클로비스 브레이, 엑소, 워마인드, 유로파 딥스톤 크립트
  BRAY: { biz: ['research', 'product', 'plant'], item: '엑소 의식 이식', unit: '건', site: '유로파 연구 단지', client: '연합 과학재단', rival: '사이버다인' },
  // 건담: 애너하임, MS 제조, 폰 브라운
  ANHM: { biz: ['product', 'plant', 'defense'], item: '기동 병기', unit: '기', site: '달 폰 브라운 공장', client: '연합군', rival: '쿠앗' },
  // 사이버펑크: 밀리테크, 연합군 조달, 아라사카와 전쟁
  MLTC: { biz: ['product', 'plant', 'defense', 'security'], item: '보병 화기', unit: '정', site: '아틀란틱 회랑 공장', client: '연합군', rival: '아라사카' },
  // 레지던트 이블: 엄브렐러, 백신·의약, T-바이러스, 라쿤시티
  UMBR: { biz: ['pharma', 'product', 'plant', 'research'], item: '백신', unit: '회분', site: '라쿤시티 제약 공장', client: '연합 보건청', rival: '오스코프' },
  // 파이널 판타지 7: 신라 전력, 마황로, 미드가르, 아발란치
  SHRA: { biz: ['utility', 'plant', 'service', 'defense'], item: '마황 전력', unit: '세대', site: '미드가르 마황로', client: '미드가르 시민', rival: '스타크' },
  // 터미네이터: 사이버다인, 신경망 칩, 스카이넷
  CYDY: { biz: ['product', 'plant', 'research', 'defense'], item: '신경망 칩', unit: '개', site: '실리콘 하이랜드 팹', client: '연합 국방부', rival: '옴니카' },
  // 배트맨: 웨인 엔터프라이즈, 응용과학부, 고담 재건, 웨인 재단
  WAYN: { biz: ['product', 'plant', 'service', 'defense'], item: '응용과학 장비', unit: '대', site: '고담 응용과학부', client: '고담 시청', rival: '오스코프' },
  // 블레이드 러너: 타이렐, 넥서스 리플리컨트, 블레이드 러너 단속
  TYRL: { biz: ['product', 'plant', 'research'], item: '넥서스 리플리컨트', unit: '기', site: '로스앤젤레스 배양 시설', client: '외곽 개척지 노동청', rival: '웨이랜드 유타니' },
  // 오버워치: 루청 인터스텔라, 호라이즌 달 기지, 레드 프로미스
  LUCH: { biz: ['service', 'research', 'plant'], item: '달·화성 기지 운영', unit: '건', site: '호라이즌 달 기지', client: '연합 우주청', rival: '웨이랜드 유타니' },
  // 사이버펑크: 바이오테크니카, 유전자 곡물, CHOOH2
  BIOT: { biz: ['product', 'plant', 'research'], item: '유전자 종자', unit: '톤', site: '그레인 벨트 농장', client: '도시 식량청', rival: '엄브렐러' },
  // 아머드 코어 6: 아르카부스, 코랄, 루비콘 3, 레드건·바인더
  ARQB: { biz: ['product', 'plant', 'defense', 'research'], item: '에너지 무장 AC', unit: '기', site: '외곽 산업권 공장', client: '연합군', rival: '발람' },
  // 세계관 설정: 궤도 엘리베이터, UNO 하역
  ORCA: { biz: ['service', 'plant'], item: '궤도 엘리베이터 운송', unit: '편', site: '태평양 하이포트', client: 'RDA', rival: '브리지스' },
  // 아머드 코어 6: 발람, 실탄·중장갑, 레드건 부대
  BALM: { biz: ['product', 'plant', 'defense'], item: '중장갑 AC', unit: '기', site: '외곽 생산기지', client: '레드건 부대', rival: '아르카부스' },
  // 오버워치: 비슈카르, 하드라이트, 시메트라, 우토페아
  VISK: { biz: ['service', 'plant'], item: '하드라이트 건축', unit: '동', site: '우토페아 설계 본부', client: 'NUCA 재건본부', rival: '웨인' },
  // 오버워치: 옴니카, 옴니움, 옴닉 사태 뒤 감독신탁
  OMNC: { biz: ['product', 'plant', 'gov'], item: '옴닉 자동화 설비', unit: '대', site: '옴니움 재가동 라인', client: '도시 공장 연합', rival: '사이버다인' },
  // 데스 스트랜딩: 브리지스, 카이랄 네트워크, 배달, 연합 51%
  BRGS: { biz: ['service', 'gov'], item: '카이랄 물류', unit: '건', site: '캐피털 노트 시티 배송 센터', client: '연합 정부', rival: '오르카' },
  // 사이버펑크: 캉 타오, 스마트 무기
  KTAO: { biz: ['product', 'plant', 'defense'], item: '스마트 유도탄', unit: '발', site: '나이트시티 조립 공장', client: '아시아 블록 국방부', rival: '밀리테크' },
  // 세계관 설정: 달 소재 프린팅, M4 워커
  DPHI: { biz: ['product', 'plant'], item: 'M4 워커', unit: '대', site: '달 연구 단지 프린팅 라인', client: '루청', rival: '애너하임' },
  // 오버워치: 볼스카야, 스뱌토고르, 카탸 볼스카야
  VSKA: { biz: ['product', 'plant', 'defense'], item: '스뱌토고르 방어 기체', unit: '기', site: '상트페테르부르크 공장', client: '러시아 블록 방위군', rival: '밀리테크' },
  // 스파이더맨: 오스코프, 노먼 오스본, 오스코프 타워 실험실
  OSCP: { biz: ['pharma', 'product', 'plant', 'research'], item: '화학 소재', unit: '톤', site: '오스코프 타워 실험실', client: '연합 보건청', rival: '엄브렐러' },
  // 하프라이프: 블랙 메사, 공명 연쇄 사고, 일라이 밴스
  BLKM: { biz: ['research', 'defense', 'gov'], item: '응용 물리 연구', unit: '건', site: '뉴멕시코 연구 단지', client: '연합 에너지청', rival: '애퍼처' },
  // 사이버펑크: 트라우마 팀, 무장 구급, 플래티넘 회원
  TRAT: { biz: ['service', 'security'], item: '무장 구급 회원제', unit: '명', site: '나이트시티 출동 기지', client: '플래티넘 회원', rival: '아라사카 의료팀' },
  // 포탈: 애퍼처, 포털 건, GLaDOS, 케이브 존슨
  APTS: { biz: ['product', 'research'], item: '포털 장치', unit: '대', site: '미시간 지하 시험장', client: '연합 물류청', rival: '블랙 메사' },
  // 쥬라기 공원: InGen, 이슬라 누블라, 헨리 우
  INGT: { biz: ['research', 'service', 'pharma'], item: '복원 생물', unit: '개체', site: '이슬라 누블라 시설', client: '복원 생물 공원', rival: '바이오신' },
  // 오버워치: 헬릭스 시큐리티, 기자 고원 아누비스 시설 방호, 탈론의 공격, 파라(파리하 아마리) 소속
  HELX: { biz: ['security', 'service', 'defense'], item: '격리 시설 방호', unit: '곳', site: '기자 아누비스 시설', client: '이집트 정부', rival: '아라사카 보안' },
  // 신규 상장사 (listings/)
  ...listingTable((l) => l.traits),
};

export function traitsOf(ticker: string): Traits {
  return TRAITS[ticker] ?? { biz: ['service'], item: '주력 사업', unit: '건', site: '본사', client: '주요 고객사', rival: '경쟁사' };
}

/** 기사 틀이 이 회사에 맞는가 */
export function fits(ticker: string, need?: Biz[], avoid?: Biz[]): boolean {
  const b = traitsOf(ticker).biz;
  if (need && !need.some((x) => b.includes(x))) return false;
  if (avoid && avoid.some((x) => b.includes(x))) return false;
  return true;
}

/** 기사·청문회에 나오는 회사 대변인 */
export const SPOKES: Record<string, string> = {
  STRK: '페퍼 포츠 CEO', WYLT: '회사 대변인', KUAT: '오넨 쿠앗 3세 회장', ARSK: '하나코 아라사카', RDA: '파커 셀프리지',
  BRAY: '엘리자베스 브레이', ANHM: '멜라니 휴 카바인 회장', MLTC: '도널드 런디', UMBR: '오즈웰 스펜서', SHRA: '루퍼스 신라 부사장',
  CYDY: '마일스 다이슨 연구 책임자', WAYN: '루시우스 폭스 CEO', TYRL: '엘든 타이렐', LUCH: '회사 대변인', BIOT: '마르타 벨라스케스 CEO',
  ARQB: '회사 대변인', ORCA: '이산 레예스 CEO', BALM: '회사 대변인', VISK: '시메트라', OMNC: '감독신탁 관리인',
  BRGS: '다이하드맨 국장', KTAO: '천웨이란 회장', DPHI: '토비아스 렌 CEO', VSKA: '카탸 볼스카야 CEO', OSCP: '노먼 오스본',
  BLKM: '일라이 밴스 박사', TRAT: '아이린 오코너 CEO', APTS: '케이브 존슨', INGT: '존 해먼드', HELX: '회사 대변인',
  ...listingTable((l) => l.spoke),
};
