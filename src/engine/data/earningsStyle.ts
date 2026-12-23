// 회사마다 다른 실적 발표 방식. 사업 단계(적자·성장·안정·배당·정부)와 사업 성격에 따라
// 공개하는 항목, 순서, 가이던스 종류, 주주환원, 핵심 지표, 콜 말투가 달라진다 (사용자 요청 2026-12-22).
import { listingTable } from '../listings';

/**
 * steady 안정적으로 이익을 내고 주주환원을 한다
 * income 배당주 (전력·물류)
 * growth 이익은 나지만 재투자가 먼저다. 주주환원이 있는지, 어떤 방식인지는 ret가 정한다
 * loss   아직 적자. 현금과 흑자 전환 시점이 중요하다
 * public 정부 계약·지배구조 때문에 가이던스나 환원을 내지 않는다
 */
export type EarnStage = 'steady' | 'income' | 'growth' | 'loss' | 'public';
/**
 * 흑자 성장주의 주주환원 방식. 현실 사례를 보고 정했다 (사용자 요청 2026-12-22). 없으면 전부 재투자 (아마존형)
 * token   아주 작은 분기 배당 + 자사주 (엔비디아형)
 * flex    작은 분기 배당 + 자사주. 투자가 몰린 분기에는 자사주를 멈춘다 (메타·알파벳형)
 * lumpy   배당 없이 자사주만, 사는 분기에 크게 산다 (인튜이티브 서지컬형)
 * offset  배당 없이 직원 주식 보상으로 늘어난 주식만큼만 되산다 (우버형)
 * semi    작은 배당을 반기마다 꾸준히 (헤이코형)
 * special 정기 환원은 없고, 현금이 쌓인 해에만 특별배당 (코스트코의 특별배당에서)
 */
export type GrowthReturn = 'token' | 'flex' | 'lumpy' | 'offset' | 'semi' | 'special';
export type EarnItem = 'eps' | 'rev' | 'gm' | 'op' | 'opm' | 'opex' | 'ocf' | 'fcf' | 'capex';
/** full EPS·매출·매출총이익률 / op 매출·영업이익 / rev 매출만 / kpi 핵심 지표와 매출 / none 분기 가이던스 없음 */
export type GuideKind = 'full' | 'op' | 'rev' | 'kpi' | 'none';
export type EarnBlock = 'guide' | 'result' | 'kpi' | 'segs' | 'return' | 'invest' | 'cash';

export interface Kpi {
  name: string;
  /** 숫자 뒤 단위. '억'이면 금액이고 base는 분기 매출의 배수 */
  unit: string;
  base: number;
  /** 1년 변화율 (%, %p 단위 지표는 1년 변화 %p) */
  grow: number;
  /** 낮을수록 좋은 지표 */
  low?: boolean;
}

export interface EarnStyle {
  stage: EarnStage;
  /** 기사에 싣는 묶음과 순서. 없는 묶음은 싣지 않는다 */
  blocks: EarnBlock[];
  items: EarnItem[];
  guide: GuideKind;
  /** 연 배당수익률 (0이면 배당 없음) */
  dividend: number;
  /** 자사주를 사는 회사인가 */
  buyback: boolean;
  /** 성장주만: 주주환원 방식 */
  ret?: GrowthReturn;
  kpis: Kpi[];
  /** 적자 회사: RE26 4분기 순이익률, 1년에 좋아지는 폭 */
  loss?: { margin: number; perYear: number };
  /** 영업비용 / 매출 (없으면 업종 기준) */
  opex?: number;
  /** 콜 말투. brief는 짧고 건조하다 */
  voice?: 'brief';
  /** CEO 첫마디 */
  open?: string;
}

const STD: EarnItem[] = ['eps', 'rev', 'gm', 'op', 'opm', 'opex', 'ocf'];
const HEAVY: EarnItem[] = ['rev', 'op', 'opm', 'eps', 'fcf'];
const GROW: EarnItem[] = ['rev', 'gm', 'opex', 'op', 'eps'];
const LOSS: EarnItem[] = ['rev', 'gm', 'opex', 'op', 'eps', 'fcf'];

export const EARN_STYLE: Record<string, EarnStyle> = {
  STRK: { stage: 'steady', blocks: ['guide', 'result', 'segs', 'kpi', 'return'], items: STD, guide: 'full', dividend: 0.006, buyback: true, kpis: [{ name: '에너지 구독 도시', unit: '곳', base: 214, grow: 12 }] },
  WYLT: { stage: 'steady', blocks: ['result', 'segs', 'kpi', 'guide', 'return'], items: HEAVY, guide: 'op', dividend: 0.012, buyback: true, kpis: [{ name: '가동 중인 대기 정화기', unit: '기', base: 486, grow: 6 }] },
  KUAT: { stage: 'steady', blocks: ['result', 'kpi', 'segs', 'guide', 'return'], items: HEAVY, guide: 'op', dividend: 0.01, buyback: true, kpis: [{ name: '수주 잔고', unit: '억', base: 9.4, grow: 9 }, { name: '함선 인도', unit: '척', base: 24, grow: 7 }], open: '쿠앗은 약속한 날짜에 배를 내놓는 회사입니다. 이번 분기도 그랬습니다.' },
  ARSK: { stage: 'steady', blocks: ['result', 'kpi', 'segs', 'return'], items: ['eps', 'rev', 'op', 'opm', 'opex'], guide: 'none', dividend: 0.02, buyback: false, kpis: [{ name: '은행 순이자마진', unit: '%', base: 2.4, grow: 0.05 }, { name: '대출 연체율', unit: '%', base: 0.7, grow: 0.03, low: true }] },
  RDA: { stage: 'steady', blocks: ['kpi', 'result', 'guide', 'return'], items: HEAVY, guide: 'kpi', dividend: 0.028, buyback: true, kpis: [{ name: '언옵테늄 출하량', unit: '톤', base: 1320, grow: 4 }, { name: '채굴 원가율', unit: '%', base: 41, grow: -0.6, low: true }] },
  BRAY: { stage: 'growth', blocks: ['result', 'segs', 'kpi', 'guide', 'invest', 'return'], items: GROW, guide: 'rev', dividend: 0.003, buyback: true, ret: 'flex', kpis: [{ name: '연구·양산 계약 잔고', unit: '억', base: 5.2, grow: 14 }] },
  ANHM: { stage: 'steady', blocks: ['guide', 'result', 'segs', 'kpi', 'return'], items: ['eps', 'rev', 'op', 'opm', 'ocf'], guide: 'full', dividend: 0.014, buyback: true, kpis: [{ name: '수주 잔고', unit: '억', base: 5.8, grow: 8 }] },
  MLTC: { stage: 'steady', blocks: ['result', 'segs', 'kpi', 'guide', 'return'], items: HEAVY, guide: 'op', dividend: 0.016, buyback: true, kpis: [{ name: '수주 잔고', unit: '억', base: 7.1, grow: 6 }, { name: '매출 대비 신규 수주', unit: '배', base: 1.1, grow: 1 }] },
  UMBR: { stage: 'steady', blocks: ['guide', 'result', 'segs', 'return'], items: STD, guide: 'full', dividend: 0.018, buyback: true, kpis: [] },
  SHRA: { stage: 'income', blocks: ['result', 'return', 'kpi', 'segs'], items: ['eps', 'rev', 'op', 'ocf', 'capex'], guide: 'none', dividend: 0.045, buyback: false, kpis: [{ name: '전력 판매량', unit: 'TWh', base: 61, grow: 0.6 }, { name: '송전 손실률', unit: '%', base: 5.8, grow: -0.2, low: true }], open: '신라는 미드가르의 불을 한 번도 끄지 않았습니다. 이번 분기도 전력은 안정적으로 공급했습니다.' },
  CYDY: { stage: 'growth', blocks: ['guide', 'result', 'segs', 'kpi', 'invest', 'return'], items: GROW, guide: 'full', dividend: 0.001, buyback: true, ret: 'token', kpis: [{ name: '선주문 잔고', unit: '억', base: 2.9, grow: 19 }] },
  WAYN: { stage: 'income', blocks: ['result', 'segs', 'guide', 'return'], items: STD, guide: 'op', dividend: 0.022, buyback: true, kpis: [], open: '웨인은 요란한 회사가 아닙니다. 고담에서 하기로 한 일을 이번 분기에도 해냈습니다.' },
  TYRL: { stage: 'growth', blocks: ['result', 'kpi', 'segs', 'guide', 'invest', 'return'], items: GROW, guide: 'rev', dividend: 0, buyback: true, ret: 'lumpy', kpis: [{ name: '넥서스 출하', unit: '기', base: 3850, grow: 12 }] },
  LUCH: { stage: 'loss', blocks: ['result', 'kpi', 'segs', 'guide', 'cash'], items: LOSS, guide: 'op', dividend: 0, buyback: false, loss: { margin: -0.16, perYear: 0.05 }, opex: 0.34, kpis: [{ name: '발사', unit: '회', base: 11, grow: 18 }, { name: '호라이즌 달 기지 입주율', unit: '%', base: 78, grow: 2.5 }], open: '화성에 도시를 짓는 일은 분기 단위로 끝나지 않습니다. 그래도 이번 분기에 분명히 앞으로 나아갔습니다.' },
  BIOT: { stage: 'income', blocks: ['result', 'segs', 'kpi', 'return', 'guide'], items: ['eps', 'rev', 'gm', 'op', 'ocf'], guide: 'op', dividend: 0.03, buyback: false, kpis: [{ name: '곡물 출하량', unit: '만 톤', base: 940, grow: 3 }, { name: 'CHOOH2 판매량', unit: '만 배럴', base: 1260, grow: 2 }] },
  ARQB: { stage: 'growth', blocks: ['result', 'segs', 'kpi', 'guide', 'invest', 'return'], items: ['rev', 'op', 'opm', 'eps'], guide: 'rev', dividend: 0.003, buyback: false, ret: 'semi', kpis: [{ name: '에너지 무장 AC 인도', unit: '기', base: 96, grow: 9 }] },
  ORCA: { stage: 'growth', blocks: ['kpi', 'result', 'guide', 'invest'], items: ['rev', 'op', 'eps'], guide: 'kpi', dividend: 0, buyback: false, kpis: [{ name: '궤도 화물 처리량', unit: '만 톤', base: 128, grow: 13 }, { name: 'UNO 하역량', unit: '톤', base: 1290, grow: 5 }] },
  BALM: { stage: 'steady', blocks: ['result', 'segs', 'guide', 'return'], items: HEAVY, guide: 'op', dividend: 0, buyback: true, kpis: [] },
  VISK: { stage: 'growth', blocks: ['result', 'kpi', 'guide'], items: ['rev', 'gm', 'op', 'eps'], guide: 'rev', dividend: 0, buyback: false, kpis: [{ name: '수주 잔고', unit: '억', base: 6.3, grow: 11 }, { name: '준공', unit: '동', base: 73, grow: 10 }] },
  OMNC: { stage: 'loss', blocks: ['result', 'kpi', 'guide', 'cash'], items: ['rev', 'gm', 'op', 'eps', 'fcf'], guide: 'rev', dividend: 0, buyback: false, loss: { margin: -0.06, perYear: 0.045 }, opex: 0.3, kpis: [{ name: '자동화 설비 설치', unit: '대', base: 2140, grow: 15 }, { name: '안전 점검 통과율', unit: '%', base: 98.6, grow: 0.2 }], open: '재상장한 뒤 저희가 지켜 온 약속은 하나입니다. 안전이 먼저고, 흑자 전환이 그다음입니다.' },
  BRGS: { stage: 'income', blocks: ['kpi', 'result', 'segs', 'return'], items: ['rev', 'op', 'eps', 'capex'], guide: 'none', dividend: 0.025, buyback: false, kpis: [{ name: '카이랄 네트워크 연결 거점', unit: '곳', base: 312, grow: 8 }, { name: '도시 간 배송', unit: '만 건', base: 8400, grow: 9 }], open: '끊긴 도시를 다시 잇는 것이 브리지스의 일입니다. 이번 분기에도 연결된 거점이 늘었습니다.' },
  KANG: { stage: 'steady', blocks: ['guide', 'result', 'kpi', 'segs', 'return'], items: STD, guide: 'full', dividend: 0, buyback: true, kpis: [{ name: '수출 비중', unit: '%', base: 57, grow: 2.5 }], open: '경쟁사들이 회의하는 동안 저희는 납품했습니다. 숫자가 그걸 보여 줍니다.' },
  DPHI: { stage: 'growth', blocks: ['result', 'guide', 'return'], items: ['rev', 'op', 'eps'], guide: 'rev', dividend: 0, buyback: true, ret: 'offset', kpis: [{ name: '가동 프린터', unit: '대', base: 164, grow: 11 }], voice: 'brief', open: '바로 숫자부터 말씀드리겠습니다.' },
  VSKA: { stage: 'steady', blocks: ['result', 'kpi', 'segs', 'return'], items: HEAVY, guide: 'none', dividend: 0.015, buyback: false, kpis: [{ name: '스뱌토고르 인도', unit: '기', base: 38, grow: 6 }] },
  OSCP: { stage: 'public', blocks: ['result', 'segs'], items: ['eps', 'rev', 'op'], guide: 'none', dividend: 0, buyback: false, kpis: [], open: '오스코프는 분기 숫자에 끌려다니는 회사가 아닙니다. 그래도 물어보실 테니 숫자를 말씀드리죠.' },
  BLKM: { stage: 'public', blocks: ['result', 'kpi'], items: ['rev', 'op', 'eps'], guide: 'none', dividend: 0, buyback: false, kpis: [{ name: '진행 중인 연구 과제', unit: '건', base: 143, grow: 5 }, { name: '연합 정부 계약 비중', unit: '%', base: 71, grow: -1.5, low: true }], voice: 'brief', open: '연구 일정과 매출 모두 보고드리겠습니다.' },
  TRAT: { stage: 'steady', blocks: ['kpi', 'result', 'guide', 'return'], items: ['rev', 'gm', 'op', 'eps', 'ocf'], guide: 'kpi', dividend: 0, buyback: true, kpis: [{ name: '유료 회원', unit: '만 명', base: 412, grow: 7 }, { name: '분기 해지율', unit: '%', base: 2.1, grow: -0.1, low: true }], open: '플래티넘 회원은 3분 안에. 이 약속을 이번 분기에도 지켰습니다.' },
  APTS: { stage: 'loss', blocks: ['result', 'kpi', 'cash'], items: LOSS, guide: 'none', dividend: 0, buyback: false, loss: { margin: -0.29, perYear: 0.04 }, opex: 0.52, kpis: [{ name: '완료한 시험', unit: '건', base: 1870, grow: 14 }], open: '적자라고들 하시는데, 저희는 과학을 하고 있습니다. 과학에는 돈이 듭니다.' },
  INGT: { stage: 'growth', blocks: ['kpi', 'result', 'segs', 'guide', 'invest'], items: ['rev', 'gm', 'op', 'eps'], guide: 'rev', dividend: 0, buyback: false, kpis: [{ name: '시설 입장객', unit: '만 명', base: 34, grow: 10 }], open: '이슬라 누블라를 다녀간 분들의 표정을 보셨으면 합니다. 저희는 비용을 아끼지 않았습니다.' },
  HELX: { stage: 'growth', blocks: ['result', 'kpi', 'guide', 'return'], items: ['rev', 'op', 'opm', 'eps'], guide: 'rev', dividend: 0, buyback: false, ret: 'special', kpis: [{ name: '방호 계약 시설', unit: '곳', base: 58, grow: 9 }], voice: 'brief', open: '사고 없이 분기를 마쳤습니다. 저희에게는 그게 첫 번째 실적입니다.' },
  // 신규 상장사 (listings/)
  ...listingTable((l) => l.earnStyle),
};

/** 분기 번호 (RE26 4Q = 0) */
export function quarterIndex(q: string): number {
  const m = /^RE(\d+) (\d)Q$/.exec(q)!;
  return Number(m[1]) * 4 + Number(m[2]) - 1 - 107;
}

/** 적자 회사의 그 분기 순이익률. 해마다 좋아져 언젠가 흑자로 돌아선다 */
export function lossMargin(t: string, q: string): number | null {
  const l = EARN_STYLE[t]?.loss;
  return l ? Math.min(0.12, l.margin + (l.perYear * quarterIndex(q)) / 4) : null;
}
