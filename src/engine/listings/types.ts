// 신규 상장 한 건을 적는 자료 형식. 회사 하나에 파일 하나(예: cylf.ts)를 만들고 index.ts 목록에 넣으면
// 상장 일정·기사·공모가·첫 거래·지수 편입·실적·커뮤니티·화면이 모두 여기서 나온다. 만드는 순서는 docs/LISTING.md.
import type { Company } from '../data/companies';
import type { Traits } from '../data/companyTraits';
import type { Profile } from '../data/profiles';
import type { EarnInfo } from '../data/earningsData';
import type { EarnStyle } from '../data/earningsStyle';
import type { CompanyTemplate } from '../data/newsTemplates';
import type { CompanyEventDef, HearingDef, ReviewDef } from '../data/calendarData';
import type { Relation, Tag } from '../data/world';
import type { Tier, ChainLink } from '../data/chiral';

/** 상장 단계. 순서와 간격은 실제 미국 상장 절차를 따른다 (schedule.ts) */
export type NamePool = 'jp' | 'ru' | 'ko';

/** 앞의 넷은 다른 거래소에서 옮겨 오는 이전 상장, 나머지는 공모 상장 단계 */
export type IpoStage = 'deal' | 'notice' | 'approve' | 'last' | 'draft' | 's1' | 'review' | 'road' | 'range' | 'effective' | 'price' | 'quote' | 'cross' | 'close' | 'green' | 'quiet' | 'unlock';

/** 증권신고서(S-1)에서 화면에 보여 주는 내용 */
export interface S1 {
  /** 회사가 하는 일 (문단) */
  overview: string[];
  /** 기본 정보 [항목, 값] */
  facts: [string, string][];
  /** 사업 부문 [이름, 매출 비중, 설명]. 비중은 earnInfo.segs와 같게 */
  business: [string, number, string][];
  /** 지나온 길 [때, 내용] */
  history: [string, string][];
  /** 재무 [기간, 매출, 영업이익, 순이익] 억 NUD */
  financials: [string, number, number, number][];
  /** 공모 자금 쓰임 [항목, 비중] */
  proceeds: [string, number][];
  /** 위험 요인 [제목, 설명] */
  risks: [string, string][];
  /** 상장 뒤 지분 [이름, 비중] */
  holders: [string, number][];
  leader: { name: string; title: string; bio: string[]; quote?: string };
}

/** 다른 거래소에서 옮겨 오는 회사. 새 주식을 팔지 않고, 옛 거래소에서 거래된 과거 차트가 함께 넘어온다 */
export interface Transfer {
  /** 옛 거래소 (venues.ts) */
  venue: string;
  /** 옛 거래소에 상장한 날. 과거 차트가 여기서 시작한다 (빠르면 2005-01-03) */
  since: string;
  /** 지난 사건 때의 총 반응 (world.ts HISTORY_EVENTS 번호 → 등락) */
  past: Record<string, number>;
}

export interface ListingSpec {
  /** 있으면 이전 상장. 공모 항목(range, offered, underwriters 따위)은 쓰지 않는다 */
  transfer?: Transfer;
  /** 원유 1% 변화에 더 움직이는 폭 (업종 기본값에 더한다) */
  oil?: number;
  /** 종목 자료. price = 공모가 희망 범위의 가운데, listed = listDay */
  company: Company;
  /** 첫 거래일 (뉴욕 날짜). 나머지 일정은 모두 이 날짜에서 계산한다 */
  listDay: string;
  /** 처음 써내는 공모가 희망 범위 (NUD) */
  range: [number, number];
  /** 새로 파는 주식 (주) */
  offered: number;
  /** 초과배정 옵션 비율 (미국 관행 15%) */
  greenshoe: number;
  /** 공모 인기 −1~1. 0이면 보통 */
  hype: number;
  /** 보호예수가 풀린 뒤 유동주식 비율 */
  floatAfter: number;
  /** 주관사 (첫 번째가 대표 주관사) */
  underwriters: string[];
  /** 비공개 초안을 낸 때 (기사 문구) */
  draftWhen: string;
  /** 상장 소식에 함께 움직이는 회사 (로그수익률). 상장 신청서가 공개될 때 기준 */
  peers: Record<string, number>;
  /** 첫 실적의 회사 전망 (매출 억 NUD, EPS NUD) */
  firstQuarter?: { rev: number; eps: number };
  s1: S1;
  /** 단계별 기사 덧붙임. 없으면 공통 문장만 쓴다 */
  notes?: Partial<Record<IpoStage, string>>;

  // ── 상장한 뒤 일상에 쓰는 자료 ──
  nick: string;
  /** 로고를 불러올 때 알아보는 다른 이름 */
  aliases: string[];
  profile: Profile;
  traits: Traits;
  /** 기사·청문회에 나오는 발언자 */
  spoke: string;
  /** 어닝콜 대표 [이름, 직함] */
  head: [string, string];
  earnInfo: EarnInfo;
  earnStyle: EarnStyle;
  news: CompanyTemplate[];
  /** 기사마다 이어지는 줄거리 (stories/dsl.ts 형식). 여기 없으면 stories/에 따로 적는다 */
  stories?: string;
  /** 커뮤니티 한마디 [좋은 소식, 나쁜 소식] (talk/lore.ts) */
  lore?: [string[], string[]];
  /** 회사의 지난 이야기 (data/companyPast.ts) */
  tale?: string;
  /** 기사에 나오는 임원 이름을 어느 지역식으로 짓나. 없으면 두루 섞는다 */
  names?: NamePool;
  events: Omit<CompanyEventDef, 't'>[];
  hearing: HearingDef;
  review?: ReviewDef;
  /** 기업 관계. 이 회사의 티커가 한쪽에 들어가야 한다 */
  relations: Relation[];
  /** 사건 종류에 대한 반응 방향 */
  tags: Partial<Record<Tag, 1 | -1>>;
  chiral: { tier: Tier; makes: string; links: ChainLink[]; relLabels: Record<string, string> };
  /** 로고: 64×64 안에 그리는 SVG 조각. 원작 공식 로고는 쓰지 않는다 */
  logo: { bg: string; svg: string };
}
