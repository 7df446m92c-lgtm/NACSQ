// 원자재 충격과 증시 변동성 (세계관 기획: 수렴 지구의 에너지·소재 구조).
//
// 수렴 지구의 에너지는 세 갈래다. 도시 전력망은 스타크 아크 원자로와 신라 마황로가 나눠 맡고,
// 운송·궤도 발사·군 병참·석유화학은 아직 경질유(원유, CL)에 기댄다. 방산·우주는 비브라늄(VIB)·언옵테늄(UNO)을 쓴다.
// 그래서 원자재 충격은 세 경로로 증시를 흔든다.
//
//  1) 원가·대체 경로 (종목별 노출, futures.cmExposure)
//     - 원유가 오르면 에너지 업종 이익이 늘고, 아크 원자로·마황 전력·CHOOH2 연료 같은 대체 에너지 수요도 는다.
//     - 우주(발사 연료)·도시 인프라(건설·물류)·군수(병참)·연구소는 연료비 부담이 커진다.
//  2) 물가·금리 경로: 원유 충격은 물가 기대를 거쳐 국채 2년물·10년물 금리를 끌어올리고(원유 10% → 약 5bp·4bp),
//     높은 금리는 성장주 할인율을 키운다 (sim의 RATE_SENS).
//  3) 불안 경로 (이 파일): 원자재 충격이 크면 '원자재 스트레스'가 쌓여 며칠 동안 시장 전체와 노출 업종의 변동성이 커진다.
//     유가가 평소 수준에서 크게 벗어나 있으면(오일 쇼크·유가 붕괴) 스트레스가 꺼지지 않는다.
//
// 큰 원유 사건(산유 도시연합 긴급 감산·증산 경쟁, 남부 항로 피격, 정유 단지 폭발, 마황로 연쇄 정지, 아크 원자로 보급 가속,
// 극지 유전 발견, 전략 비축유 방출)은 1년에 몇 번 나오고, 며칠 뒤 후속 기사(이행·이탈, 재개·장기화)가 따라온다.
// 유가가 이미 높으면 비축유 방출·증산 쪽 사건이, 낮으면 감산 쪽 사건이 잘 나온다.
// 난수는 따로 떼어 두어 다른 기사 흐름을 건드리지 않는다.

import { BAR_MS, DAY, HOUR, isCommodityOpen } from './calendar';
import type { Tag } from './data/world';
import { emit, type NewsContext } from './news';
import { Rng, strKey } from './rng';
import type { MarketState } from './types';
import type { SectorCode } from './data/companies';

const STREAM_SHOCK = strKey('oil-shock');

export interface CmFollow {
  at: number;
  key: string;
  /** 후속 방향: 1 같은 쪽으로 더, -1 되돌림 */
  dir: 1 | -1;
  /** 첫 충격 크기 (로그) */
  A: number;
  /** 첫 기사와 묶는 이름 */
  story?: string;
}

export interface CmShockState {
  /** 원자재 스트레스 (0 = 평온, 1 = 뚜렷한 충격, 2 이상 = 쇼크) */
  stress: number;
  /** 스트레스를 마지막으로 줄인 바 */
  bar: number;
  follow: CmFollow[];
  /** 최근 큰 원유 사건 (매크로 탭용) */
  last?: { time: number; headline: string; A: number };
  /** 사건 종류별 마지막 시각 (같은 사건이 몰려 나오지 않게) */
  used?: Record<string, number>;
}

export function cmShockOf(state: MarketState): CmShockState {
  return (state.cmShock ??= { stress: 0, bar: -1, follow: [] });
}

/** 스트레스 반감기: 2일 */
const STRESS_HALF = 2 * DAY;

/** 원자재 기사 하나가 스트레스에 더하는 몫. 일상 기사(원유 ±2% 안팎)는 거의 0, 큰 충격일수록 커진다 */
export function bumpCmStress(state: MarketState, cm: { CL?: number; vib?: number; uno?: number }): void {
  const s = cmShockOf(state);
  const part = (A: number | undefined, floor: number, unit: number) => (A ? Math.max(0, Math.abs(A) - floor) / unit : 0);
  s.stress = Math.min(4, s.stress + part(cm.CL, 0.025, 0.05) + part(cm.vib, 0.04, 0.08) + part(cm.uno, 0.05, 0.1));
}

/** 바마다 스트레스를 줄인다 */
export function decayCmStress(state: MarketState, bar: number): void {
  const s = cmShockOf(state);
  if (s.bar >= 0 && bar > s.bar) s.stress *= Math.exp((-Math.LN2 * (bar - s.bar) * BAR_MS) / STRESS_HALF);
  s.bar = bar;
}

/** 지금 효과를 내는 스트레스: 쌓인 충격 + 유가가 평소 수준에서 벗어난 정도 + 원유 실현 변동성 */
export function cmStressLevel(state: MarketState): number {
  const s = state.cmShock?.stress ?? 0;
  const cl = state.futures?.cm.CL;
  // 유가는 평소에도 ±30% 안팎(1표준편차)을 오간다. 그보다 크게 벗어나면 오일 쇼크·유가 붕괴로 본다
  const level = cl ? Math.max(0, Math.abs(cl.x) - 0.3) * 3 : 0;
  const vol = cl ? Math.max(0, cl.volMul - 1.5) * 0.8 : 0;
  return Math.min(3, s + level + vol);
}

/** 업종별 원자재 민감도 (스트레스가 업종 변동성을 키우는 정도) */
export const SECTOR_CM_SENS: Record<SectorCode, number> = {
  NRG: 1,
  RES: 1,
  SPC: 0.8,
  DEF: 0.6,
  CIV: 0.5,
  TEC: 0.4,
  LAB: 0.4,
  FIN: 0.3,
  BIO: 0.2,
};

/** 스트레스에 따른 시장 변동성 배수 */
export function cmMarketVolMul(stress: number): number {
  return 1 + 0.22 * stress;
}

/** 스트레스에 따른 업종 변동성 배수 */
export function cmSectorVolMul(stress: number, sector: SectorCode): number {
  return 1 + 0.35 * stress * SECTOR_CM_SENS[sector];
}

export function cmStressLabel(stress: number): string {
  return stress >= 2 ? '쇼크' : stress >= 1 ? '높음' : stress >= 0.4 ? '주의' : '평온';
}

// ── 큰 원유 사건 ──
interface ShockDef {
  key: string;
  /** 원유 충격 범위 (로그, 부호 포함) */
  cl: [number, number];
  /** 유가가 높을 때(+)·낮을 때(−) 더 잘 나오는 정도 */
  lean: number;
  source: string;
  h: (r: Rng) => string;
  b: string;
  tags?: Tag[];
  /** 종목 직접 충격 (원유 경로 밖의 몫) */
  direct?: Record<string, number>;
  /** 후속 기사: 같은 쪽으로 더(ext), 되돌림(rev) */
  ext: { h: string; b: string };
  rev: { h: string; b: string };
}

const SHOCKS: ShockDef[] = [
  {
    key: 'cut',
    cl: [0.08, 0.14],
    lean: -1,
    source: '연합 상품 데스크',
    h: (r) => `산유 도시연합 긴급회의… 하루 ${r.int(12, 25) * 10}만 배럴 추가 감산 합의`,
    b: '회원 도시 12곳 가운데 9곳이 동참했다. 감산은 다음 달 1일부터 석 달 동안 이어지고, 이행 여부는 매달 회의에서 점검한다.',
    ext: { h: '산유 도시연합 감산 이행 점검… "합의 물량 대부분 이행"', b: '첫 점검 회의에서 회원 도시들의 실제 생산량이 공개됐다. 감산 기간 연장 안건도 다음 회의에 오른다.' },
    rev: { h: '감산 합의 도시 두 곳 이탈… "자체 생산 계획 유지"', b: '두 도시는 재정 사정을 이유로 들었다. 연합 사무국은 남은 회원 도시들과 따로 협의하겠다고 밝혔다.' },
  },
  {
    key: 'strait',
    cl: [0.07, 0.13],
    lean: 0,
    source: '브리지스 카이랄 속보',
    h: () => '남부 항로 유조선 피격… 해협 통항 일시 중단',
    b: '연합 해안경비대가 현장에 출동했다. 선원은 모두 구조됐다. 해상 보험사들은 이 항로의 전쟁 위험 할증을 올렸고, 일부 해운사는 배를 대기시켰다.',
    tags: ['항로차단'],
    ext: { h: '남부 항로 두 번째 피격… 해운사들 우회 항로 선택', b: '우회 항로는 운항 기간이 열흘 넘게 길다. 연합 해군은 호위 선단 편성을 검토하고 있다.' },
    rev: { h: '남부 항로 통항 재개… 연합 해군 호위 선단 운항 시작', b: '대기하던 유조선들이 차례로 해협을 지나고 있다. 보험 할증은 당분간 유지된다.' },
  },
  {
    key: 'refinery',
    cl: [0.04, 0.08],
    lean: 0,
    source: '데일리 뷰글',
    h: (r) => `${r.pick(['텍사스 노트 시티', '나이트시티 항만 구역', '걸프 노트 시티'])} 대형 정유 단지 폭발… 정제 설비 ${r.int(15, 35)}% 멈춰`,
    b: '불길은 여섯 시간 만에 잡혔다. 인명 피해는 확인 중이다. 연합 에너지청은 인근 정유소 가동률을 끌어올리라고 요청했다.',
    ext: { h: '정유 단지 복구 길어져… "최소 두 달"', b: '조사단이 주 반응탑 손상을 확인했다. 인근 지역 휘발유 재고가 빠르게 줄고 있다.' },
    rev: { h: '폭발 정유 단지 부분 재가동', b: '피해를 입지 않은 라인부터 다시 돌기 시작했다. 완전 정상화 시점은 아직 나오지 않았다.' },
  },
  {
    key: 'mako',
    cl: [0.05, 0.09],
    lean: 0,
    source: '미드가르 타임스',
    h: () => '미드가르 마황로 3기 연쇄 정지… 비상 발전용 원유 수요 급증',
    b: '신라 일렉트릭은 "냉각 계통 점검"이라고만 밝혔다. 미드가르 상층 구역은 비상 발전기로 전력을 대고 있고, 발전용 경질유 주문이 몰렸다.',
    tags: ['에너지위기'],
    direct: { SHRA: -0.03, STRK: 0.01 },
    ext: { h: '마황로 정지 장기화… 신라 "재가동 일정 미정"', b: '아발란치 쪽 시위대가 마황로 주변 도로를 막고 있다. 미드가르 시 당국은 순환 단전 계획을 내놨다.' },
    rev: { h: '미드가르 마황로 2기 재가동', b: '신라 일렉트릭이 점검을 마친 원자로부터 출력을 올리고 있다. 비상 발전기 가동은 줄어든다.' },
  },
  {
    key: 'war',
    cl: [-0.15, -0.09],
    lean: 1,
    source: '연합 상품 데스크',
    h: () => '산유 도시연합 회의 결렬… 주요 산유 도시들 증산 경쟁 돌입',
    b: '최대 산유 도시가 감산 합의 탈퇴를 선언하고 다음 달 생산 목표를 크게 올렸다. 다른 도시들도 판매 가격을 내리며 맞섰다.',
    ext: { h: '증산 경쟁 장기화… 원유 저장 탱크 여유 바닥', b: '연합 에너지청은 상업용 저장 시설 가동률이 사상 최고라고 발표했다. 유조선을 바다 위 저장고로 쓰는 경우도 늘었다.' },
    rev: { h: '산유 도시들 비공식 접촉… 감산 재논의', b: '대표단이 중립 도시에서 만났다는 보도가 나왔다. 공식 회의 일정은 아직 잡히지 않았다.' },
  },
  {
    key: 'arc',
    cl: [-0.09, -0.05],
    lean: 0,
    source: '연합 에너지청',
    h: () => '연합 에너지청 "아크 원자로 보급 속도 예상의 두 배"… 장기 원유 수요 전망 대폭 낮춰',
    b: '보고서는 노트 시티 전력망의 아크 원자로 비중이 5년 안에 절반을 넘는다고 봤다. 운송 부문 전기화 속도도 함께 올려 잡았다.',
    direct: { STRK: 0.012 },
    ext: { h: '도시 세 곳 추가로 "내연 차량 신규 등록 중단" 발표', b: '세 도시는 아크 충전망 확충 예산도 함께 내놨다.' },
    rev: { h: '산유 도시연합 "에너지청 전망 과장"… 자체 수요 전망 발표', b: '연합 사무국은 궤도 발사·항공 연료 수요가 계속 늘어난다고 반박했다.' },
  },
  {
    key: 'find',
    cl: [-0.08, -0.05],
    lean: 1,
    source: '데일리 뷰글',
    h: (r) => `극지 신규 유전 확인… 매장량 ${r.int(40, 120)}억 배럴 추정`,
    b: '탐사 컨소시엄이 시추 결과를 공개했다. 상업 생산까지는 3~4년이 걸릴 것으로 보인다.',
    ext: { h: '극지 유전 개발 허가 앞당겨져', b: '연합 자원청이 환경 심사 일정을 한 분기 당겼다.' },
    rev: { h: '극지 유전 매장량 추정치 하향', b: '추가 시추에서 예상보다 얇은 지층이 확인됐다. 컨소시엄은 개발 계획을 다시 짜기로 했다.' },
  },
  {
    key: 'reserve',
    cl: [-0.07, -0.04],
    lean: 1.5,
    source: '연합 정부 브리핑',
    h: (r) => `연합 정부, 전략 비축유 ${r.int(3, 8) * 1000}만 배럴 긴급 방출`,
    b: '방출은 다음 주부터 석 달에 걸쳐 진행된다. 정부는 연료 가격 안정과 물류 차질 해소를 이유로 들었다.',
    ext: { h: '연합 정부, 비축유 추가 방출 승인', b: '1차 방출 물량에 같은 규모를 더한다. 비축량은 10년 만에 가장 낮아진다.' },
    rev: { h: '연합 정부, 비축유 방출 속도 조절', b: '에너지청은 남은 물량을 나눠 풀기로 했다. 재매입 계획도 함께 검토한다.' },
  },
];

const SHOCKS_PER_YEAR = 3.5;
const COMMODITY_BARS_PER_YEAR = 52 * 5 * 23 * 12;

/** 같은 종류 사건은 120일 안에 다시 나오지 않고, 큰 사건끼리는 20일 넘게 떨어진다 */
const SAME_GAP = 120 * DAY;
const ANY_GAP = 20 * DAY;

function pickShock(r: Rng, oilX: number, used: Record<string, number>, t: number): ShockDef | null {
  // 유가가 이미 높으면(oilX > 0) lean이 큰(가격을 내리는) 사건, 낮으면 감산 쪽이 잘 나온다
  const w = SHOCKS.map((s) => (t - (used[s.key] ?? -Infinity) < SAME_GAP ? 0 : Math.max(0.15, Math.exp(s.lean * oilX * 4))));
  if (!w.some((x) => x > 0)) return null;
  let x = r.next() * w.reduce((a, b) => a + b, 0);
  for (let k = 0; k < SHOCKS.length; k++) {
    x -= w[k];
    if (x <= 0 && w[k] > 0) return SHOCKS[k];
  }
  return null;
}

/** 큰 원유 사건과 후속 기사 */
export function processOilShocks(ctx: NewsContext, t0: number): void {
  const { state } = ctx;
  const s = cmShockOf(state);
  const f = state.futures;
  if (!f) return;
  // 후속 기사
  const due = s.follow.filter((x) => x.at < t0 + BAR_MS);
  if (due.length) {
    s.follow = s.follow.filter((x) => x.at >= t0 + BAR_MS);
    for (const fu of due) {
      const def = SHOCKS.find((d) => d.key === fu.key);
      if (!def) continue;
      const r = Rng.of(state.seed, STREAM_SHOCK, ctx.bar, 7);
      const t = def[fu.dir > 0 ? 'ext' : 'rev'];
      const A = fu.A * (fu.dir > 0 ? r.range(0.3, 0.6) : -r.range(0.35, 0.7));
      const next = emit(ctx, {
        time: Math.max(t0, fu.at),
        category: 'commodity',
        source: def.source,
        headline: `원유: ${t.h}`,
        body: t.b,
        certainty: '공식',
        importance: Math.abs(A) > 0.04 ? 3 : 2,
        cm: { CL: A },
        kernel: { J: 0.55, tau: 4 * HOUR, R: 0.05, tauR: 10 * DAY },
      });
      if (fu.story) next.story = { id: fu.story, n: 1 };
    }
  }
  if (!isCommodityOpen(t0)) return;
  const r = Rng.of(state.seed, STREAM_SHOCK, ctx.bar);
  if (!r.chance(SHOCKS_PER_YEAR / COMMODITY_BARS_PER_YEAR)) return;
  const used = (s.used ??= {});
  if (s.last && t0 - s.last.time < ANY_GAP) return;
  const def = pickShock(r, f.cm.CL.x, used, t0);
  if (!def) return;
  used[def.key] = t0;
  const A = r.range(def.cl[0], def.cl[1]);
  const time = t0 + r.int(0, 299) * 1000;
  const headline = `원유: ${def.h(r)}`;
  const first = emit(ctx, {
    time,
    category: 'commodity',
    source: def.source,
    headline,
    body: def.b,
    certainty: def.key === 'strait' || def.key === 'refinery' ? '보도' : '공식',
    importance: 3,
    cm: { CL: A },
    direct: def.direct,
    tags: def.tags?.map((tag) => ({ tag, I: 0.008 })),
    kernel: { J: 0.6, tau: 6 * HOUR, R: 0.1, tauR: 15 * DAY },
  });
  // 큰 사건 뒤에는 원유 자체의 출렁임도 한동안 커진다
  f.cm.CL.volMul = Math.max(f.cm.CL.volMul, 1.5 + Math.min(1, Math.abs(A) * 6));
  s.last = { time, headline, A };
  // 후속 기사: 1~4일 뒤, 55%는 같은 쪽으로 더, 45%는 되돌림
  s.follow.push({ at: time + r.range(1, 4) * DAY, key: def.key, dir: r.chance(0.55) ? 1 : -1, A, story: first.id });
  first.story = { id: first.id, n: 0 };
}
