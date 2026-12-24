// Chiral Network: 공급망·기업 관계도 (화면 표시용).
// 이름은 데스 스트랜딩의 카이랄 네트워크에서 따왔다. 엔진의 뉴스 전파는 world.ts RELATIONS만 쓰고,
// 이 파일의 공급망 연결은 화면에서 관계를 자세히 보여 주는 데만 쓴다.

import { LISTINGS, listingTable } from '../listings';
import { RELATIONS, type RelType } from './world';

/** 공급망 단계: 원자재 → 상류(자원·에너지·소재) → 중류(부품·장비·인프라) → 하류(완제품·서비스) → 최종 고객 */
export type Tier = 'raw' | 'up' | 'mid' | 'down' | 'end';
export const TIER_KO: Record<Tier, string> = { raw: '원자재', up: '상류 · 자원·에너지·소재', mid: '중류 · 부품·장비·인프라', down: '하류 · 완제품·서비스', end: '최종 고객' };

export interface Material {
  id: string;
  name: string;
  /** 산지·공급원 (세계관 안의 장소) */
  origin: string;
  /** 거래 방식 */
  market: string;
  note: string;
  /** 시세가 있는 원자재 */
  quoted?: 'VIB' | 'UNO' | 'CL';
}

export const MATERIALS: Material[] = [
  { id: 'VIB', name: '비브라늄', origin: '와칸다', market: '현물 시세 VIB', note: '와칸다 독점 수출. 장갑·선체·기동 병기 프레임·사이버웨어', quoted: 'VIB' },
  { id: 'UNO', name: '언옵테늄', origin: '판도라 · RDA 광산', market: '현물 시세 UNO', note: 'RDA 독점 채굴. 하이퍼드라이브 코일·연산 칩·궤도 엘리베이터', quoted: 'UNO' },
  { id: 'CL', name: '원유', origin: '산유 도시연합 · 남부 항로', market: '선물 시세 CL', note: '궤도 발사 연료, 물류망과 군 병참 연료, 석유화학 원료. 도시 전력은 아크 원자로와 마황로가 맡는다', quoted: 'CL' },
  { id: 'CRL', name: '코랄', origin: '루비콘 3 (봉쇄)', market: '재고 장외 거래', note: '루비콘 3 봉쇄 뒤 공급 끊김. 에너지 무장 연구용 재고만 남음' },
  { id: 'MAKO', name: '마황 에너지', origin: '미드가르 마황로', market: '전력 장기 계약', note: '신라가 미드가르 마황로에서 뽑는 전력. 아크 원자로와 경쟁' },
  { id: 'CHR', name: '카이랄 결정', origin: '카이랄 노트 시티', market: '브리지스 관리 공급', note: '카이랄망 중계기와 3D 프린팅의 핵심 소재. 브리지스가 채취·관리' },
  { id: 'REG', name: '달 레골리스', origin: '달 표면 채굴지', market: '달 공장 장기 계약', note: '달 소재 프린팅 원료. 델파이·애너하임 달 공장으로 간다' },
  { id: 'GEN', name: '생물 원료', origin: '그레인 벨트 · 배양 시설', market: '바이오 원료 계약', note: '배양 세포·유전 물질·곡물 바이오매스' },
];

/** 비상장 세력 (정부·기구·고객) */
export interface Outside {
  id: string;
  name: string;
  tier: Tier;
  note: string;
}
export const OUTSIDE: Outside[] = [
  { id: 'X:WAKANDA', name: '와칸다 비브라늄 수출청', tier: 'up', note: '비브라늄 수출 쿼터를 정한다. 산유국 회의 같은 존재' },
  { id: 'X:OILCO', name: '산유 도시연합', tier: 'up', note: '회원 도시 12곳이 모여 원유 감산과 증산을 정한다' },
  { id: 'X:NUCA', name: 'NUCA 연합 정부·연합군', tier: 'end', note: '최대 조달처. 국방·재건·카이랄망 예산' },
  { id: 'X:REPUBLIC', name: '행성간 공화국 함대', tier: 'end', note: '팰퍼틴 최고의장. 함선·클론 군단 발주' },
  { id: 'X:CIS', name: '독립 성계 연합', tier: 'end', note: '두쿠 백작. 외곽 항로를 쥔 분리주의 세력 (위험 요인)' },
  { id: 'X:CITY', name: '노트 시티 시민·기업', tier: 'end', note: '전력·의료·보안·통신을 사는 도시 소비자' },
  { id: 'X:FRAGILE', name: '프래자일 익스프레스', tier: 'mid', note: '카이랄 물류 협력사(비상장). 해외 연결 원정 운송' },
];

/** 회사별 공급망 단계와 주력 (무엇을 만들어 누구에게 파는지) */
export const TIERS: Record<string, { tier: Tier; makes: string }> = {
  RDA: { tier: 'up', makes: '언옵테늄 채굴' },
  SHRA: { tier: 'up', makes: '마황 전력' },
  STRK: { tier: 'up', makes: '아크 원자로·신소재·수트' },
  BIOT: { tier: 'up', makes: '유전자 곡물·CHOOH2 연료' },
  DPHI: { tier: 'mid', makes: '달 소재 프린팅·M4 워커' },
  CYDY: { tier: 'mid', makes: '신경망 칩·국방 AI' },
  ORCA: { tier: 'mid', makes: '궤도 엘리베이터·UNO 하역' },
  BRGS: { tier: 'mid', makes: '카이랄 네트워크·도시 간 물류' },
  ARSK: { tier: 'mid', makes: '보안·은행·제조' },
  OMNC: { tier: 'mid', makes: '옴닉 자동화' },
  BRAY: { tier: 'mid', makes: '합성 초전도체·엑소' },
  INGT: { tier: 'mid', makes: '배양·복원 기술' },
  VISK: { tier: 'mid', makes: '하드라이트 건축' },
  KUAT: { tier: 'down', makes: '함선·하이퍼드라이브 선박' },
  WYLT: { tier: 'down', makes: '대기 정화기·식민지 건설·인조인간' },
  ANHM: { tier: 'down', makes: '기동 병기·전자' },
  MLTC: { tier: 'down', makes: '무기·군 장비' },
  KANG: { tier: 'down', makes: '스마트 무기·유도탄' },
  ARQB: { tier: 'down', makes: '에너지 무장 AC' },
  BALM: { tier: 'down', makes: '중장갑 AC' },
  VSKA: { tier: 'down', makes: '스뱌토고르 방어 기체' },
  LUCH: { tier: 'down', makes: '달 기지·화성 테라포밍' },
  UMBR: { tier: 'down', makes: '의약·백신' },
  TYRL: { tier: 'down', makes: '넥서스 리플리컨트' },
  OSCP: { tier: 'down', makes: '화학·생명공학' },
  WAYN: { tier: 'down', makes: '고담 재건·응용과학' },
  TRAT: { tier: 'down', makes: '무장 구급 회원제' },
  HELX: { tier: 'down', makes: '격리 시설 방호' },
  BLKM: { tier: 'mid', makes: '이론·응용 물리 연구' },
  APTS: { tier: 'mid', makes: '포털 장치·실험 시설' },
  // 신규 상장사 (listings/)
  ...listingTable((l) => ({ tier: l.chiral.tier, makes: l.chiral.makes })),
};

export type ChainType = RelType | 'raw' | 'gov' | 'jv';
export const CHAIN_KO: Record<ChainType, string> = {
  raw: '원자재 조달',
  supplier: '부품·소재 공급',
  logistics: '물류·운송',
  credit: '대출·금융',
  customer: '서비스 고객',
  competition: '경쟁',
  substitution: '대체재',
  risk_demand: '위기 수요',
  gov: '정부 조달',
  jv: '기술 제휴',
};

export interface ChainLink {
  from: string;
  to: string;
  type: ChainType;
  /** 무엇이 오가는지 */
  label: string;
  /** 매출·원가 비중 0~1 (선 굵기) */
  w: number;
}

/** 엔진 관계(RELATIONS)에 붙이는 설명 */
const REL_LABEL: Record<string, string> = {
  'RDA>KUAT': '하이퍼드라이브용 언옵테늄 코일 원료',
  'RDA>CYDY': '초전도 연산 칩 원료',
  'ANHM>KUAT': '함선 전자·기동 병기 탑재 장비',
  'DPHI>LUCH': '달 기지 프린팅 자재',
  'DPHI>KUAT': '선체 프린팅 부품',
  'CYDY>MLTC': '무기 유도용 신경망 칩',
  'CYDY>ANHM': '기동 병기 제어 칩',
  'MLTC>KUAT': '함포·방어 체계',
  'ORCA>KUAT': '궤도 조선구 화물 운송',
  'ORCA>RDA': '판도라 UNO 하역 터미널',
  'ORCA>LUCH': '달·화성 보급 발사',
  'BRGS>VISK': '재건 현장 자재 배송',
  'STRK>WAYN': '고담 아크 전력망',
  'STRK>VISK': '계획도시 전력',
  'WYLT>LUCH': '개척지 대기 정화기',
  'HELX>UMBR': '연구소 격리 방호',
  'ARSK>VISK': '특허장 담보 건설 대출',
  'ARSK>KUAT': '조선 시설 대출',
  'ARSK>LUCH': '개척 사업 대출',
  'STRK>SHRA': '아크 원자로 ↔ 마황 전력',
  'BRAY>RDA': '합성 초전도체 ↔ 언옵테늄',
  'WYLT>OMNC': '인조인간 ↔ 옴닉',
  'KANG>TRAT': '나이트시티 보안 계약 고객',
  'ARSK>TRAT': '임직원 구급 회원',
  'OMNC>VSKA': '옴닉 위협 → 방어 기체 수요',
  'CYDY>VSKA': 'AI 사고 → 방어 기체 수요',
  'UMBR>HELX': '생물 재난 → 격리 수요',
  'BLKM>HELX': '실험 사고 → 격리 수요',
  'APTS>HELX': '실험 사고 → 격리 수요',
  ...Object.assign({}, ...LISTINGS.map((l) => l.chiral.relLabels)),
};

/** 화면 표시용 공급망 연결 (엔진 영향 없음) */
const EXTRA: ChainLink[] = [
  // 원자재 → 기업
  { from: 'X:WAKANDA', to: 'VIB', type: 'raw', label: '수출 쿼터 결정', w: 1 },
  { from: 'VIB', to: 'STRK', type: 'raw', label: '수트·신소재 합금', w: 0.6 },
  { from: 'VIB', to: 'KUAT', type: 'raw', label: '선체 장갑', w: 0.7 },
  { from: 'VIB', to: 'ANHM', type: 'raw', label: '기동 병기 프레임', w: 0.7 },
  { from: 'VIB', to: 'MLTC', type: 'raw', label: '장갑판·탄두', w: 0.6 },
  { from: 'VIB', to: 'VSKA', type: 'raw', label: '방어 기체 장갑', w: 0.6 },
  { from: 'VIB', to: 'ARSK', type: 'raw', label: '사이버웨어 부품', w: 0.3 },
  { from: 'VIB', to: 'WAYN', type: 'raw', label: '응용과학 장비', w: 0.3 },
  { from: 'UNO', to: 'KUAT', type: 'raw', label: '하이퍼드라이브 코일', w: 0.8 },
  { from: 'UNO', to: 'CYDY', type: 'raw', label: '초전도 칩', w: 0.7 },
  { from: 'UNO', to: 'ORCA', type: 'raw', label: '궤도 엘리베이터 케이블 부상', w: 0.6 },
  { from: 'UNO', to: 'BLKM', type: 'raw', label: '실험용 초전도 자석', w: 0.4 },
  { from: 'UNO', to: 'APTS', type: 'raw', label: '포털 장치 코일', w: 0.4 },
  { from: 'X:OILCO', to: 'CL', type: 'raw', label: '감산·증산 결정', w: 1 },
  { from: 'CL', to: 'ORCA', type: 'raw', label: '궤도 발사 연료', w: 0.6 },
  { from: 'CL', to: 'LUCH', type: 'raw', label: '달·화성 보급선 연료', w: 0.6 },
  { from: 'CL', to: 'BRGS', type: 'raw', label: '도시 간 물류 차량 연료', w: 0.5 },
  { from: 'CL', to: 'WYLT', type: 'raw', label: '식민지 수송선 연료', w: 0.4 },
  { from: 'CL', to: 'KUAT', type: 'raw', label: '조선소 예인선·시험 비행 연료', w: 0.3 },
  { from: 'CL', to: 'VISK', type: 'raw', label: '건설 장비 연료', w: 0.3 },
  { from: 'CL', to: 'MLTC', type: 'raw', label: '군 병참 연료', w: 0.3 },
  { from: 'CL', to: 'OSCP', type: 'raw', label: '석유화학 원료', w: 0.3 },
  { from: 'STRK', to: 'CL', type: 'substitution', label: '아크 원자로 ↔ 원유', w: 0.4 },
  { from: 'SHRA', to: 'CL', type: 'substitution', label: '마황 전력 ↔ 원유', w: 0.5 },
  { from: 'BIOT', to: 'CL', type: 'substitution', label: 'CHOOH2 연료 ↔ 원유', w: 0.5 },
  { from: 'RDA', to: 'UNO', type: 'raw', label: '판도라 채굴', w: 1 },
  { from: 'CRL', to: 'ARQB', type: 'raw', label: '에너지 무장 연구 재고', w: 0.6 },
  { from: 'CRL', to: 'BALM', type: 'raw', label: '코랄 엔진(봉쇄로 끊김)', w: 0.3 },
  { from: 'SHRA', to: 'MAKO', type: 'raw', label: '마황로 8기', w: 1 },
  { from: 'MAKO', to: 'X:CITY', type: 'raw', label: '미드가르 도시 전력', w: 0.6 },
  { from: 'CHR', to: 'BRGS', type: 'raw', label: '카이랄 중계기·프린터', w: 0.9 },
  { from: 'CHR', to: 'BRAY', type: 'raw', label: '엑소 신경 소재 연구', w: 0.2 },
  { from: 'REG', to: 'DPHI', type: 'raw', label: '달 소재 프린팅', w: 0.8 },
  { from: 'REG', to: 'ANHM', type: 'raw', label: '폰 브라운 공장 소재', w: 0.4 },
  { from: 'GEN', to: 'UMBR', type: 'raw', label: '백신·의약 배양', w: 0.6 },
  { from: 'GEN', to: 'INGT', type: 'raw', label: '복원 유전 물질', w: 0.8 },
  { from: 'GEN', to: 'TYRL', type: 'raw', label: '리플리컨트 세포', w: 0.6 },
  { from: 'BIOT', to: 'GEN', type: 'raw', label: '곡물 바이오매스', w: 0.6 },
  // 부품·소재 공급 (화면용 추가)
  { from: 'STRK', to: 'KUAT', type: 'supplier', label: '함선 아크 동력로', w: 0.4 },
  { from: 'BRAY', to: 'KUAT', type: 'supplier', label: '합성 초전도 코일(시험)', w: 0.2 },
  { from: 'OMNC', to: 'WYLT', type: 'supplier', label: '식민지 건설용 옴닉', w: 0.3 },
  { from: 'OMNC', to: 'DPHI', type: 'supplier', label: '공장 자동화', w: 0.3 },
  { from: 'INGT', to: 'X:REPUBLIC', type: 'gov', label: '카미노 클론 배양 기술', w: 0.6 },
  { from: 'TYRL', to: 'X:REPUBLIC', type: 'gov', label: '클론 리플리컨트 기술', w: 0.5 },
  { from: 'TYRL', to: 'INGT', type: 'jv', label: '카미노 클론 공동 사업', w: 0.6 },
  { from: 'BIOT', to: 'UMBR', type: 'supplier', label: '배양 원료', w: 0.3 },
  { from: 'BIOT', to: 'SHRA', type: 'supplier', label: 'CHOOH2 보조 연료', w: 0.2 },
  { from: 'VISK', to: 'WAYN', type: 'jv', label: '고담 하드라이트 재건', w: 0.4 },
  { from: 'BRGS', to: 'X:FRAGILE', type: 'logistics', label: '해외 연결 원정 운송 위탁', w: 0.5 },
  { from: 'BRGS', to: 'WAYN', type: 'logistics', label: '고담 물류', w: 0.3 },
  { from: 'BRGS', to: 'TRAT', type: 'logistics', label: '구급 물자 배송', w: 0.2 },
  { from: 'ORCA', to: 'WYLT', type: 'logistics', label: '식민지 화물 발사', w: 0.4 },
  { from: 'ARSK', to: 'ARQB', type: 'credit', label: '외곽 산업권 대출', w: 0.3 },
  // 정부·최종 고객
  { from: 'KUAT', to: 'X:NUCA', type: 'gov', label: '연합 함대', w: 0.6 },
  { from: 'KUAT', to: 'X:REPUBLIC', type: 'gov', label: '베너터급 발주', w: 0.7 },
  { from: 'MLTC', to: 'X:NUCA', type: 'gov', label: '연합군 최대 조달', w: 0.9 },
  { from: 'ANHM', to: 'X:NUCA', type: 'gov', label: '기동 병기', w: 0.4 },
  { from: 'ANHM', to: 'X:REPUBLIC', type: 'gov', label: '기동 병기', w: 0.4 },
  { from: 'ANHM', to: 'X:CIS', type: 'gov', label: '분리주의에도 판다(논란)', w: 0.2 },
  { from: 'KANG', to: 'X:NUCA', type: 'gov', label: '유도탄', w: 0.4 },
  { from: 'CYDY', to: 'X:NUCA', type: 'gov', label: '국방 AI', w: 0.5 },
  { from: 'BLKM', to: 'X:NUCA', type: 'gov', label: '연합 특별주·연구 계약', w: 0.6 },
  { from: 'BRGS', to: 'X:NUCA', type: 'gov', label: '연합 51% 보유·카이랄망 운영', w: 0.8 },
  { from: 'BRGS', to: 'X:CITY', type: 'customer', label: '도시 간 통신·물류', w: 0.7 },
  { from: 'STRK', to: 'X:CITY', type: 'customer', label: '아크 전력 구독', w: 0.6 },
  { from: 'WAYN', to: 'X:CITY', type: 'customer', label: '고담 재건', w: 0.5 },
  { from: 'UMBR', to: 'X:CITY', type: 'customer', label: '의약·백신', w: 0.6 },
  { from: 'TRAT', to: 'X:CITY', type: 'customer', label: '구급 회원', w: 0.7 },
  { from: 'ARSK', to: 'X:CITY', type: 'customer', label: '보안·은행', w: 0.5 },
  { from: 'RDA', to: 'X:CIS', type: 'risk_demand', label: '판도라 항로가 외곽 관할을 지난다', w: 0.4 },
  { from: 'LUCH', to: 'X:CIS', type: 'risk_demand', label: '외곽 항로 차단 위험', w: 0.3 },
  // 신규 상장사 (listings/)
  ...LISTINGS.flatMap((l) => l.chiral.links),
];

export const CHAIN: ChainLink[] = [
  ...RELATIONS.map((r) => ({ from: r.from, to: r.to, type: r.type as ChainType, label: REL_LABEL[`${r.from}>${r.to}`] ?? CHAIN_KO[r.type], w: r.w })),
  ...EXTRA,
];
