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
  kind: '호황' | '전쟁' | '재난' | '기업' | '기계' | '자원' | '정치';
  summary: string;
  /** 화면에 쓸 단계 이름. 상승장처럼 '발화·정점' 말고 다른 말이 어울릴 때 */
  stageName?: Partial<Record<ArcStage, string>>;
  stageText: Partial<Record<ArcStage, string>>;
  acts?: ArcAct[];
  impacts: ArcImpact[];
  commodity: string;
  /** 단계 길이 (달) */
  duration: Record<Exclude<ArcStage, '결말'>, [number, number]>;
  /** 첫 회차. on = 뉴욕 [년, 월, 일, 분], range = 시작 뒤 며칠 만에 터지는지, lead = 그보다 며칠 앞서 조짐이 시작되는지 */
  first: { on?: [number, number, number, number]; range: [number, number]; lead: [number, number] };
  /** 사용자가 쉬게 한 사건. 엔진이 진행하지 않고 매크로 탭의 쉬는 사건 칸에만 나온다 */
  paused?: string;
  /** 커뮤니티 대본 이름. 없으면 arc-키 (전조는 arc-키-eve, 결말은 arc-end) */
  talk?: string;
  ending: (r: Rng, state: MarketState) => string;
  script: string;
}
