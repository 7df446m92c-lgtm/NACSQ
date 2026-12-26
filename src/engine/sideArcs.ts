// 클론 전쟁·와칸다 왕위 계승 아크 (세계관 8장). 판도라 분쟁처럼 엔진이 단계를 실제로 진행한다.
// 전조 → 발화 → 확산 → 정점 → 결말 → 휴면 → 다시 전조.
// 단계 길이는 (시드, 아크, 회차, 단계)로만 정해져서 앞으로의 단계 시각을 미리 계산할 수 있다 (매크로 탭 일정).
// 시장 참여자(뉴스·커뮤니티)는 이 일정을 모른다. 단계가 바뀌는 순간 기사로 처음 알려진다.

import { BAR_MS, DAY, HOUR } from './calendar';
import { Rng, STREAM, strKey } from './rng';
import { emit, type NewsContext } from './news';
import type { Tag } from './data/world';
import type { ArcStage, MarketState } from './types';

const MONTH = 30.44 * DAY;
const WEEK = 7 * DAY;

export type SideArcKey = 'clone' | 'wakanda';
export const SIDE_ARC_KEYS: SideArcKey[] = ['clone', 'wakanda'];
type Live = Exclude<ArcStage, '결말'>;

export interface SideArcState {
  stage: ArcStage;
  stageStart: number;
  stageEnd: number;
  /** 결말 갈래 키 (정점 진입 때 뽑음) */
  branch: string | null;
  history: { branch: string; time: number }[];
  bundleSent: number;
  cycle: number;
}

interface Article {
  at: number;
  source: string;
  certainty: '공식' | '보도' | '루머';
  h: string;
  b: string;
  vib?: number;
  uno?: number;
  /** 국채 10년물 충격 (%p) */
  y10?: number;
  direct?: Record<string, number>;
  importance?: 1 | 2 | 3;
  tags?: { tag: Tag; I: number }[];
  /** 공포 성분: 빨리 반영되고 몇 주에 걸쳐 일부 되돌린다 */
  temp?: boolean;
}

interface Ending {
  name: string;
  articles: Article[];
  /** VIB 균형가 이동 (로그) */
  vibRef?: number;
  uno?: number;
  vib?: number;
}

interface SideArcDef {
  name: string;
  duration: Record<Live, [number, number]>;
  /** 세계 시작 때 전조가 시작된 시각 (시작 시각 기준 며칠 전) */
  initAgo: [number, number];
  /** 세계 시작 뒤 전조가 끝나는 시각 범위 (일) */
  firstIgnite: [number, number];
  bundles: Partial<Record<ArcStage, Article[]>>;
  periodic: Partial<Record<ArcStage, { every: number; items: Article[] }>>;
  endings: Record<string, Ending>;
  /** 정점 진입 때 결말 고르기 */
  pickEnding: (r: Rng, state: MarketState) => string;
}

const WAR: { tag: Tag; I: number }[] = [{ tag: '군사충돌', I: 0.006 }];
const ROUTE: { tag: Tag; I: number }[] = [{ tag: '항로차단', I: 0.005 }];

const DEFS: Record<SideArcKey, SideArcDef> = {
  clone: {
    name: '클론 전쟁',
    duration: {
      휴면: [60 * MONTH, 108 * MONTH],
      전조: [8 * MONTH, 16 * MONTH],
      발화: [1 * MONTH, 2.5 * MONTH],
      확산: [4 * MONTH, 10 * MONTH],
      정점: [2 * WEEK, 5 * WEEK],
    },
    initAgo: [400, 830],
    firstIgnite: [60, 240],
    bundles: {
      발화: [
        { at: 0, source: '소문 게시판', certainty: '루머', h: '[루머] 지오노시스 궤도에 공화국 함대 집결', b: '외곽 항로 관제 기록이 돌고 있다. 원로원은 확인을 거부했다.', vib: 0.03, uno: 0.03, direct: { KUAT: 0.015 } },
        { at: 5 * HOUR, source: '외곽 성계 방송', certainty: '보도', h: '지오노시스 전투 발발… 공화국 클론 군단 첫 투입', b: '두쿠 백작의 독립 성계 연합 드로이드군과 공화국 클론 군단이 지오노시스에서 맞붙었다. 카미노에서 길러진 클론 병력이 처음 실전에 나섰다.', vib: 0.06, uno: 0.08, direct: { KUAT: 0.06, ANHM: 0.04, MLTC: 0.035, TYRL: 0.03, OMNC: -0.05, LUCH: -0.04, BRGS: -0.03 }, importance: 3, tags: WAR, temp: true },
        { at: 1 * DAY, source: '연합 관보', certainty: '공식', h: '팰퍼틴 최고의장, 비상 대권 승인… 공화국 대군 창설', b: '원로원이 비상 대권을 넘겼다. 마스 아메다 부의장이 표결을 이끌었다. NUCA 의회도 동맹 조항에 따라 지원 예산을 논의한다.', direct: { KUAT: 0.03, ANHM: 0.02, MLTC: 0.02, INGT: 0.015 }, importance: 3 },
        { at: 3 * DAY, source: '데일리 뷰글', certainty: '보도', h: '드로이드군 영상 확산… "옴닉 사태 떠오른다"', b: '분리주의 진영의 드로이드 군대 영상이 퍼졌다. 옴닉 사태를 겪은 도시들에서 로봇 규제 청원이 다시 올라왔다.', direct: { OMNC: -0.03, VSKA: 0.015 }, temp: true },
      ],
      확산: [
        { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '분리주의 함대, 외곽 항로 봉쇄 선언', b: '그리버스 장군의 함대가 외곽 개척지로 가는 하이퍼 항로를 막았다. 화물선이 우회 항로로 몰린다.', vib: 0.12, uno: 0.15, direct: { BRGS: -0.05, LUCH: -0.05, ORCA: -0.03, RDA: -0.03, KUAT: 0.03 }, importance: 3, tags: [...WAR, ...ROUTE], temp: true },
        { at: 2 * DAY, source: 'NACSQ 공시', certainty: '공식', h: '쿠앗 드라이브 야드, 베너터급 성간 구축함 대량 수주', b: '공화국 전시 예산으로 베너터급과 어클레메이터급 발주가 확정됐다. 수주 잔고가 사상 최대다.', direct: { KUAT: 0.08, ANHM: 0.02 }, importance: 3 },
        { at: 5 * DAY, source: '연합 관보', certainty: '공식', h: 'NUCA 전시 국채 발행 확대', b: '동맹 지원 예산을 국채로 조달한다. 장기 금리 부담이 커질 수 있다.', direct: { MLTC: 0.02 }, y10: 0.08 },
        { at: 9 * DAY, source: '데일리 뷰글', certainty: '보도', h: '달·화성 기지 경계 격상… 루청 후방 리스크', b: '분리주의 기습 가능성에 달·화성 기지가 비상 태세에 들어갔다.', direct: { LUCH: -0.04, HELX: 0.02 }, temp: true },
      ],
      정점: [
        { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '분리주의 함대, 지구 궤도 접근… 외곽 포위전 정점', b: '그리버스 장군의 기함이 지구 궤도 방어선 근처까지 왔다. 궤도 엘리베이터 운행이 멈췄다.', vib: 0.15, uno: 0.18, direct: { ORCA: -0.06, LUCH: -0.06, BRGS: -0.05, KUAT: 0.04, MLTC: 0.03, ANHM: 0.03 }, importance: 3, tags: [...WAR, ...ROUTE], temp: true },
        { at: 10 * HOUR, source: '브리지스 카이랄 속보', certainty: '보도', h: '궤도 방어선 교전… 카이랄 네트워크 일부 두절', b: '외곽 노드와의 연결이 끊겼다. 전황이 실시간으로 확인되지 않는다.', direct: { BRGS: -0.03 }, temp: true },
      ],
    },
    periodic: {
      전조: {
        every: 16 * DAY,
        items: [
          { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '외곽 개척지 대표들, 공화국 원로원 불참 선언', b: '독립 성계 선언 지지 행성이 늘고 있다.', direct: { KUAT: 0.006 } },
          { at: 0, source: '소문 게시판', certainty: '루머', h: '[루머] 카미노 비밀 발주설 다시 돌아', b: '대규모 배양 설비 발주가 있었다는 이야기다. 확인되지 않았다.', direct: { TYRL: 0.008, INGT: 0.006 } },
          { at: 0, source: '데일리 뷰글', certainty: '보도', h: '외곽 드로이드 공장 위성 사진 공개', b: '테크노 연합 공장 가동률이 크게 올랐다는 분석이다.', direct: { OMNC: -0.008 } },
          { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '두쿠 백작 "개척지는 더 이상 세금을 내지 않겠다"', b: '분리주의 연합의 발언 수위가 높아졌다.', vib: 0.008 },
        ],
      },
      발화: {
        every: 6 * DAY,
        items: [
          { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '외곽 개척지 교전 확대', b: '클론 부대가 분리주의 거점을 하나 더 공격했다.', direct: { KUAT: 0.01, OMNC: -0.008 } },
          { at: 0, source: '연합 관보', certainty: '공식', h: '공화국, 추가 병력 배치 승인', b: '원로원이 전시 예산 증액을 통과시켰다.', direct: { MLTC: 0.01, ANHM: 0.008 } },
        ],
      },
      확산: {
        every: 5 * DAY,
        items: [
          { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '외곽 항로 화물선 또 피격', b: '우회 항로 보험료가 다시 뛰었다.', uno: 0.02, direct: { BRGS: -0.01, ORCA: -0.008 } },
          { at: 0, source: '데일리 뷰글', certainty: '보도', h: '클론 군단 증원 배치… 배양 설비 추가 발주', b: '티렐과 인젠 설비 주문이 늘었다.', direct: { TYRL: 0.012, INGT: 0.01 } },
          { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '분리주의 드로이드군, 개척 행성 두 곳 점령', b: '전선이 넓어지고 있다.', vib: 0.015, direct: { LUCH: -0.01 } },
        ],
      },
    },
    endings: {
      empire: {
        name: '제국 선포',
        vib: 0.05,
        articles: [
          { at: 0, source: '연합 관보', certainty: '공식', h: '팰퍼틴 최고의장, 은하 제국 선포', b: '전쟁 종식과 함께 공화국이 제국으로 재편된다. 비상 대권은 영구화되고 군비 지출은 계속된다.', direct: { KUAT: 0.12, MLTC: 0.06, ANHM: 0.05, BRGS: 0.03, LUCH: 0.03, OMNC: 0.02 }, importance: 3 },
          { at: 6 * HOUR, source: '데일리 뷰글', certainty: '보도', h: '제국 군비 계획 "스타 디스트로이어 시대"', b: '쿠앗 조선소가 차세대 주력함 설계를 맡는다는 보도다.', direct: { KUAT: 0.04 }, importance: 2 },
        ],
      },
      truce: {
        name: '휴전',
        vib: -0.08,
        uno: -0.1,
        articles: [
          { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '공화국·독립 성계 연합 휴전 합의', b: '개척지 자치를 넓히는 조건으로 총성이 멈췄다. 외곽 항로가 다시 열린다.', direct: { KUAT: -0.06, MLTC: -0.04, ANHM: -0.03, BRGS: 0.05, LUCH: 0.05, ORCA: 0.04, OMNC: 0.03, RDA: 0.02 }, importance: 3 },
          { at: 4 * HOUR, source: '데일리 뷰글', certainty: '보도', h: '전쟁 프리미엄 걷히자 방산주 차익 매물', b: '운송·우주 물류주로 돈이 돌았다.', direct: { KUAT: -0.02 }, importance: 2 },
        ],
      },
      split: {
        name: '분리 독립',
        vib: 0.04,
        uno: 0.08,
        articles: [
          { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '외곽 개척지 분리 독립 승인… 항로 관세 신설', b: '독립 성계 연합이 별도 국가로 인정됐다. 외곽 항로에 통행 관세가 붙는다.', direct: { BRGS: -0.05, RDA: -0.04, ORCA: -0.03, LUCH: -0.03, KUAT: -0.02, MLTC: -0.02, OMNC: 0.01 }, importance: 3 },
          { at: 1 * DAY, source: '연합 관보', certainty: '공식', h: 'NUCA, 외곽 무역 협정 재협상 착수', b: '언옵테늄 화물선 항로 비용이 오를 전망이다.', uno: 0.03, importance: 2 },
        ],
      },
    },
    pickEnding: (r) => r.weighted(['empire', 'truce', 'split'], [0.25, 0.45, 0.3]),
  },

  wakanda: {
    name: '와칸다 왕위 계승',
    duration: {
      휴면: [48 * MONTH, 96 * MONTH],
      전조: [6 * MONTH, 14 * MONTH],
      발화: [2 * WEEK, 6 * WEEK],
      확산: [1 * MONTH, 3 * MONTH],
      정점: [4 * DAY, 10 * DAY],
    },
    initAgo: [30, 200],
    firstIgnite: [420, 720],
    bundles: {
      발화: [
        { at: 0, source: '소문 게시판', certainty: '루머', h: '[루머] 자바리 부족, 왕실 의례 불참', b: '음바쿠 부족장이 왕위 도전을 준비한다는 이야기가 돈다.', vib: 0.04 },
        { at: 8 * HOUR, source: '비브라늄 수출청 성명', certainty: '공식', h: '음바쿠, 슈리 여왕에 공개 왕위 도전', b: '자바리 부족장 음바쿠가 전통 의식에 따라 왕위를 요구했다. "비브라늄은 와칸다 밖으로 나가선 안 된다"고 말했다.', vib: 0.1, direct: { STRK: -0.02, MLTC: -0.02, VSKA: -0.02, KUAT: -0.015 }, importance: 3, temp: true },
        { at: 2 * DAY, source: '데일리 뷰글', certainty: '보도', h: '수출청, 다음 분기 쿼터 발표 보류', b: '왕위 문제가 정리될 때까지 신규 계약을 받지 않는다.', vib: 0.05, direct: { STRK: -0.01, ANHM: -0.01 } },
      ],
      확산: [
        { at: 0, source: '비브라늄 수출청 성명', certainty: '공식', h: '와칸다 수출청, 신규 수출 계약 전면 중단', b: '왕위 결투 날짜가 정해질 때까지 모든 신규 계약이 멈춘다. 기존 물량만 나간다.', vib: 0.15, direct: { STRK: -0.03, MLTC: -0.03, VSKA: -0.03, KUAT: -0.025 }, importance: 3, temp: true },
        { at: 3 * DAY, source: '데일리 뷰글', certainty: '보도', h: '비브라늄 사재기… 장갑·하우징 업체 재고 확보전', b: '스타크·밀리테크·볼스카야가 현물 확보에 나섰다는 보도다.', vib: 0.06 },
        { at: 8 * DAY, source: '외곽 성계 방송', certainty: '보도', h: '탈로칸 쿠쿨칸 네이머 "해저 광맥은 별개"', b: '해저 왕국이 중립을 선언했다. 대체 공급 기대가 일부 나온다.', vib: -0.03 },
      ],
      정점: [
        { at: 0, source: '비브라늄 수출청 성명', certainty: '공식', h: '전사 폭포 왕위 결투 거행', b: '슈리 여왕과 음바쿠가 전사 폭포에서 맞선다. 결과가 곧 비브라늄 수출 정책이 된다.', vib: 0.08, importance: 3, temp: true },
      ],
    },
    periodic: {
      전조: {
        every: 18 * DAY,
        items: [
          { at: 0, source: '소문 게시판', certainty: '루머', h: '[루머] 와칸다 왕실 회의에서 고성 오갔다', b: '수출 정책을 두고 부족장들 의견이 갈렸다는 이야기다.', vib: 0.01 },
          { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '자바리 부족, 비브라늄 수출 축소 요구', b: '산악 부족이 수출 확대에 반대하는 성명을 냈다.', vib: 0.012 },
          { at: 0, source: '데일리 뷰글', certainty: '보도', h: '슈리 여왕 "기술 개방은 계속된다"', b: '여왕이 수출 정책 유지를 재확인했다.', vib: -0.008 },
        ],
      },
      확산: {
        every: 6 * DAY,
        items: [
          { at: 0, source: '소문 게시판', certainty: '루머', h: '[루머] 부족장 다수 음바쿠 지지설', b: '확인되지 않았다.', vib: 0.03 },
          { at: 0, source: '외곽 성계 방송', certainty: '보도', h: '도라 밀라제, 여왕 지지 재확인', b: '왕실 근위대가 슈리 여왕 편에 섰다.', vib: -0.025 },
        ],
      },
    },
    endings: {
      open: {
        name: '수출 개방 확대',
        vibRef: Math.log(0.72),
        articles: [
          { at: 0, source: '비브라늄 수출청 성명', certainty: '공식', h: '슈리 여왕 왕위 지켜… 비브라늄 수출 개방 확대', b: '결투에서 이긴 여왕이 수출 쿼터를 늘리겠다고 발표했다. 장갑·하우징 업체 원가 부담이 줄어든다.', direct: { STRK: 0.05, MLTC: 0.04, VSKA: 0.04, KUAT: 0.03, ANHM: 0.02 }, importance: 3 },
        ],
      },
      closed: {
        name: '수출 봉쇄',
        vibRef: Math.log(1.45),
        articles: [
          { at: 0, source: '비브라늄 수출청 성명', certainty: '공식', h: '음바쿠 새 국왕 즉위… 비브라늄 수출 봉쇄', b: '새 국왕이 신규 수출을 막고 기존 계약도 재검토한다. VIB 공급이 크게 줄어든다.', direct: { STRK: -0.06, MLTC: -0.05, VSKA: -0.05, KUAT: -0.04 }, importance: 3, tags: WAR },
          { at: 1 * DAY, source: '데일리 뷰글', certainty: '보도', h: '탈로칸 해저 비브라늄에 눈길', b: '대체 공급원으로 해저 왕국이 거론된다.', vib: -0.02, importance: 2 },
        ],
      },
    },
    // VIB가 이미 비싸면 개방 쪽 압력이 크다
    pickEnding: (r, state) => r.weighted(['open', 'closed'], state.vib.display > 11000 ? [0.72, 0.28] : [0.58, 0.42]),
  },
};

const NEXT: Record<Live, ArcStage> = { 휴면: '전조', 전조: '발화', 발화: '확산', 확산: '정점', 정점: '결말' };

function stageRng(seed: number, key: SideArcKey, cycle: number, stage: ArcStage, salt = 0): Rng {
  return Rng.of(seed, STREAM.arc, strKey(key), cycle, strKey(stage), salt);
}

function sampleDuration(seed: number, key: SideArcKey, cycle: number, stage: Live): number {
  const [lo, hi] = DEFS[key].duration[stage];
  return stageRng(seed, key, cycle, stage, 1).range(lo, hi);
}

export function initSideArcs(seed: number, startTime: number): Record<SideArcKey, SideArcState> {
  const out = {} as Record<SideArcKey, SideArcState>;
  for (const key of SIDE_ARC_KEYS) {
    const d = DEFS[key];
    const r = Rng.of(seed, STREAM.arc, strKey(`${key}-init`));
    const stageStart = startTime - r.range(d.initAgo[0], d.initAgo[1]) * DAY;
    out[key] = { stage: '전조', stageStart, stageEnd: startTime + r.range(d.firstIgnite[0], d.firstIgnite[1]) * DAY, branch: null, history: [], bundleSent: 99, cycle: 0 };
  }
  return out;
}

/** 아크 이름 (기사 arc 필드) */
export const sideArcName = (key: SideArcKey) => DEFS[key].name;
export const sideEndingName = (key: SideArcKey, b: string) => DEFS[key].endings[b]?.name ?? b;

function emitArticle(ctx: NewsContext, key: SideArcKey, a: Article, time: number) {
  emit(ctx, {
    time,
    category: 'arc',
    source: a.source,
    headline: a.h,
    body: a.b,
    certainty: a.certainty,
    importance: a.importance ?? 2,
    direct: a.direct,
    vib: a.vib,
    uno: a.uno,
    y10: a.y10,
    tags: a.tags,
    arc: DEFS[key].name,
    kernel: a.temp ? { J: 0.6, tau: 6 * HOUR, R: 0.45, tauR: 15 * DAY } : undefined,
  });
}

/** 한 바 진행: 단계 전이, 묶음 기사, 주기 기사 */
export function stepSideArcs(ctx: NewsContext): void {
  const { state, t0 } = ctx;
  const t1 = t0 + BAR_MS;
  const seed = state.seed;
  const arcs = (state.sideArcs ??= initSideArcs(seed, t0));
  for (const key of SIDE_ARC_KEYS) {
    const d = DEFS[key];
    const arc = arcs[key];
    if (arc.stage !== '결말' && arc.stageEnd < t1) {
      const next = NEXT[arc.stage as Live];
      const at = Math.max(t0, arc.stageEnd);
      if (next === '결말') {
        const b = arc.branch ?? Object.keys(d.endings)[0];
        const end = d.endings[b];
        if (end.vibRef) state.vib.lnRef += end.vibRef;
        if (end.vib) state.vib.x += end.vib;
        if (end.uno) state.uno.x += end.uno;
        arc.history.push({ branch: b, time: at });
        arc.stage = '결말';
        arc.stageStart = at;
        arc.stageEnd = at + 3 * DAY;
        arc.bundleSent = 0;
      } else {
        arc.stage = next;
        arc.stageStart = at;
        if (next === '전조') arc.cycle++;
        arc.stageEnd = at + sampleDuration(seed, key, arc.cycle, next as Live);
        arc.bundleSent = 0;
        if (next === '정점') arc.branch = d.pickEnding(stageRng(seed, key, arc.cycle, '정점', 7), state);
      }
    } else if (arc.stage === '결말' && arc.stageEnd < t1) {
      arc.stage = '휴면';
      arc.stageStart = arc.stageEnd;
      arc.stageEnd = arc.stageStart + sampleDuration(seed, key, arc.cycle, '휴면');
      arc.branch = null;
      arc.bundleSent = 0;
    }

    const bundle = arc.stage === '결말' && arc.branch ? d.endings[arc.branch].articles : d.bundles[arc.stage];
    if (bundle) {
      while (arc.bundleSent < bundle.length) {
        const a = bundle[arc.bundleSent];
        const time = arc.stageStart + a.at;
        if (time >= t1) break;
        emitArticle(ctx, key, a, Math.max(time, t0));
        arc.bundleSent++;
      }
    }

    const per = d.periodic[arc.stage];
    if (per && t0 - arc.stageStart > DAY) {
      const rng = Rng.of(seed, STREAM.arc, strKey(key), ctx.bar);
      if (rng.chance(BAR_MS / per.every)) emitArticle(ctx, key, rng.pick(per.items), t0 + rng.int(0, 299) * 1000);
    }
  }
}

export interface ArcScheduleItem {
  stage: ArcStage;
  /** 이 단계가 시작되는 시각 */
  at: number;
}

/**
 * 앞으로 단계가 바뀌는 시각 (지금 단계 끝부터 다음 휴면까지).
 * 단계 길이는 시드로만 정해지므로 엔진이 실제로 진행할 시각과 같다.
 */
export function arcSchedule(arc: { stage: ArcStage; stageEnd: number; cycle: number }, durationOf: (stage: Live, cycle: number) => number): ArcScheduleItem[] {
  const out: ArcScheduleItem[] = [];
  let stage = arc.stage;
  let end = arc.stageEnd;
  let cycle = arc.cycle;
  for (let k = 0; k < 6; k++) {
    if (stage === '결말') {
      out.push({ stage: '휴면', at: end });
      break;
    }
    const next = NEXT[stage as Live];
    out.push({ stage: next, at: end });
    if (next === '결말') {
      stage = '결말';
      end += 3 * DAY;
      continue;
    }
    if (next === '전조') cycle++;
    stage = next;
    end += durationOf(next as Live, cycle);
  }
  return out;
}

/** t 시각이 클론 전쟁(발화~정점) 중인가. 시드와 세계가 시작된 시각으로만 정해진다 */
export function cloneWar(seed: number, startTime: number): (t: number) => boolean {
  const plan = arcSchedule(initSideArcs(seed, startTime).clone, sideDuration(seed, 'clone'));
  const from = plan.find((x) => x.stage === '발화')!.at;
  const to = plan.find((x) => x.stage === '결말')!.at;
  return (t) => t >= from && t < to;
}

export const sideDuration = (seed: number, key: SideArcKey) => (stage: Live, cycle: number) => sampleDuration(seed, key, cycle, stage);
