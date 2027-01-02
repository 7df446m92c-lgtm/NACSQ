// 매크로 탭에 띄우는 세계관 장기 사건 설명. 판도라 분쟁은 여기(엔진 arcs.ts), 나머지는 world/의 사건 파일에서 온다.
import type { ArcStage } from '../types';
import { WORLD_ARCS, type WorldArc } from '../world';

export type ArcInfo = Omit<WorldArc, 'duration' | 'first' | 'ending' | 'ends' | 'sway' | 'script'> & {
  /** 기사에 사건 이름이 없을 때 제목으로 찾기 */
  re?: RegExp;
  /** 결말 갈래 (판도라만 직접 적는다) */
  endings?: string[];
};

export const PANDORA: ArcInfo = {
  key: 'pandora',
  name: '판도라 분쟁',
  origin: '아바타',
  kind: '자원',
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
  re: /판도라|헬스 게이트|나비족|홈트리|셀프리지|쿼리치|아바타 프로그램/,
};

export const ALL_ARCS: readonly ArcInfo[] = [PANDORA, ...WORLD_ARCS];

/** 아직 대본이 없는 사건 (조짐 없음) */
export const DORMANT_ARCS: { name: string; origin: string; hint: string; tickers: string[] }[] = [
  { name: '탈로칸 각성', origin: 'MCU 블랙 팬서', hint: '해저 두 번째 비브라늄 문명. 드물게 깨어난다', tickers: ['STRK', 'ANHM'] },
  { name: '이슬라 누블라', origin: '쥬라기 공원', hint: '울타리 전원이 내려가는 날, 멸종은 되돌릴 수 있는 일이 된다', tickers: ['INGT', 'HELX'] },
  { name: '고담 봉쇄', origin: '다크 나이트', hint: '다리가 끊긴 도시에서 지배주주의 행방이 묘연해진다', tickers: ['WAYN', 'VISK'] },
  { name: '기계 수호자', origin: '어벤져스', hint: '평화를 맡긴 AI가 평화의 뜻을 다르게 읽는다', tickers: ['STRK', 'CYDY'] },
  { name: '화성의 불', origin: '데스티니', hint: '브레이 연구소 지하에서 기계를 먹는 것이 자란다', tickers: ['BRAY', 'LUCH'] },
];

export const STAGES: ArcStage[] = ['전조', '발화', '확산', '정점', '결말'];
