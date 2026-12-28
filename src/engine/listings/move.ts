// 이전 상장 회사를 짧게 적는 틀. 회사마다 다른 것만 적으면 ListingSpec 전체를 만들어 준다.
// 공모 항목은 비워 두고, 재무 숫자는 앱이 쓰는 매출·이익 기준(events.ts revenueConsensus·epsConsensus)과 맞춰 계산한다.
import type { Company, Exposure, SectorCode } from '../data/companies';
import type { Traits } from '../data/companyTraits';
import type { CompanyEventDef, HearingDef, ReviewDef } from '../data/calendarData';
import type { ChainLink, Tier } from '../data/chiral';
import type { EarnStyle } from '../data/earningsStyle';
import type { RelType, Tag } from '../data/world';
import type { ListingSpec, NamePool } from './types';
import { VENUES } from './venues';

/** 기사 한 건: 방향, 충격 % 범위, 제목, 본문, 뒷이야기(stories/dsl.ts 형식). '검토'처럼 다음 기사에서 사실 여부가 드러나면 open */
export interface News {
  s: 1 | -1;
  mag: [number, number];
  h: string;
  b: string;
  next: string;
  tags?: Tag[];
  open?: boolean;
}

export interface Move {
  t: string;
  name: string;
  nick: string;
  en: string;
  aliases: string[];
  sector: SectorCode;
  sector2?: SectorCode;
  /** 시장을 시작할 때(2026-12-14)의 가격과 시가총액(조 NUD) */
  price: number;
  capT: number;
  vib: Exposure;
  uno: Exposure;
  beta: number;
  idio: number;
  growth: number;
  halfLife?: number;
  era: [number, number, number];
  home: string;
  role: string;
  /** NACSQ 첫 거래일 */
  day: string;
  venue: string;
  since?: string;
  past: Record<string, number>;
  /** 유동주식 비율 */
  float?: number;
  oil?: number;
  names?: NamePool;
  about: string;
  /** 대표 이름, 직함, 소개, 한마디 */
  leader: [string, string, string[], string];
  founded: string;
  staff: string;
  facts: [string, string][];
  overview: string[];
  biz: [string, number, string][];
  history: [string, string][];
  risks: [string, string][];
  holders: [string, number][];
  traits: Traits;
  demand: string;
  ups: [string, string, string];
  q: [string, string, string];
  style: Partial<EarnStyle> & Pick<EarnStyle, 'stage' | 'kpis'>;
  news: News[];
  events: Omit<CompanyEventDef, 't'>[];
  hearing: HearingDef;
  review?: ReviewDef;
  /** 관계 [누가, 누구에게, 종류, 비중, 화면 설명] */
  rel: [string, string, RelType, number, string][];
  tags: Partial<Record<Tag, 1 | -1>>;
  tier: Tier;
  makes: string;
  links: ChainLink[];
  logo: { bg: string; svg: string };
  lore: [string[], string[]];
  tale: string;
}

const STYLE: Record<EarnStyle['stage'], Omit<EarnStyle, 'stage' | 'kpis'>> = {
  steady: { blocks: ['result', 'segs', 'kpi', 'guide', 'return'], items: ['eps', 'rev', 'op', 'opm', 'ocf'], guide: 'op', dividend: 0.014, buyback: true },
  income: { blocks: ['result', 'segs', 'kpi', 'return', 'guide'], items: ['eps', 'rev', 'op', 'ocf', 'capex'], guide: 'op', dividend: 0.03, buyback: false },
  growth: { blocks: ['kpi', 'result', 'segs', 'guide', 'invest'], items: ['rev', 'gm', 'opex', 'op', 'eps'], guide: 'rev', dividend: 0, buyback: false },
  loss: { blocks: ['result', 'kpi', 'segs', 'guide', 'cash'], items: ['rev', 'gm', 'opex', 'op', 'eps', 'fcf'], guide: 'rev', dividend: 0, buyback: false },
  public: { blocks: ['result', 'kpi', 'segs'], items: ['rev', 'op', 'eps'], guide: 'none', dividend: 0, buyback: false },
};

/** 뒷이야기를 줄거리 대본으로 묶는다 */
export const scripts = (news: News[]): string => news.map((n) => `@${n.h}${n.open ? ' !' : ''}\n${n.next.trim()}`).join('\n');
export const templates = (news: News[]) => news.map(({ s, mag, h, b, tags }) => ({ h, b, sign: s, mag, ...(tags ? { tags } : {}) }));

/** 최근 세 기간의 [매출, 영업이익, 순이익] (억 NUD) */
export function books(c: Pick<Company, 'capT' | 'growth' | 'idio'>, loss?: EarnStyle['loss']): [string, number, number, number][] {
  const rev = (c.capT * 1e4) / (3 + c.growth * 40);
  const margin = loss ? loss.margin - loss.perYear : (3 + c.growth * 40) / (16 + c.growth * 140 + c.idio * 10);
  return ([['RE24', -2, 1], ['RE25', -1, 1], ['RE26 1~3분기', 0, 0.74]] as const).map(([k, y, part]) => {
    const r = rev * Math.pow(1 + c.growth, y) * part;
    const net = r * (loss ? margin + loss.perYear * y : margin * (1 + 0.03 * y));
    return [k, Math.round(r), Math.round(net / (net > 0 ? 0.78 : 1)), Math.round(net)];
  });
}

export function move(m: Move): ListingSpec {
  const company: Company = {
    ticker: m.t,
    name: m.name,
    sector: m.sector,
    ...(m.sector2 ? { sector2: m.sector2 } : {}),
    price: m.price,
    capT: m.capT,
    weight: Math.round(m.capT * 0.65 * 100) / 100,
    vib: m.vib,
    uno: m.uno,
    beta: m.beta,
    idio: m.idio,
    growth: m.growth,
    halfLife: m.halfLife ?? 1,
    listed: m.day,
    eraAlpha: m.era,
    home: m.home,
    role: m.role,
  };
  const [who, title, bio, quote] = m.leader;
  return {
    transfer: { venue: m.venue, since: m.since ?? '2005-01-03', past: m.past },
    ...(m.oil ? { oil: m.oil } : {}),
    company,
    listDay: m.day,
    range: [m.price, m.price],
    offered: 0,
    greenshoe: 0,
    hype: 0,
    floatAfter: m.float ?? 0.7,
    underwriters: [],
    draftWhen: '',
    peers: {},
    s1: {
      overview: m.overview,
      facts: [['설립', m.founded], ['본사', m.home], ['임직원', m.staff], ['옛 거래소', VENUES[m.venue].name], ...m.facts],
      business: m.biz,
      history: m.history,
      financials: books(company, m.style.loss),
      proceeds: [],
      risks: m.risks,
      holders: m.holders,
      leader: { name: who, title, bio, quote },
    },
    nick: m.nick,
    aliases: m.aliases,
    profile: { en: m.en, leader: `${who} ${title}`, about: m.about },
    traits: m.traits,
    spoke: `${who} ${title}`,
    head: [who, title],
    earnInfo: { segs: m.biz.map(([k, w]) => [k, w]), demand: m.demand, ups: m.ups, q: m.q },
    earnStyle: { ...STYLE[m.style.stage], ...m.style },
    news: templates(m.news),
    stories: scripts(m.news),
    events: m.events,
    hearing: m.hearing,
    ...(m.review ? { review: m.review } : {}),
    relations: m.rel.map(([from, to, type, w]) => ({ from, to, type, w })),
    tags: m.tags,
    chiral: { tier: m.tier, makes: m.makes, links: m.links, relLabels: Object.fromEntries(m.rel.map(([a, b, , , label]) => [`${a}>${b}`, label])) },
    logo: m.logo,
    lore: m.lore,
    tale: m.tale,
    ...(m.names ? { names: m.names } : {}),
  };
}
