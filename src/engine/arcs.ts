// 내러티브 디렉터: 판도라 분쟁 아크 (세계관 8.1, 엔진 7장).
// 전조 → 발화 → 확산 → 정점 → 결말(A 45% / B 30% / C 25%). 결말 뒤 6년쯤 휴면 후 다시 전조.

import { BAR_MS, DAY, HOUR } from './calendar';
import { Rng, STREAM, strKey } from './rng';
import { emit, type NewsContext } from './news';
import type { ArcStage, ArcState } from './types';

const MONTH = 30.44 * DAY;
const WEEK = 7 * DAY;

const DURATION: Record<Exclude<ArcStage, '결말'>, [number, number]> = {
  // 연대기(world/saga.ts)의 네 막이 끝난 뒤에 두 번째 분쟁이 온다
  휴면: [68 * MONTH, 90 * MONTH],
  전조: [3 * MONTH, 9 * MONTH],
  발화: [1 * MONTH, 2 * MONTH],
  확산: [2 * MONTH, 6 * MONTH],
  정점: [1 * WEEK, 3 * WEEK],
};

const NEXT: Record<Exclude<ArcStage, '결말'>, ArcStage> = {
  휴면: '전조',
  전조: '발화',
  발화: '확산',
  확산: '정점',
  정점: '결말',
};

export const ARC_NAME = '판도라 분쟁';

function stageRng(seed: number, arc: ArcState, stage: ArcStage, salt = 0): Rng {
  return Rng.of(seed, STREAM.arc, strKey('pandora'), arc.cycle, strKey(stage), salt);
}

function sampleDuration(seed: number, arc: ArcState, stage: Exclude<ArcStage, '결말'>): number {
  const [lo, hi] = DURATION[stage];
  return stageRng(seed, arc, stage, 1).range(lo, hi);
}

/** 매크로 탭 일정용: 단계 길이 (엔진이 쓰는 값과 같다) */
export const pandoraDuration = (seed: number) => (stage: Exclude<ArcStage, '결말'>, cycle: number) =>
  sampleDuration(seed, { cycle } as ArcState, stage);

/** 시뮬레이션 시작 때 상태: 전조 단계, 0~60일 전에 시작 */
export function initPandora(seed: number, startTime: number): ArcState {
  const arc: ArcState = { stage: '전조', stageStart: 0, stageEnd: 0, branch: null, history: [], bundleSent: 0, cycle: 0 };
  const r = Rng.of(seed, STREAM.arc, strKey('pandora-init'));
  arc.stageStart = startTime - r.range(0, 60) * DAY;
  arc.stageEnd = arc.stageStart + sampleDuration(seed, arc, '전조');
  if (arc.stageEnd < startTime + 20 * DAY) arc.stageEnd = startTime + r.range(20, 60) * DAY;
  arc.bundleSent = 99; // 시작 전 전조 기사는 이미 나간 것으로 본다
  return arc;
}

interface Article {
  /** 단계 진입 뒤 시간 */
  at: number;
  source: string;
  certainty: '공식' | '보도' | '루머';
  h: string;
  b: string;
  uno?: number;
  direct?: Record<string, number>;
  importance?: 1 | 2 | 3;
  tags?: { tag: '항로차단' | '군사충돌'; I: number }[];
  /** 공포 성분이 오래 남는지 */
  temp?: boolean;
}

const BUNDLES: Partial<Record<ArcStage, Article[]>> = {
  전조: [
    { at: 0, source: '소문 게시판', certainty: '루머', h: '[루머] 판도라 홈트리 아래 초대형 광상 탐사 보고서 유출설', b: 'RDA 내부 문서로 보이는 자료가 돌고 있다. 회사는 확인을 거부했다.', uno: 0.03, direct: { RDA: -0.01 } },
    { at: 6 * HOUR, source: '데일리 뷰글', certainty: '보도', h: 'RDA, 홈트리 지역 정밀 탐사 착수', b: '파커 셀프리지는 "탐사일 뿐"이라고 했지만 오마티카야 부족은 반발하고 있다.', uno: 0.02 },
    { at: 2 * DAY, source: '외곽 성계 방송', certainty: '보도', h: '오마티카야 부족, 탐사 장비 철수 요구', b: '네이티리가 부족 대표로 나섰다. 아바타 프로그램 연구진도 우려를 표했다.', uno: 0.01, direct: { RDA: -0.01 } },
    { at: 5 * DAY, source: '연합 관보', certainty: '공식', h: '특허장청, 아바타 프로그램 예산 20% 삭감', b: '중재 역할을 하던 프로그램이 약해진다. 현장 긴장이 커질 수 있다.', uno: 0.02 },
  ],
  발화: [
    { at: 0, source: '소문 게시판', certainty: '루머', h: '[루머] 헬스 게이트 진입로 총격전 소문', b: '현장 근무자 게시글이 퍼지고 있다.', uno: 0.04, direct: { RDA: -0.02 } },
    { at: 3 * HOUR, source: '외곽 성계 방송', certainty: '보도', h: '헬스 게이트 진입로 습격… 채굴 차량 파손', b: '나비족 전사들이 진입로를 막았다. RDA는 보안 인력을 증원했다.', uno: 0.08, direct: { RDA: -0.05, MLTC: 0.015, HELX: 0.02 }, importance: 2 },
    { at: 1 * DAY, source: 'NACSQ 공시', certainty: '공식', h: '파커 셀프리지, 홈트리 일대 강제 이주 명령', b: 'RDA는 "채굴 일정을 지키기 위한 조치"라고 공시했다. 마일스 쿼리치 대령의 보안 부대가 투입된다.', uno: 0.05, direct: { RDA: -0.03, BRAY: 0.03 }, importance: 2 },
    { at: 3 * DAY, source: '브리지스 카이랄 속보', certainty: '보도', h: 'UNO 공급 차질 우려… 화물선 일정 재조정', b: '오르카 하역 터미널이 다음 화물선 물량 축소 가능성을 통보받았다.', uno: 0.03, direct: { ORCA: -0.015 } },
  ],
  확산: [
    { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '홈트리 붕괴… 쿼리치 부대 작전 확인', b: '오마티카야의 홈트리가 무너졌다. 판도라 전역에서 부족들이 움직이기 시작했다.', uno: 0.12, direct: { RDA: -0.08, BRAY: 0.05, MLTC: 0.02 }, importance: 3, tags: [{ tag: '군사충돌', I: 0.006 }] },
    { at: 1 * DAY, source: '외곽 성계 방송', certainty: '보도', h: '나비족 부족 연합 결성', b: '토루크 막토의 귀환을 말하는 목소리가 커졌다.', uno: 0.06, direct: { RDA: -0.04 } },
    { at: 3 * DAY, source: '소문 게시판', certainty: '루머', h: '[루머] 아바타 프로그램 요원 제이크 설리 이탈', b: '제이크 설리가 나비족 편에 섰다는 보도가 나왔다. RDA는 부인했다.', uno: 0.05, direct: { RDA: -0.03 } },
    { at: 6 * DAY, source: 'NACSQ 공시', certainty: '공식', h: 'RDA, 판도라 채굴 일시 중단 공시', b: '안전 확보 전까지 주요 광구 가동을 멈춘다.', uno: 0.1, direct: { RDA: -0.07, BRAY: 0.04, KUAT: -0.02, CYDY: -0.02 }, importance: 3 },
    { at: 9 * DAY, source: '데일리 뷰글', certainty: '보도', h: 'UNO 사재기… 쿠앗·사이버다인 원가 부담 커져', b: '하이퍼드라이브 코일과 신경망 칩 업체들이 재고 확보에 나섰다.', uno: 0.05 },
  ],
  정점: [
    { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '영혼의 나무 전투 개시', b: '쿼리치 부대와 나비족 연합이 영혼의 나무 앞에서 맞붙었다. 판도라 통신이 끊기기 시작했다.', uno: 0.3, direct: { RDA: -0.12, MLTC: 0.03, HELX: 0.03, BRAY: 0.06 }, importance: 3, temp: true, tags: [{ tag: '군사충돌', I: 0.008 }, { tag: '항로차단', I: 0.006 }] },
    { at: 8 * HOUR, source: '브리지스 카이랄 속보', certainty: '보도', h: '판도라 통신 두절… 전황 불명', b: '하이퍼 항로 관제소도 상황을 파악하지 못하고 있다.', uno: 0.15, direct: { RDA: -0.06 }, temp: true },
    { at: 2 * DAY, source: '데일리 뷰글', certainty: '보도', h: 'UNO 현물 사상 최고치 경신', b: '판도라 출하가 끊길 수 있다는 우려에 현물 주문이 몰렸다. 클로비스 브레이에는 합성 초전도체 문의가 들어오고 있다.', uno: 0.1, direct: { BRAY: 0.04 }, temp: true },
  ],
};

const PERIODIC: Partial<Record<ArcStage, { every: number; items: Article[] }>> = {
  전조: {
    every: 11 * DAY,
    items: [
      { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '판도라 나비족 시위 확대', b: '헬스 게이트 앞 시위가 열흘째 이어진다.', uno: 0.015, direct: { RDA: -0.008 } },
      { at: 0, source: '데일리 뷰글', certainty: '보도', h: 'RDA 판도라 경비 계약 확대', b: '밀리테크와 보안 계약을 늘렸다는 보도다.', uno: 0.01, direct: { RDA: -0.005, MLTC: 0.006 } },
      { at: 0, source: '소문 게시판', certainty: '루머', h: '[루머] 아바타 프로그램 연구원 집단 사직설', b: '연구원 여러 명이 한꺼번에 사직서를 냈다는 글이 올라왔다. RDA는 답하지 않았다.', uno: 0.012 },
      { at: 0, source: '브리지스 카이랄 속보', certainty: '보도', h: 'UN 선물 미결제약정 급증', b: '판도라 리스크 헤지 수요로 보인다.', uno: 0.01 },
      { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '그레이스 오거스틴 박사 "홈트리는 판도라의 신경망"', b: '아바타 프로그램 책임자의 경고가 화제다.', uno: 0.008 },
    ],
  },
  발화: {
    every: 5 * DAY,
    items: [
      { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '판도라 보급로 또 습격', b: '물자 수송이 하루 멈췄다.', uno: 0.025, direct: { RDA: -0.015 } },
      { at: 0, source: 'N54 뉴스', certainty: '보도', h: '쿼리치 대령 "작전 반경 확대"', b: '보안 부대가 정글 깊숙이 들어간다.', uno: 0.02, direct: { RDA: -0.01, MLTC: 0.008 } },
    ],
  },
  확산: {
    every: 4 * DAY,
    items: [
      { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '판도라 광구 추가 폐쇄', b: '가동 광구가 절반 아래로 줄었다.', uno: 0.03, direct: { RDA: -0.02 } },
      { at: 0, source: '데일리 뷰글', certainty: '보도', h: 'RDA 이사회 긴급 소집', b: '판도라 사업 재검토 안건이 올라왔다.', uno: 0.015, direct: { RDA: -0.02 } },
      { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '나비족, 이크란 기병대로 수송선 공격', b: 'RDA 수송선 두 척이 손상됐다.', uno: 0.025, direct: { RDA: -0.015 } },
    ],
  },
};

const ENDINGS: Record<'A' | 'B' | 'C', { articles: Article[]; refShift: number; xUnwind: number; table: Record<string, number> }> = {
  A: {
    refShift: Math.log(2.5),
    xUnwind: -0.25,
    table: { RDA: -0.55, KUAT: -0.25, ORCA: -0.2, CYDY: -0.22, DPHI: -0.12, LUCH: -0.12, BRAY: 0.6, STRK: 0.1, MLTC: 0.12, HELX: 0.12, WYLT: 0.08, INGT: 0.05, BIOT: 0.05, ANHM: -0.08, VSKA: -0.08 },
    articles: [
      { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '나비족 승리… 헬스 게이트 폐쇄', b: '제이크 설리와 나비족 연합이 영혼의 나무 전투에서 RDA를 몰아냈다.', importance: 3 },
      { at: 2 * HOUR, source: 'NACSQ 공시', certainty: '공식', h: 'RDA, 판도라 철수 결정', b: '재고 판매로 일부를 상쇄하지만 유일한 사업장을 잃는다. 상장은 유지한다.', importance: 3 },
      { at: 8 * HOUR, source: '데일리 뷰글', certainty: '보도', h: 'UNO 공급 70% 감소 전망… 기준가 2.5배 시대', b: '클로비스 브레이 합성 초전도체에 주문이 폭주하고 있다.', importance: 2 },
    ],
  },
  B: {
    refShift: Math.log(0.75),
    xUnwind: -0.35,
    table: { RDA: 0.3, KUAT: 0.08, ORCA: 0.06, CYDY: 0.06, BRAY: -0.25, MLTC: 0.05, HELX: -0.04 },
    articles: [
      { at: 0, source: 'N54 뉴스', certainty: '보도', h: '쿼리치 부대, 영혼의 나무 점령', b: 'RDA가 판도라 주요 광상을 확보했다.', importance: 3 },
      { at: 2 * HOUR, source: 'NACSQ 공시', certainty: '공식', h: 'RDA, 채굴 재개와 20% 증산 발표', b: '파커 셀프리지는 "공급은 곧 정상화된다"고 말했다.', importance: 3 },
      { at: 2 * DAY, source: '연합 관보', certainty: '공식', h: '연합의회, RDA 특허장 감사 착수 검토', b: '판도라 작전의 적법성을 따지겠다는 의원들이 늘고 있다.', direct: { RDA: -0.08 }, importance: 2 },
    ],
  },
  C: {
    refShift: Math.log(1.4),
    xUnwind: -0.2,
    table: { RDA: -0.12, BRAY: 0.15, KUAT: -0.06, CYDY: -0.05, ORCA: -0.05 },
    articles: [
      { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '아바타 프로그램 중재… 판도라 공동 관리 협정', b: '나비족과 RDA가 채굴 구역 제한에 합의했다.', importance: 3 },
      { at: 3 * HOUR, source: 'NACSQ 공시', certainty: '공식', h: 'RDA, 채굴 구역 축소로 공급 30% 감소 전망', b: '대신 판도라 리스크는 크게 줄었다.', importance: 2 },
    ],
  },
};

/** 시장 감독: 10년 누적 지수 수익률이 +20%~+200%를 벗어나면 아직 정해지지 않은 결말 확률만 조정한다. */
/** UNO 기준가가 처음(20,000) 대비 얼마나 올라 있는가 (로그) */
const UNO_BASE_LN = Math.log(20000);

/**
 * 결말 확률. 시장 감독(10년 수익률)과 UNO 수준을 함께 본다.
 * UNO가 이미 많이 올라 있으면 공급이 돌아오는 B(협정)가, 많이 내려 있으면 A(철수)가 잘 나온다.
 * 아크가 여러 번 돌아도 UNO가 한쪽으로만 계속 가지 않게 하는 장치.
 */
export function branchWeights(tenYearReturn: number | null, unoRefLn = UNO_BASE_LN): [number, number, number] {
  let w: [number, number, number] = [0.45, 0.3, 0.25];
  if (tenYearReturn !== null && tenYearReturn > 2.0) w = [0.55, 0.2, 0.25];
  else if (tenYearReturn !== null && tenYearReturn < 0.2) w = [0.3, 0.4, 0.3];
  const lift = unoRefLn - UNO_BASE_LN;
  if (lift > Math.log(1.6)) w = [w[0] * 0.35, w[1] * 1.8, w[2]];
  else if (lift < -Math.log(1.4)) w = [w[0] * 1.5, w[1] * 0.4, w[2]];
  const sum = w[0] + w[1] + w[2];
  return [w[0] / sum, w[1] / sum, w[2] / sum];
}

/** 결말이 UNO 기준가를 얼마나 옮기는가. B는 그동안 쌓인 상승분의 절반 이상을 되돌린다 */
function refShiftOf(branch: 'A' | 'B' | 'C', unoRefLn: number): number {
  const lift = unoRefLn - UNO_BASE_LN;
  if (branch === 'B') return Math.min(ENDINGS.B.refShift, -0.6 * Math.max(0, lift) + Math.log(0.9));
  return ENDINGS[branch].refShift;
}

function emitArticle(ctx: NewsContext, a: Article, time: number) {
  emit(ctx, {
    time,
    category: 'arc',
    source: a.source,
    headline: a.h,
    body: a.b,
    certainty: a.certainty,
    importance: a.importance ?? 2,
    direct: a.direct,
    uno: a.uno,
    tags: a.tags,
    arc: ARC_NAME,
    kernel: a.temp ? { J: 0.6, tau: 4 * HOUR, R: 0.5, tauR: 12 * DAY } : undefined,
  });
}

/** 한 바 진행. 단계 전이, 묶음 기사, 주기 기사. */
export function stepPandora(ctx: NewsContext, tenYearReturn: () => number | null): void {
  const { state, t0 } = ctx;
  const t1 = t0 + BAR_MS;
  const arc = state.pandora;
  const seed = state.seed;

  // 단계 전이 (한 바에 하나)
  if (arc.stage !== '결말' && arc.stageEnd < t1) {
    const next = NEXT[arc.stage as Exclude<ArcStage, '결말'>];
    const at = Math.max(t0, arc.stageEnd);
    if (next === '결말') {
      const branch = arc.branch ?? 'A';
      const end = ENDINGS[branch];
      const uno = state.uno;
      uno.lnRef += refShiftOf(branch, uno.lnRef);
      uno.x += end.xUnwind;
      if (branch === 'C') uno.volMul *= 0.85;
      // 원자재 채널과 겹치는 몫을 빼고(0.6배) 직접 반응표 적용
      const direct: Record<string, number> = {};
      for (const [t, r] of Object.entries(end.table)) direct[t] = Math.log(1 + r) * 0.6;
      emit(ctx, {
        time: at,
        category: 'arc',
        source: '연합 관보',
        headline: `판도라 분쟁 결말: ${branch === 'A' ? '나비족 승리' : branch === 'B' ? 'RDA 강행' : '공동 관리 협정'}`,
        body: '아크가 끝나고 세계 상태가 바뀌었다. 언옵테늄 기준가가 새로 정해진다.',
        certainty: '공식',
        importance: 3,
        direct,
        arc: ARC_NAME,
      });
      arc.history.push({ branch, time: at });
      arc.stage = '결말';
      arc.stageStart = at;
      arc.stageEnd = at + 3 * DAY;
      arc.bundleSent = 0;
    } else {
      arc.stage = next;
      arc.stageStart = at;
      if (next === '전조') arc.cycle++;
      arc.stageEnd = at + sampleDuration(seed, arc, next as Exclude<ArcStage, '결말'>);
      arc.bundleSent = 0;
      if (next === '정점') {
        const w = branchWeights(tenYearReturn(), state.uno.lnRef);
        arc.branch = stageRng(seed, arc, '정점', 7).weighted(['A', 'B', 'C'] as const, w);
      }
    }
  } else if (arc.stage === '결말' && arc.stageEnd < t1) {
    // 결말 기사 뒤 휴면
    arc.stage = '휴면';
    arc.stageStart = arc.stageEnd;
    arc.stageEnd = arc.stageStart + sampleDuration(seed, arc, '휴면');
    arc.branch = null;
    arc.bundleSent = 0;
  }

  // 묶음 기사
  const bundle = arc.stage === '결말' && arc.branch ? ENDINGS[arc.branch].articles : BUNDLES[arc.stage];
  if (bundle) {
    while (arc.bundleSent < bundle.length) {
      const a = bundle[arc.bundleSent];
      const time = arc.stageStart + a.at;
      if (time >= t1) break;
      emitArticle(ctx, a, Math.max(time, t0));
      arc.bundleSent++;
    }
  }

  // 주기 기사
  const per = PERIODIC[arc.stage];
  if (per && t0 - arc.stageStart > DAY) {
    const rng = Rng.of(seed, STREAM.arc, ctx.bar);
    if (rng.chance(BAR_MS / per.every)) {
      emitArticle(ctx, rng.pick(per.items), t0 + rng.int(0, 299) * 1000);
    }
  }
}

/** 커뮤니티 루머용: 앞으로 days일 안에 단계가 바뀌는가 (숨겨진 사실) */
export function pandoraTransitionSoon(arc: ArcState, now: number, days: number): boolean {
  return arc.stage !== '휴면' && arc.stage !== '결말' && arc.stageEnd - now < days * DAY && arc.stageEnd > now;
}
