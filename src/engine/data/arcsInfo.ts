// 매크로 탭에 띄우는 세계관 장기 사건(아크) 설명. 출처: 세계관 기획서 V5 8장.
// RE26 시작 상태 [확정]: 판도라 분쟁·클론 전쟁·와칸다 왕위 계승이 전조, 나머지는 휴면.
// 세 아크 모두 엔진이 단계를 실제로 진행시킨다 (판도라: arcs.ts, 클론 전쟁·와칸다: sideArcs.ts).

import type { ArcStage } from '../types';

export interface ArcImpact {
  t: string;
  dir: 1 | -1;
  why: string;
}

export interface ArcInfo {
  key: string;
  name: string;
  /** 한 줄 요약 */
  summary: string;
  /** 단계별 지금 벌어지는 일 */
  stageText: Partial<Record<ArcStage, string>>;
  /** 결말 갈래 (이름만) */
  endings: string[];
  /** 크게 움직이는 종목 (확산·정점 기준) */
  impacts: ArcImpact[];
  /** 원자재 영향 한 줄 */
  commodity: string;
  /** 관련 뉴스 찾기 */
  re: RegExp;
}

export const ACTIVE_ARCS: ArcInfo[] = [
  {
    key: 'pandora',
    name: '판도라 분쟁',
    summary: 'UNO 유일한 산지 판도라에서 RDA와 나비족이 홈트리 아래 최대 광상을 두고 맞선다.',
    stageText: {
      휴면: '지난 분쟁이 정리된 뒤 조용한 시기. 채굴은 평소대로 돌아간다.',
      전조: '홈트리 광상 탐사 보고, 아바타 프로그램 예산 삭감, 나비족 시위가 이어지고 있다.',
      발화: '헬스 게이트 진입로가 습격당했고 셀프리지가 강제 이주 명령을 냈다.',
      확산: '충돌이 번지며 채굴 중단이 반복된다. 부족 연합과 설리 이탈 보도가 나온다.',
      정점: '영혼의 나무를 둘러싼 결전. UNO 가격이 하루에도 크게 흔들린다.',
      결말: '분쟁이 마무리되고 있다. 결말에 따라 UNO 공급과 RDA 사업이 영구히 바뀐다.',
    },
    endings: ['나비족 승리 (RDA 철수)', 'RDA 강행', '공동 관리 협정'],
    impacts: [
      { t: 'RDA', dir: -1, why: '유일한 사업장 리스크' },
      { t: 'BRAY', dir: 1, why: '합성 초전도체가 유일한 대안' },
      { t: 'KUAT', dir: -1, why: '하이퍼드라이브 코일 원가' },
      { t: 'ORCA', dir: -1, why: '엘리베이터 케이블 증설 중단' },
      { t: 'CYDY', dir: -1, why: '신경망 칩 원가' },
      { t: 'MLTC', dir: 1, why: 'RDA 보안 계약' },
      { t: 'STRK', dir: 1, why: '아크 원자로는 UNO 의존 낮음' },
    ],
    commodity: 'UNO 전조 +5~15%, 발화 +20%, 확산 +40%, 정점 일시 +80%',
    re: /판도라|헬스 게이트|나비족|홈트리|셀프리지|쿼리치|아바타 프로그램|화물선|언옵테늄/,
  },
  {
    key: 'clone',
    name: '클론 전쟁',
    summary: '행성간 공화국(NUCA와 동맹국)과 외곽 개척지의 독립 성계 연합이 맞선다. RE24 "독립 성계 선언" 초안 유출부터 전조가 이어지고 있다.',
    stageText: {
      전조: '개척지 대표들의 탈퇴 움직임, 드로이드 공장 위성 사진, 카미노 비밀 발주설이 돌고 있다.',
      발화: '지오노시스 전투. 공화국 클론 군단이 처음 투입됐다.',
      확산: '외곽 항로 봉쇄, 공화국 전시 예산, 베너터급 대량 발주.',
      정점: '외곽 포위전과 지구 궤도 위협.',
      결말: '전쟁이 끝나고 있다. 결말에 따라 군비·외곽 항로·VIB/UNO 흐름이 바뀐다.',
      휴면: '전쟁이 끝난 뒤 조용한 시기. 외곽 개척지는 새 질서에 적응 중이다.',
    },
    endings: ['제국 선포', '휴전', '분리 독립'],
    impacts: [
      { t: 'KUAT', dir: 1, why: '베너터급·어클레메이터급 대량 수주' },
      { t: 'ANHM', dir: 1, why: '기동 병기·전자 부품' },
      { t: 'MLTC', dir: 1, why: '지상군 장비' },
      { t: 'TYRL', dir: 1, why: '클론 배양 기술 라이선스' },
      { t: 'INGT', dir: 1, why: '배양 설비' },
      { t: 'OMNC', dir: -1, why: '드로이드 군대가 옴닉 공포 자극' },
      { t: 'LUCH', dir: -1, why: '달·화성 기지가 후방 표적' },
      { t: 'BRGS', dir: -1, why: '외곽 물류망 단절' },
    ],
    commodity: 'VIB 전조 +5%·UNO +10%, 확산이면 VIB +40%·UNO +60%',
    re: /클론|분리주의|독립 성계|외곽 성계|드로이드|카미노|베너터|지오노시스|공화국|외곽 항로|두쿠/,
  },
  {
    key: 'wakanda',
    name: '와칸다 왕위 계승',
    summary: 'VIB 수출 정책을 쥔 슈리 여왕에게 도전자가 나타날 조짐이 있다. 계승 결과에 따라 수출이 확 열리거나 닫힌다.',
    stageText: {
      전조: '자바리 부족 음바쿠를 비롯한 왕실 안팎의 도전 움직임과 수출청 회의를 앞둔 정책 변화설이 오르내린다.',
      발화: '도전자가 공개적으로 왕위를 요구했다. 수출 쿼터가 흔들린다.',
      확산: '수출 정책이 급변하는 중. 개방 확대냐 봉쇄냐에 따라 VIB가 크게 움직인다.',
      정점: '왕위 결투. 결과가 곧 VIB 공급 정책이 된다.',
      결말: '새 왕위가 정해졌다. 수출 정책이 바뀌며 VIB 기준가가 새로 잡힌다.',
      휴면: '왕위가 안정된 시기. 수출청 정례 회의만 돌아간다.',
    },
    endings: ['수출 개방 확대', '수출 봉쇄'],
    impacts: [
      { t: 'STRK', dir: -1, why: '비브라늄 하우징 원가' },
      { t: 'MLTC', dir: -1, why: 'VIB 장갑 원가' },
      { t: 'VSKA', dir: -1, why: 'VIB 장갑 원가' },
      { t: 'KUAT', dir: -1, why: '선체 소재 원가' },
    ],
    commodity: 'VIB ±60% (개방이면 하락, 봉쇄면 급등)',
    re: /와칸다|수출청|슈리|음바쿠|자바리|왕위|전사 폭포|비브라늄 수출/,
  },
];

/** 휴면 중인 아크 (아직 조짐 없음) */
export const DORMANT_ARCS: { name: string; hint: string; tickers: string[] }[] = [
  { name: '루비콘 귀환과 코랄 전쟁', hint: '루비콘 3에서 코랄이 다시 감지되면 아르카부스·발람이 몰려든다', tickers: ['ARQB', 'BALM'] },
  { name: '라쿤시티 사태', hint: '아크레이 은폐가 깨지면 엄브렐러 특허장 도시에 재앙이 온다', tickers: ['UMBR', 'HELX'] },
  { name: '2차 옴닉 사태', hint: '옴니움 가동률이 오르는 가운데 널 섹터가 등장할 수 있다', tickers: ['OMNC', 'VSKA'] },
  { name: '아라사카 계승', hint: '아라사카 가문 후계 다툼과 밀리테크와의 4차 기업전쟁', tickers: ['ARSK', 'MLTC'] },
  { name: '마황과 아발란치', hint: '마황로 폭파 테러, 행성 생명력 고갈 보고', tickers: ['SHRA', 'STRK'] },
  { name: '스카이넷', hint: '국방 AI 자각 징후', tickers: ['CYDY'] },
  { name: '공명 연쇄', hint: '블랙 메사 실험 사고와 차원 균열', tickers: ['BLKM', 'APTS'] },
  { name: 'LV-426', hint: '해들리스 호프 통신 두절', tickers: ['WYLT'] },
  { name: '탈로칸 각성', hint: '해저 두 번째 비브라늄 문명. 드물게 깨어난다', tickers: ['STRK', 'ANHM'] },
];

export const STAGES: ArcStage[] = ['전조', '발화', '확산', '정점', '결말'];
