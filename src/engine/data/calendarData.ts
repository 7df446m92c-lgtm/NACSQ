// 캘린더 일정 자료: 기업 행사(회사마다 여러 개), 정기 주주총회, 연합의회 청문회, 인허가 심사 결과,
// 정부·의회·연합준비은행 일정, 세계관 정례 일정(옴닉 위협 등급·루비콘 봉쇄 심의·화성 발사 창 등).
//
// 현실 참고:
// - 기업 행사: 애플 WWDC·테슬라 AI 데이 같은 신제품 행사, 투자자의 날, 연례 주주총회(대부분 4~6월), 규제 감사 결과.
// - 청문회: 상·하원 위원회가 CEO를 불러 증언을 듣는다 (아이언맨 2의 상원 군사위 청문회처럼).
// - 인허가: FDA 심사 결과 발표일(PDUFA)처럼 날짜가 미리 알려지고 그날 승인·보류가 나온다.
// - 정부: 예산안 제출(2월 첫 월요일), 연준 의장 반기 의회 증언(2·7월), 잭슨홀 심포지엄(8월 말),
//   베이지북(금리 결정 2주 전 수요일), 은행 스트레스 테스트(6월 말), 국방수권법(12월), 회계연도 시한(9월 말), 국채 입찰.
// 결과 문구는 행사 성격(flavor)마다 따로 둔다. 기사에는 사안만 쓴다(주가·증시 전망 금지).

import { LISTINGS, listingTable } from '../listings';
import type { SectorCode } from './companies';

export type Flavor = 'expo' | 'launch' | 'investor' | 'agm' | 'audit' | 'test' | 'report' | 'hearing' | 'review' | 'policy' | 'grade';

export interface FlavorInfo {
  /** 충격 크기 배수 (회사 고유 변동성에 곱한다) */
  sigma: number;
  /** 결과 기울기. 청문회는 나쁜 쪽으로 조금 기운다 */
  bias: number;
  good: string[];
  mid: string[];
  bad: string[];
  /** 결과마다 본문 끝 문장 */
  tail: { good: string[]; mid: string[]; bad: string[] };
}

export const FLAVOR: Record<Flavor, FlavorInfo> = {
  expo: {
    sigma: 1.2,
    bias: 0.1,
    good: ['신제품 대거 공개', '예고 없던 신기술 깜짝 공개', '사전 계약 쏟아져'],
    mid: ['기존 로드맵 재확인', '예상했던 라인업 공개'],
    bad: ['핵심 발표 빠져', '시연 도중 오작동', '출시 일정 연기'],
    tail: {
      good: ['현장에서 체결된 사전 계약만 수십 건이다.', '발표가 끝나자 전시장 부스에 대기 줄이 생겼다.'],
      mid: ['새로 나온 내용은 많지 않았다. 출하 일정은 기존 계획 그대로다.'],
      bad: ['회사는 "다음 분기 안에 다시 보여 주겠다"고 했다.', '현장 시연이 중간에 멈춰 행사가 30분 늦게 끝났다.'],
    },
  },
  launch: {
    sigma: 1,
    bias: 0.05,
    good: ['신모델 공개, 주문 예약 몰려', '성능 수치 예고치 웃돌아'],
    mid: ['신모델 공개', '예정대로 공개'],
    bad: ['공개 모델 사양 축소', '출시 시점 미뤄져'],
    tail: {
      good: ['첫 출하 물량은 이미 예약으로 찼다고 회사가 밝혔다.'],
      mid: ['가격과 출하 일정은 사전에 알려진 그대로다.'],
      bad: ['핵심 부품 수급 문제로 첫 출하가 한 분기 늦어진다.'],
    },
  },
  investor: {
    sigma: 0.9,
    bias: 0,
    good: ['중기 목표 상향', '수주 잔고 공개… 예상 웃돌아', '주주 환원 확대'],
    mid: ['중기 목표 유지', '기존 계획 재확인'],
    bad: ['중기 목표 하향', '설비 투자 축소 발표'],
    tail: {
      good: ['경영진은 3년 매출 목표를 올려 잡았다.'],
      mid: ['경영진은 기존 3년 계획을 그대로 제시했다.'],
      bad: ['경영진은 원가 상승을 이유로 3년 목표를 낮췄다.'],
    },
  },
  agm: {
    sigma: 0.6,
    bias: 0.05,
    good: ['안건 전부 원안 통과·배당 확대', '자사주 소각 안건 통과'],
    mid: ['안건 원안대로 통과', '무난히 마무리'],
    bad: ['이사 선임안 부결', '주주 제안 표 대결 진통', '경영진 보수안 반대표 쏟아져'],
    tail: {
      good: ['참석 주주 대다수가 이사회 안건에 찬성했다.'],
      mid: ['질의응답에서 큰 이견은 나오지 않았다.'],
      bad: ['행동주의 주주와 이사회가 표결을 두고 맞섰다. 회사는 안건을 다시 올리겠다고 했다.'],
    },
  },
  audit: {
    sigma: 0.9,
    bias: 0,
    good: ['감사 무결점 통과', '안전 등급 상향'],
    mid: ['경미한 지적만', '기존 등급 유지'],
    bad: ['중대 결함 지적', '시정 명령', '운영 일부 중단 권고'],
    tail: {
      good: ['감사단은 "지적할 사항이 없다"고 밝혔다.'],
      mid: ['감사단은 경미한 개선 사항 몇 가지만 권고했다.'],
      bad: ['회사는 90일 안에 개선 계획을 내야 한다.'],
    },
  },
  test: {
    sigma: 1.3,
    bias: 0.05,
    good: ['시험 성공', '목표 성능 초과'],
    mid: ['시험 예정대로 진행', '부분 성공'],
    bad: ['시험 중 이상', '시험 중단', '재시험 결정'],
    tail: {
      good: ['시험 책임자는 "모든 지표가 목표를 넘었다"고 말했다.'],
      mid: ['일부 항목은 다음 시험에서 다시 확인한다.'],
      bad: ['원인 분석이 끝날 때까지 후속 시험은 미뤄진다.'],
    },
  },
  report: {
    sigma: 0.8,
    bias: 0,
    good: ['목표 초과 달성', '핵심 지표 사상 최대'],
    mid: ['계획대로 진행', '목표 수준'],
    bad: ['목표 미달', '일정 지연 공식 인정'],
    tail: {
      good: ['회사는 다음 단계 일정을 앞당기겠다고 했다.'],
      mid: ['다음 단계 일정은 그대로다.'],
      bad: ['회사는 다음 단계 일정을 다시 짜겠다고 했다.'],
    },
  },
  hearing: {
    sigma: 1.2,
    bias: -0.25,
    good: ['무난히 넘겨', '의원들 질의 잦아들어', '조사 종결 시사'],
    mid: ['공방 끝 추가 질의서', '결론 없이 마무리'],
    bad: ['의원들 집중 추궁', '위증 논란', '특별 조사 요구 나와', '규제 법안 발의 예고'],
    tail: {
      good: ['위원장은 "추가 청문회는 필요 없어 보인다"고 말했다.'],
      mid: ['위원회는 2주 안에 서면 답변을 내라고 요구했다.'],
      bad: ['위원회는 관련 자료 제출 명령과 함께 후속 청문회를 잡았다.', '일부 의원은 증언 내용이 사실과 다르다며 위증 고발을 검토하겠다고 했다.'],
    },
  },
  review: {
    sigma: 1.4,
    bias: 0.15,
    good: ['승인', '조건 없이 승인'],
    mid: ['조건부 승인', '보완 뒤 승인'],
    bad: ['보류', '반려', '추가 자료 요구로 결정 연기'],
    tail: {
      good: ['승인 효력은 즉시 생긴다.'],
      mid: ['당국은 몇 가지 조건을 붙였다. 이행 여부는 반기마다 점검한다.'],
      bad: ['회사는 보완 자료를 내고 다시 신청하겠다고 밝혔다.'],
    },
  },
  policy: {
    sigma: 1,
    bias: 0,
    good: ['예상보다 확대', '합의 도출'],
    mid: ['예상 수준', '큰 변화 없어'],
    bad: ['예상보다 축소', '합의 불발'],
    tail: { good: [''], mid: [''], bad: [''] },
  },
  grade: {
    sigma: 1,
    bias: 0,
    good: ['등급 하향', '안정 판정'],
    mid: ['등급 유지'],
    bad: ['등급 상향', '경계 강화'],
    tail: { good: [''], mid: [''], bad: [''] },
  },
};

// ── 기업 행사 (회사마다 1~3개, 매년 같은 달 n번째 요일) ──
export interface CompanyEventDef {
  t: string;
  /** 달 (여러 달이면 반복) */
  m: number | number[];
  /** n번째 주, 요일(1=월) */
  n: number;
  w: number;
  f: Flavor;
  title: string;
  detail: string;
  importance?: 1 | 2 | 3;
  /** 결과 문구 직접 지정 (없으면 flavor 문구) */
  good?: string[];
  bad?: string[];
}

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const COMPANY_EVENTS: CompanyEventDef[] = [
  { t: 'STRK', m: 5, n: 2, w: 3, f: 'expo', importance: 3, title: '스타크 엑스포', detail: '토니 스타크가 여는 연례 기술 박람회. 신형 아크 원자로와 수트 라인업, 협력사 전시가 함께 열린다', good: ['토니 스타크 깜짝 등장… 차세대 원자로 공개', '신형 아크 원자로·수트 대거 공개'], bad: ['협력사 전시 수트 오작동', '기대했던 차세대 원자로 빠져'] },
  { t: 'STRK', m: 11, n: 2, w: 2, f: 'audit', title: '연합 원자력청 아크 원자로 정기 안전 점검 결과', detail: '도시에 설치된 아크 원자로 전체를 대상으로 한 연례 점검' },
  { t: 'STRK', m: 9, n: 3, w: 4, f: 'launch', title: '스타크 수트·자동화 신제품 발표', detail: '재난 구조용 수트와 공장 자동화 로봇 신모델' },
  { t: 'WYLT', m: 9, n: 3, w: 2, f: 'investor', title: '유타니 식민지 개척 투자자의 날', detail: '신규 식민지 계약과 대기 정화기 수주 잔고 공개' },
  { t: 'WYLT', m: 3, n: 3, w: 3, f: 'launch', title: '유타니 인조인간 신모델 공개', detail: '"Building Better Worlds" 행사. 비숍 계열 후속 모델 발표' },
  { t: 'WYLT', m: 12, n: 1, w: 4, f: 'report', title: '유타니 연례 식민지 개척 보고', detail: '대기 정화 진척률과 신규 정착민 수' },
  { t: 'KUAT', m: 10, n: 4, w: 4, f: 'expo', title: '쿠앗 조선소 진수식', detail: '연합 함대 신규 함선 진수와 수주 잔고 공개', good: ['신규 함선 진수… 추가 발주 발표'], bad: ['진수 일정 한 척 미뤄져'] },
  { t: 'KUAT', m: 4, n: 2, w: 3, f: 'investor', title: '쿠앗 함대 조달 브리핑', detail: '공화국·연합 함대 발주 계획과 하이퍼드라이브 코일 수급' },
  { t: 'ARSK', m: 3, n: 2, w: 4, f: 'investor', title: '아라사카 그룹 전략 회의', detail: '보안·은행·제조 부문 중기 계획' },
  { t: 'ARSK', m: 8, n: 3, w: 2, f: 'report', title: '아라사카 나이트시티 연례 보안 보고서', detail: '도시 감시망 운영 실적과 사이버 침해 대응 건수' },
  { t: 'RDA', m: 6, n: 2, w: 3, f: 'report', title: 'RDA 판도라 광구 현장 설명회', detail: '채굴 목표와 아바타 프로그램 현황' },
  { t: 'RDA', m: 11, n: 3, w: 3, f: 'audit', title: 'RDA 판도라 환경 영향 연례 평가', detail: '연합 외계 생태 위원회 평가 결과' },
  { t: 'BRAY', m: 11, n: 2, w: 3, f: 'expo', title: '브레이 의식 이식 학회', detail: '엑소 이식 임상과 초전도체 연구 발표' },
  { t: 'BRAY', m: 4, n: 4, w: 2, f: 'report', title: '브레이 유로파 탐사 성과 발표', detail: '딥스톤 연구 구역 탐사 결과' },
  { t: 'ANHM', m: 4, n: 3, w: 2, f: 'expo', title: '애너하임 기동 병기 전시회', detail: '신형 기체 공개와 진영별 수주' },
  { t: 'ANHM', m: 10, n: 2, w: 4, f: 'test', title: '애너하임 폰 브라운 신형 기체 기동 시험', detail: '연합군 참관 시험' },
  { t: 'MLTC', m: 6, n: 4, w: 2, f: 'investor', title: '밀리테크 연합군 조달 브리핑', detail: '연합군 조달 계약 갱신 현황' },
  { t: 'MLTC', m: 11, n: 3, w: 4, f: 'test', title: '밀리테크 신무기 공개 시연', detail: '차기 보병 화기와 AV 수송기 시연' },
  { t: 'UMBR', m: 1, n: 3, w: 3, f: 'investor', title: '엄브렐러 백신 파이프라인 설명회', detail: '신규 백신·치료제 임상 일정 공개' },
  { t: 'UMBR', m: 7, n: 2, w: 3, f: 'audit', title: '라쿤시티 제약 공장 연합 보건청 정기 실사', detail: '제조 품질과 시료 관리 기록 점검' },
  { t: 'SHRA', m: 3, n: 4, w: 2, f: 'investor', title: '신라 전력 배당 정책 발표', detail: '마황 전력 요금과 배당 계획', good: ['배당 증액·특별 배당 발표'], bad: ['배당 동결… 설비 투자 우선'] },
  { t: 'SHRA', m: 9, n: 2, w: 3, f: 'audit', title: '미드가르 마황로 정기 점검 결과', detail: '노후 마황로 안전 등급 재평가' },
  { t: 'CYDY', m: 5, n: 3, w: 2, f: 'expo', title: '사이버다인 개발자 회의', detail: '차세대 신경망 칩과 국방 AI 로드맵' },
  { t: 'CYDY', m: 10, n: 3, w: 3, f: 'test', title: '사이버다인 자율 연산망 안전 시험', detail: '자율기계 안전위원회 참관 시험' },
  { t: 'WAYN', m: 10, n: 2, w: 3, f: 'launch', title: '웨인 응용과학 박람회', detail: '루시우스 폭스가 응용과학부 신기술을 공개한다' },
  { t: 'WAYN', m: 12, n: 2, w: 5, f: 'report', title: '웨인 재단 연례 갈라', detail: '고담 재건 기부 실적 발표. 브루스 웨인 참석 여부가 늘 화제' },
  { t: 'TYRL', m: 8, n: 2, w: 3, f: 'launch', title: '타이렐 넥서스 신모델 공개', detail: '규제 승인 진행 상황 포함' },
  { t: 'TYRL', m: 2, n: 3, w: 4, f: 'audit', title: '연합 리플리컨트 관리청 타이렐 연례 점검', detail: '수명 제한과 기억 이식 기록 점검' },
  { t: 'LUCH', m: 7, n: 3, w: 4, f: 'report', title: '루청 레드 프로미스 진행 보고', detail: '화성 테라포밍 단계별 성과' },
  { t: 'LUCH', m: 1, n: 4, w: 3, f: 'report', title: '루청 호라이즌 달 기지 확장 보고', detail: '거주 모듈 증설과 연구 성과' },
  { t: 'BIOT', m: 8, n: 4, w: 2, f: 'report', title: '바이오테크니카 수확기 전망', detail: '유전자 곡물 수확량과 CHOOH2 연료 판매' },
  { t: 'BIOT', m: 3, n: 2, w: 3, f: 'report', title: '바이오테크니카 파종기 종자 판매 보고', detail: '그레인 벨트 종자 계약 면적' },
  { t: 'ARQB', m: 2, n: 3, w: 3, f: 'report', title: '아르카부스 코랄 연구 발표', detail: '코랄 에너지 무장 시험 결과' },
  { t: 'ARQB', m: 9, n: 2, w: 2, f: 'test', title: '아르카부스 신형 AC 실전 시험', detail: 'V.I 부대 탑승 시험' },
  { t: 'ORCA', m: 9, n: 2, w: 4, f: 'report', title: '오르카 궤도 엘리베이터 운영 보고', detail: '하역 물량과 증설 일정' },
  { t: 'ORCA', m: 3, n: 4, w: 3, f: 'report', title: '오르카 2호 엘리베이터 진척 보고', detail: '케이블 소재 계약과 착공 일정', bad: ['착공 일정 또 미뤄져', '목표 미달'] },
  { t: 'BALM', m: 5, n: 4, w: 3, f: 'launch', title: '발람 중장갑 AC 공개', detail: '실탄 무장 라인 개편' },
  { t: 'VISK', m: 10, n: 2, w: 2, f: 'investor', title: '비슈카르 계획도시 수주 설명회', detail: '하드라이트 건축 신규 도시 계약' },
  { t: 'VISK', m: 4, n: 3, w: 4, f: 'audit', title: '하드라이트 구조물 연합 안전 인증 갱신', detail: '연합 재건본부 건축 안전 심사' },
  { t: 'OMNC', m: [6, 12], n: 1, w: 3, f: 'audit', title: '옴니카 감독신탁 정기 보고', detail: '옴닉 자동화 라인 재가동률과 안전 점검 결과' },
  { t: 'BRGS', m: 2, n: 4, w: 4, f: 'investor', title: '브리지스 카이랄 네트워크 확장 발표', detail: '신규 연결 도시와 물류 요금' },
  { t: 'BRGS', m: 8, n: 2, w: 3, f: 'report', title: '브리지스 카이랄망 연례 운영 보고', detail: '배송 건수와 장애 시간, 연결 도시 수' },
  { t: 'KANG', m: 4, n: 4, w: 3, f: 'test', title: '캉타오 스마트 무기 시연', detail: '유도탄 신모델 시험 사격' },
  { t: 'DPHI', m: 3, n: 3, w: 3, f: 'expo', title: '델파이 달 소재 프린팅 데이', detail: 'M4 워커 양산 계획' },
  { t: 'DPHI', m: 9, n: 4, w: 2, f: 'launch', title: '델파이 M4 워커 신형 출하식', detail: '토비아스 렌 CEO가 짧게 발표한다' },
  { t: 'VSKA', m: 7, n: 2, w: 2, f: 'test', title: '볼스카야 스뱌토고르 시험 비행', detail: '방어 기체 납품 일정' },
  { t: 'OSCP', m: 10, n: 3, w: 4, f: 'agm', title: '오스코프 연례 주주총회', detail: '지배주주 안건 표결. 매년 잡음이 많다' },
  { t: 'OSCP', m: 5, n: 2, w: 4, f: 'expo', title: '오스코프 과학 박람회', detail: '재생 의학과 강화 소재 연구 공개' },
  { t: 'BLKM', m: 11, n: 3, w: 2, f: 'test', title: '블랙메사 공개 실험의 날', detail: '이론·응용 물리 실험 결과 발표' },
  { t: 'TRAT', m: 6, n: 3, w: 4, f: 'report', title: '트라우마팀 회원 실적 발표회', detail: '플래티넘 회원 수와 출동 성공률' },
  { t: 'APTS', m: 8, n: 3, w: 4, f: 'test', title: '애퍼처 신제품 시연회', detail: '포털 장치 신모델 공개. 안전성 논란 단골' },
  { t: 'INGT', m: 7, n: 4, w: 3, f: 'launch', title: 'InGen 복원 프로젝트 공개', detail: '멸종 생물 복원 신규 종 발표' },
  { t: 'INGT', m: 2, n: 2, w: 3, f: 'audit', title: '이슬라 누블라 시설 연례 안전 점검', detail: '울타리·경비 체계·격리 구역 점검' },
  { t: 'HELX', m: 9, n: 4, w: 2, f: 'audit', title: '헬릭스 격리 시설 보안 감사 발표', detail: '연합 감사 결과 공개' },
  { t: 'HELX', m: 3, n: 2, w: 3, f: 'report', title: '헬릭스 연례 위협 평가 보고서', detail: '격리 시설 침입 시도와 위험 AI 동향' },
  { t: 'HELX', m: [6, 12], n: 3, w: 4, f: 'audit', title: '아누비스 격리 장치 정기 점검', detail: '기자 고원 격리 시설 전원·통신 차단 장치 점검' },
  // ── 월간 운영 실적·분기 인도량 (현실의 월간 판매 실적·분기 인도량 발표처럼) ──
  { t: 'BRGS', m: ALL, n: 1, w: 3, f: 'report', title: '브리지스 월간 배송 실적', detail: '카이랄망 배송 건수와 정시 도착률' },
  { t: 'ORCA', m: ALL, n: 2, w: 1, f: 'report', title: '오르카 월간 궤도 하역량', detail: 'UNO 컨테이너 처리량과 승강 운행 횟수' },
  { t: 'SHRA', m: ALL, n: 2, w: 3, f: 'report', title: '신라 월간 마황 발전량', detail: '미드가르 마황로 발전량과 가동률' },
  { t: 'RDA', m: ALL, n: 3, w: 1, f: 'report', title: 'RDA 월간 언옵테늄 출하량', detail: '판도라 광구 출하 톤수' },
  { t: 'TRAT', m: ALL, n: 1, w: 2, f: 'report', title: '트라우마팀 월간 회원 수', detail: '플래티넘·골드 회원 수와 평균 출동 시간' },
  { t: 'KUAT', m: [1, 4, 7, 10], n: 1, w: 3, f: 'report', title: '쿠앗 분기 함선 인도량', detail: '지난 분기 인도한 함선 수와 수주 잔고' },
  { t: 'ANHM', m: [1, 4, 7, 10], n: 1, w: 4, f: 'report', title: '애너하임 분기 기체 인도량', detail: '진영별 기동 병기 인도 대수' },
  { t: 'DPHI', m: [1, 4, 7, 10], n: 1, w: 5, f: 'report', title: '델파이 분기 M4 워커 출하량', detail: '지난 분기 M4 워커 출하 대수' },
  // 신규 상장사 (listings/)
  ...LISTINGS.flatMap((l) => l.events.map((e) => ({ ...e, t: l.company.ticker }))),
];

/** 정기 주주총회를 따로 정한 회사 (나머지는 4~6월 중 회사마다 정해진 날) */
export const AGM_CUSTOM = new Set(['OSCP']);

// ── 연합의회 청문회 (회사마다 불려 갈 만한 사안. w는 불려 갈 가능성) ──
export interface HearingDef {
  committee: string;
  topic: string;
  w: number;
}

export const HEARINGS: Record<string, HearingDef> = {
  STRK: { committee: '군사위원회', topic: '수트 기술 정부 이전 요구와 아크 원자로 무기화 논란', w: 1 },
  WYLT: { committee: '외계 생물 안전위원회', topic: 'LV-426 사건 은폐 의혹과 식민지 안전', w: 1.2 },
  KUAT: { committee: '국방위원회', topic: '함대 조달 원가 과다 청구 의혹', w: 0.6 },
  ARSK: { committee: '금융위원회', topic: '아라사카 은행 자금 흐름과 가문 지배구조', w: 1 },
  RDA: { committee: '외계 생태위원회', topic: '판도라 원주민 충돌과 채굴 확장', w: 1.2 },
  BRAY: { committee: '과학기술위원회', topic: '엑소 의식 이식 윤리 문제', w: 0.8 },
  ANHM: { committee: '국방위원회', topic: '적대 진영 양쪽 납품 의혹', w: 1 },
  MLTC: { committee: '국방위원회', topic: '조달 사업 로비 의혹', w: 0.8 },
  UMBR: { committee: '보건위원회', topic: '아크레이 산지 연구소 생물 시료 관리', w: 1.4 },
  SHRA: { committee: '에너지위원회', topic: '마황 전력 독점과 요금 인상', w: 0.9 },
  CYDY: { committee: '과학기술위원회', topic: '자율 연산망 통제 장치와 국방 AI 위험', w: 1.3 },
  WAYN: { committee: '도시재건위원회', topic: '고담 재건 예산 집행', w: 0.4 },
  TYRL: { committee: '리플리컨트 관리위원회', topic: '넥서스 수명 제한 준수와 탈주 사건', w: 1.1 },
  LUCH: { committee: '우주위원회', topic: '호라이즌 달 기지 안전 관리', w: 0.6 },
  BIOT: { committee: '농업위원회', topic: '종자 독점과 유전자 곡물 병해', w: 0.7 },
  ARQB: { committee: '국방위원회', topic: '강화 인간 수술과 루비콘 코랄 연구', w: 0.8 },
  ORCA: { committee: '교통위원회', topic: '2호 궤도 엘리베이터 지연과 안전', w: 0.7 },
  BALM: { committee: '국방위원회', topic: '용병 부대 계약 관행', w: 0.3 },
  VISK: { committee: '도시재건위원회', topic: '계획도시 재개발 강제 이주', w: 0.6 },
  OMNC: { committee: '자율기계 안전위원회', topic: '감독신탁 조기 해제 요구', w: 1 },
  BRGS: { committee: '교통위원회', topic: '카이랄망 장애와 정부 지분 운영', w: 0.6 },
  KANG: { committee: '외교위원회', topic: '유도탄 수출과 제재 회피 의혹', w: 0.8 },
  DPHI: { committee: '우주위원회', topic: '달 현장 노동 안전', w: 0.3 },
  VSKA: { committee: '외교위원회', topic: '블록 간 방산 수출', w: 0.4 },
  OSCP: { committee: '보건위원회', topic: '강화 약물 시험 강행 의혹', w: 1 },
  BLKM: { committee: '과학기술위원회', topic: '고에너지 공명 실험 안전', w: 1 },
  TRAT: { committee: '보건위원회', topic: '비회원 응급 환자 방치 논란', w: 0.6 },
  APTS: { committee: '과학기술위원회', topic: '시험 참가자 실종과 관리 AI 통제', w: 1.1 },
  INGT: { committee: '생물안전위원회', topic: '복원 생물 탈출 사고', w: 1 },
  HELX: { committee: '안보위원회', topic: '아누비스 격리 시설 방호 체계', w: 0.8 },
  // 신규 상장사 (listings/)
  ...listingTable((l) => l.hearing),
};

// ── 인허가 심사 결과 (날짜가 미리 공개되는 결정) ──
export interface ReviewDef {
  body: string;
  what: string;
  w: number;
}

export const REVIEWS: Record<string, ReviewDef> = {
  STRK: { body: '연합 원자력청', what: '차세대 아크 원자로 형식 승인', w: 1 },
  WYLT: { body: '식민지 개척청', what: '신규 식민지 개척 면허', w: 0.8 },
  ARSK: { body: '연합 금융감독청', what: '아라사카 은행 자본 규제 심사', w: 0.6 },
  RDA: { body: '연합 외계 생태위원회', what: '판도라 신규 광구 채굴권', w: 1 },
  BRAY: { body: '연합 보건청', what: '엑소 의식 이식 확대 임상 승인', w: 0.8 },
  UMBR: { body: '연합 보건청', what: '신약 판매 허가', w: 1.4 },
  SHRA: { body: '연합 에너지청', what: '마황 전력 요금 인상안', w: 0.8 },
  CYDY: { body: '자율기계 안전위원회', what: '국방 연산망 실전 배치 승인', w: 1 },
  TYRL: { body: '연합 리플리컨트 관리청', what: '넥서스 신모델 판매 승인', w: 1.2 },
  LUCH: { body: '연합 우주청', what: '화성 장기 거주 허가', w: 0.8 },
  BIOT: { body: '연합 농업청', what: '신품종 유전자 곡물 승인', w: 0.8 },
  ORCA: { body: '연합 교통청', what: '2호 궤도 엘리베이터 건설 허가', w: 0.9 },
  VISK: { body: '연합 재건본부', what: '하드라이트 고층 건축 기준 인증', w: 0.6 },
  OMNC: { body: '감독신탁', what: '옴닉 신규 생산 라인 승인', w: 1 },
  BRGS: { body: '연합 교통청', what: '카이랄망 요금 조정안', w: 0.5 },
  KANG: { body: '연합 수출통제청', what: '유도탄 수출 허가', w: 0.9 },
  OSCP: { body: '연합 보건청', what: '재생 치료제 판매 허가', w: 1 },
  TRAT: { body: '나이트시티 의료청', what: '무장 구급 면허 갱신', w: 0.5 },
  APTS: { body: '연합 안전청', what: '포털 장치 민간 사용 인증', w: 1 },
  INGT: { body: '연합 생물안전청', what: '복원 생물 공원 재개장 허가', w: 1 },
  HELX: { body: '연합 안보청', what: '격리 시설 운영 인증 갱신', w: 0.8 },
  // 신규 상장사 (listings/)
  ...listingTable((l) => l.review),
};

// ── 정부·의회·연합준비은행, 세계관 정례 일정 ──
export interface CivicDef {
  key: string;
  kind: 'gov' | 'world';
  /** 열리는 달 (없으면 매달) */
  months?: number[];
  /** n번째(-1 = 마지막) 요일 */
  n: number;
  w: number;
  /** 뉴욕 시각 (분) */
  min: number;
  title: string;
  detail: string;
  source: string;
  f: Flavor;
  importance: 1 | 2 | 3;
  /** 좋은 결과일 때 종목·업종별 부호와 무게 (나쁜 결과는 반대) */
  tickers?: Record<string, number>;
  sectors?: Partial<Record<SectorCode, number>>;
  /** 시장 전체 무게 */
  market?: number;
  /** 국채 금리 (좋은 결과 = 금리 하락 쪽) */
  yields?: number;
  good: string[];
  mid: string[];
  bad: string[];
  body: { good: string; mid: string; bad: string };
}

export const CIVIC: CivicDef[] = [
  {
    key: 'budget', kind: 'gov', months: [2], n: 1, w: 1, min: 11 * 60, importance: 3, f: 'policy',
    title: '연합 정부 예산안 의회 제출', detail: '다음 회계연도 재건·국방·과학 예산 윤곽', source: '연합 예산처',
    sectors: { CIV: 1, DEF: 0.8, LAB: 0.5 }, market: 0.3,
    good: ['재건·국방 예산 증액', '과학 예산 크게 늘어'], mid: ['예산 총액 전년 수준'], bad: ['재건 예산 삭감', '국방 예산 동결'],
    body: { good: '재건 예산과 국방 예산이 함께 늘었다. 연합의회 심의는 다음 달 시작된다.', mid: '총액은 지난해와 비슷하다. 항목별 조정만 있었다.', bad: '재정 적자를 줄이려 재건 사업 일부를 미뤘다. 의회 심의에서 다시 조정될 수 있다.' },
  },
  {
    key: 'testify', kind: 'gov', months: [2, 7], n: 2, w: 2, min: 10 * 60, importance: 3, f: 'policy',
    title: '연합준비은행 의장 의회 반기 증언', detail: '통화정책 보고서 제출과 상원 은행위 질의응답', source: '연합준비은행',
    market: 1, yields: 1,
    good: ['"완화 여지 있다"', '물가 둔화 자신감'], mid: ['"지표 보며 판단"'], bad: ['"긴축 더 길게"', '물가 경계 발언'],
    body: { good: '의장은 물가가 목표에 가까워지고 있다며 정책 완화 여지를 언급했다.', mid: '의장은 앞으로의 지표를 보고 판단하겠다는 기존 입장을 되풀이했다.', bad: '의장은 물가 압력이 아직 크다며 긴축을 더 오래 유지할 수 있다고 말했다.' },
  },
  {
    key: 'symposium', kind: 'gov', months: [8], n: 4, w: 5, min: 10 * 60, importance: 3, f: 'policy',
    title: '캐피털 노트 경제 심포지엄 의장 연설', detail: '연합준비은행 연례 심포지엄. 하반기 통화정책 방향을 가늠하는 자리', source: '연합준비은행',
    market: 1.3, yields: 1.2,
    good: ['"정책 전환 시점 다가와"'], mid: ['"서두르지 않겠다"'], bad: ['"고통 감수해야"', '매파 기조 재확인'],
    body: { good: '의장은 연설에서 정책 전환 시점이 다가오고 있다고 말했다.', mid: '의장은 결론을 서두르지 않겠다며 구체적 일정은 말하지 않았다.', bad: '의장은 물가를 잡으려면 가계와 기업이 고통을 감수해야 한다고 말했다.' },
  },
  {
    key: 'stress', kind: 'gov', months: [6], n: 4, w: 3, min: 16 * 60 + 30, importance: 2, f: 'audit',
    title: '연합 은행 스트레스 테스트 결과', detail: '대형 금융사 자본 건전성 평가. 아라사카 은행 부문 포함', source: '연합준비은행',
    tickers: { ARSK: 1.4 }, market: 0.15,
    good: ['전 금융사 통과'], mid: ['일부 보완 요구'], bad: ['아라사카 은행 자본 보완 명령'],
    body: { good: '심각한 경기 침체 시나리오에서도 모든 대형 금융사가 최소 자본 기준을 넘었다.', mid: '대부분 통과했지만 일부 금융사에 자본 계획 보완을 요구했다.', bad: '아라사카 은행 부문은 위기 시나리오에서 자본 기준에 못 미쳤다. 배당과 자사주 매입이 제한된다.' },
  },
  {
    key: 'ndaa', kind: 'gov', months: [12], n: 2, w: 4, min: 15 * 60, importance: 2, f: 'policy',
    title: '연합 국방수권법 의회 표결', detail: '다음 해 연합군 조달·함대 예산의 상한을 정한다', source: '연합의회',
    sectors: { DEF: 1.2 }, tickers: { KUAT: 0.8, VSKA: 0.4 },
    good: ['증액안 통과'], mid: ['원안 통과'], bad: ['감액 수정안 통과', '표결 연기'],
    body: { good: '함대 증강과 차기 지상 장비 사업 예산이 원안보다 늘어난 채 통과됐다.', mid: '정부 원안대로 통과됐다.', bad: '야당 수정안이 받아들여져 일부 조달 사업 예산이 깎였다.' },
  },
  {
    key: 'fiscal', kind: 'gov', months: [9], n: -1, w: 4, min: 20 * 60, importance: 3, f: 'policy',
    title: '연합 회계연도 예산 시한', detail: '시한까지 예산안이 통과되지 않으면 연합 정부 일부 업무가 멈춘다', source: '연합의회',
    market: 1, sectors: { CIV: 0.6, DEF: 0.6 },
    good: ['시한 전 합의… 정부 업무 정상'], mid: ['임시 예산으로 한 달 연장'], bad: ['합의 불발… 정부 일부 업무 중단'],
    body: { good: '여야가 시한 몇 시간 전 예산안에 합의했다.', mid: '본예산 대신 한 달짜리 임시 예산안이 통과됐다. 협상은 계속된다.', bad: '예산안이 통과되지 못해 연합 정부 일부 기관이 문을 닫는다. 재건 현장 공무원 일부가 무급 휴직에 들어간다.' },
  },
  {
    key: 'auction', kind: 'gov', n: 2, w: 3, min: 13 * 60, importance: 1, f: 'policy',
    title: '연합 국채 10년물 입찰', detail: '월간 정기 입찰. 수요가 약하면 장기 금리가 오른다', source: '연합 재무청',
    yields: 0.5, market: 0.15,
    good: ['수요 탄탄'], mid: ['무난한 결과'], bad: ['수요 부진'],
    body: { good: '응찰률이 평균을 웃돌았다. 낙찰 금리는 입찰 전 시장 금리보다 낮게 나왔다.', mid: '응찰률과 낙찰 금리가 평소 수준이었다.', bad: '응찰률이 평균을 밑돌았다. 낙찰 금리는 입찰 전 시장 금리보다 높게 나왔다.' },
  },
  {
    key: 'rebal', kind: 'gov', months: [3, 6, 9, 12], n: 1, w: 5, min: 17 * 60, importance: 1, f: 'policy',
    title: 'NACSQ 지수 정기변경 발표', detail: '분기 지수 비중 조정 명단 발표. 실제 반영은 선물 만기일 장 마감', source: 'NACSQ',
    good: ['비중 확대 종목 다수'], mid: ['소폭 조정'], bad: ['비중 축소 종목 다수'],
    body: { good: '시가총액이 크게 늘어난 종목들의 지수 비중이 올라간다.', mid: '비중 변화가 큰 종목은 없다.', bad: '시가총액이 줄어든 종목들의 지수 비중이 내려간다.' },
  },
  // ── 세계관 정례 일정 ──
  {
    key: 'omnic', kind: 'world', n: 1, w: 4, min: 11 * 60, importance: 2, f: 'grade',
    title: '자율기계 안전위원회 옴닉 위협 등급 발표', detail: '월간 옴닉 위협 등급 갱신. 옴니움 잔존 시설 감시 결과 포함', source: '자율기계 안전위원회',
    tickers: { OMNC: 1.2, CYDY: 0.4, VSKA: -0.6, HELX: -0.4 },
    good: ['한 단계 하향'], mid: ['유지'], bad: ['한 단계 상향'],
    body: { good: '옴니움 잔존 시설에서 이상 신호가 줄어 등급을 낮췄다.', mid: '지난달과 같은 등급을 유지했다.', bad: '잔존 시설 한 곳에서 미확인 통신이 잡혀 등급을 올렸다. 방어 기체 대기 태세가 강화된다.' },
  },
  {
    key: 'rebuild', kind: 'world', n: 3, w: 2, min: 10 * 60, importance: 2, f: 'report',
    title: '연합 재건본부 월간 재건 지수 발표', detail: '노트 시티 착공·기반 시설 복구 실적', source: '연합 재건본부',
    sectors: { CIV: 1 }, tickers: { STRK: 0.3 },
    good: ['예상 상회'], mid: ['예상 수준'], bad: ['예상 하회'],
    body: { good: '신규 착공과 기반 시설 복구 실적이 예상보다 많았다.', mid: '착공과 복구 실적이 예상과 비슷했다.', bad: '자재 수급 차질로 착공이 예상보다 적었다.' },
  },
  {
    key: 'rubicon', kind: 'world', months: [2, 5, 8, 11], n: 2, w: 4, min: 12 * 60, importance: 2, f: 'review',
    title: '행성봉쇄기구 루비콘 봉쇄 정례 심의', detail: '루비콘 3 봉쇄 유지 여부와 코랄 조사단 출입 범위 결정', source: '행성봉쇄기구',
    tickers: { ARQB: 1.4, BALM: 0.6 },
    good: ['조사단 출입 범위 확대'], mid: ['봉쇄 유지'], bad: ['봉쇄 강화… 출입 전면 금지'],
    body: { good: '코랄 조사단의 궤도 출입 범위가 넓어진다. 봉쇄 자체는 유지된다.', mid: '현재 봉쇄 조건을 그대로 유지하기로 했다.', bad: '최근 궤도 교전을 이유로 조사단 출입까지 막았다.' },
  },
  {
    key: 'aihearing', kind: 'world', months: [3, 6, 9, 12], n: 1, w: 2, min: 14 * 60, importance: 2, f: 'review',
    title: '자율기계 안전위원회 정례 공청회', detail: 'AI·로봇·리플리컨트 규제 방향을 듣는 분기 공청회', source: '자율기계 안전위원회',
    tickers: { CYDY: 1, OMNC: 0.8, TYRL: 0.6, APTS: 0.5, BRAY: 0.4 },
    good: ['인증 절차 간소화 논의'], mid: ['기존 규제 유지'], bad: ['규제 강화안 공개'],
    body: { good: '위원들은 AI 제품 인증 기간을 줄이는 방안을 논의했다.', mid: '규제 방향에 큰 변화는 없었다.', bad: '자율 판단 기능을 가진 기계에 사전 허가제를 도입하는 안이 공개됐다.' },
  },
  {
    key: 'quarantine', kind: 'world', months: [4, 10], n: 3, w: 3, min: 11 * 60, importance: 2, f: 'grade',
    title: '연합 보건청 격리 등급 정례 심사', detail: '생물 재난 대비 격리 등급 반기 재평가', source: '연합 보건청',
    sectors: { BIO: 0.7 }, tickers: { HELX: -0.8, UMBR: 0.3 },
    good: ['한 단계 하향'], mid: ['유지'], bad: ['한 단계 상향'],
    body: { good: '생물 재난 위험이 줄었다고 보고 격리 등급을 낮췄다. 연구 시설 출입 절차가 완화된다.', mid: '격리 등급을 그대로 유지했다.', bad: '격리 등급을 올렸다. 연구 시설 방호 기준과 출입 절차가 강화된다.' },
  },
  {
    key: 'bladerunner', kind: 'world', months: [1, 7], n: 2, w: 4, min: 13 * 60, importance: 2, f: 'grade',
    title: 'LAPD 블레이드 러너 부서 반기 단속 통계', detail: '무등록 리플리컨트 적발·퇴역 건수 발표', source: 'LAPD',
    tickers: { TYRL: 1.2 },
    good: ['적발 건수 감소'], mid: ['적발 건수 평년 수준'], bad: ['적발 건수 급증'],
    body: { good: '무등록 리플리컨트 적발이 지난 반기보다 줄었다.', mid: '적발 건수가 평년과 비슷했다.', bad: '외곽 개척지에서 넘어온 무등록 리플리컨트 적발이 크게 늘었다. 단속 인력이 증원된다.' },
  },
  {
    key: 'chiralcheck', kind: 'world', months: [2, 4, 6, 8, 10, 12], n: 3, w: 6, min: 9 * 60, importance: 2, f: 'audit',
    title: '카이랄망 정기 점검', detail: '브리지스가 대륙 카이랄망 노선을 나눠 멈추고 점검한다', source: '브리지스',
    tickers: { BRGS: 1 },
    good: ['예정보다 일찍 끝나'], mid: ['예정대로 끝나'], bad: ['점검 중 노선 장애… 재개 늦어져'],
    body: { good: '점검이 예정보다 3시간 일찍 끝났다.', mid: '점검이 예정대로 끝나 배송이 재개됐다.', bad: '점검 중 동부 노선 연결 장치 고장이 발견돼 재개가 하루 늦어진다.' },
  },
  {
    key: 'elevator', kind: 'world', months: [3, 6, 9, 12], n: 4, w: 6, min: 9 * 60, importance: 2, f: 'audit',
    title: '오르카 궤도 엘리베이터 정기 점검', detail: '분기 케이블·승강체 점검. 점검 중 화물 운송이 멈춘다', source: '오르카 에어로스페이스',
    tickers: { ORCA: 1, RDA: 0.3 },
    good: ['점검 무사 완료'], mid: ['예정대로 완료'], bad: ['케이블 손상 발견… 운행 재개 연기'],
    body: { good: '케이블과 승강체에서 이상이 발견되지 않았다.', mid: '점검이 예정대로 끝나 운행이 재개됐다.', bad: '케이블 일부 구간에서 미세 손상이 나와 보강 작업이 이어진다. UNO 하역이 며칠 밀린다.' },
  },
];

/** 화성 발사 창 (약 26개월마다. 현실의 지구-화성 최적 발사 시기에 맞춤) [열림, 닫힘] */
export const MARS_WINDOWS: [string, string][] = [
  ['2024-09-02', '2024-10-28'],
  ['2026-11-02', '2026-12-28'],
  ['2028-12-04', '2029-01-29'],
  ['2031-01-20', '2031-03-17'],
  ['2033-03-28', '2033-05-23'],
  ['2035-05-07', '2035-07-02'],
];
