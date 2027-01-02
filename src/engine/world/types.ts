// 세계 사건(매크로 아크) 하나를 적는 형식. 기사 대본 형식은 dsl.ts.
import type { Rng } from '../rng';
import type { ArcStage, MarketState } from '../types';

export interface ArcImpact {
  t: string;
  dir: 1 | -1;
  why: string;
}

/** 한 단계 안에서 국면이 바뀌는 때 (예: 확산 단계 안의 휴전·각서·파기). 지난 국면만 매크로 탭에 보인다 */
export interface ArcAct {
  stage: ArcStage;
  day: number;
  name: string;
  tone: 'good' | 'bad' | 'flat';
  text?: string;
}

export interface WorldArc {
  key: string;
  name: string;
  /** 원작 */
  origin: string;
  kind: '호황' | '폭락' | '전쟁' | '재난' | '기업' | '기계' | '자원' | '정치';
  summary: string;
  /** 화면에 쓸 단계 이름. 상승장처럼 '발화·정점' 말고 다른 말이 어울릴 때 */
  stageName?: Partial<Record<ArcStage, string>>;
  stageText: Partial<Record<ArcStage, string>>;
  acts?: ArcAct[];
  impacts: ArcImpact[];
  commodity: string;
  /** 단계 길이 (달) */
  duration: Record<Exclude<ArcStage, '결말'>, [number, number]>;
  /** 충격이 회복되는 빠르기. 보통은 한두 달, 초대형은 반년 이상 */
  scale?: '초대형';
  /** 다른 위기와 겹쳐도 되는 사건 (긴 배경 전쟁, 호황). 나머지 위기는 한 번에 하나씩, 사이를 띄워 놓는다 (사용자 2027-01-02) */
  apart?: boolean;
  /** 첫 회차. on = 뉴욕 [년, 월, 일, 분], range = 시작 뒤 며칠 만에 터지는지 (apart 사건만. 나머지는 차례대로), after = 그 사건이 끝나고(start면 터지고) 며칠 뒤 (위기는 적어도 그만큼 뒤), lead = 그보다 며칠 앞서 조짐이 시작되는지 */
  first: { on?: [number, number, number, number]; range?: [number, number]; after?: { key: string; days: [number, number]; start?: true }; lead: [number, number] };
  /** 사용자가 쉬게 한 사건. 엔진이 진행하지 않고 매크로 탭의 쉬는 사건 칸에만 나온다 */
  paused?: string;
  /** 결말을 미리 알리지 않는 사건. 매크로 탭에 시작 날짜만 보이고, 시작한 뒤에는 남은 일정과 결말 갈래 대신 이 문장이 나온다 */
  secret?: string;
  /** 날짜를 미리 알리지 않는 사건 (폭락). 조짐이 보이기 전에는 매크로 탭에 나오지 않고, 조짐 때는 날짜 대신 이 문장이 나온다 */
  hush?: string;
  /** 커뮤니티 대본 이름. 없으면 arc-키 (전조는 arc-키-eve, 결말은 arc-end) */
  talk?: string;
  /** 결말 갈래와 무게 */
  ends?: Record<string, number>;
  /** 앞 사건의 결말이 이 사건의 결말을 기울인다. '사건=결말' → 갈래별 곱 */
  sway?: Record<string, Record<string, number>>;
  /** 시세를 보고 정하는 결말 (ends 대신) */
  ending?: (r: Rng, state: MarketState) => string;
  script: string;
}
