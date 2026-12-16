// 매크로 탭: 지금 NUCA 시장에 걸려 있는 큰 흐름 (세계관 아크, 대통령 위협, 금리·지표 일정, 과거 큰 사건).
// 저장하지 않고 상태와 뉴스로 그때그때 만든다.

import { ACTIVE_ARCS, DORMANT_ARCS, STAGES, type ArcImpact } from './data/arcsInfo';
import { COMPANIES, TICKER_INDEX } from './data/companies';
import { PARTNERS, PRESIDENT } from './data/president';
import { HISTORY_EVENTS } from './data/world';
import { DAY } from './calendar';
import { eventsBetween, type CalEvent } from './events';
import { shortName } from './data/nicknames';
import type { ArcStage, MarketState, NewsItem } from './types';

export interface ArcView {
  key: string;
  name: string;
  stage: ArcStage;
  /** 엔진이 단계를 실제로 진행시키는 아크인지 */
  live: boolean;
  /** 지금 단계에 들어온 시각 (모르면 없음) */
  since?: number;
  summary: string;
  now: string;
  stages: ArcStage[];
  endings: string[];
  impacts: (ArcImpact & { name: string })[];
  commodity: string;
  news: NewsItem[];
  /** 지난 결말 */
  past: { branch: string; time: number }[];
}

export interface ThreatView {
  kind: 'tariff' | 'mega' | 'fed' | 'company';
  label: string;
  detail: string;
}

export interface MacroView {
  rate: number;
  /** 다음 금리 결정 */
  nextRate: CalEvent | null;
  upcoming: CalEvent[];
  /** 최근 거시 뉴스 */
  macroNews: NewsItem[];
  president: { name: string; threats: ThreatView[]; numb: string; posts: NewsItem[] };
  arcs: ArcView[];
  dormant: { name: string; hint: string; tickers: string[] }[];
  history: { title: string; grade: string; start: string; summary: string }[];
}

const nameOf = (t: string) => (t in TICKER_INDEX ? shortName(t, COMPANIES[TICKER_INDEX[t]].name) : t);

export function buildMacro(state: MarketState, news: NewsItem[], now: number): MacroView {
  const pand = state.pandora;
  const arcs: ArcView[] = ACTIVE_ARCS.map((a) => {
    const live = a.key === 'pandora';
    const stage: ArcStage = live ? pand.stage : '전조';
    return {
      key: a.key,
      name: a.name,
      stage,
      live,
      since: live ? pand.stageStart : undefined,
      summary: a.summary,
      now: a.stageText[stage] ?? '',
      stages: STAGES,
      endings: a.endings,
      impacts: a.impacts.map((x) => ({ ...x, name: nameOf(x.t) })),
      commodity: a.commodity,
      news: news.filter((n) => n.time <= now && (live ? n.category === 'arc' || a.re.test(n.headline) : a.re.test(n.headline + n.body))).slice(0, 6),
      past: live ? pand.history.map((h) => ({ branch: h.branch, time: h.time })) : [],
    };
  });

  const p = state.president;
  const threats: ThreatView[] = (p?.threats ?? []).map((th) => {
    if (th.kind === 'company') return { kind: th.kind, label: `${nameOf(th.target)} 저격`, detail: '대통령이 특정 기업을 공개 비판한 상태' };
    if (th.kind === 'fed') return { kind: th.kind, label: `${PRESIDENT.chairNick} 압박`, detail: '금리 인하 요구와 의장 교체 위협' };
    const pt = PARTNERS.find((x) => x.key === th.target);
    return {
      kind: th.kind,
      label: `${pt?.short ?? th.target} ${th.kind === 'mega' ? '초대형 관세' : '관세'} 위협`,
      detail: pt ? `${pt.goods}. 타격: ${pt.hit.map(nameOf).join('·')}` : '',
    };
  });
  const fatigue = p?.fatigue ?? 0;
  const numb = fatigue >= 6 ? '시장이 대통령 말에 많이 무뎌졌다' : fatigue >= 3 ? '반응이 조금씩 무뎌지는 중' : '말 한마디에 크게 반응하는 시기';

  const ev = eventsBetween(now, now + 21 * DAY);
  const upcoming = ev.filter((e) => (e.kind === 'macro' || e.kind === 'rate' || e.kind === 'minutes' || e.kind === 'commodity') && e.importance >= 2).slice(0, 10);
  const nextRate = eventsBetween(now, now + 60 * DAY).find((e) => e.kind === 'rate') ?? null;

  return {
    rate: state.schedule.policyRate ?? 4.25,
    nextRate,
    upcoming,
    macroNews: news.filter((n) => n.time <= now && n.category === 'macro').slice(0, 8),
    president: { name: PRESIDENT.name, threats, numb, posts: news.filter((n) => n.time <= now && n.category === 'politics').slice(0, 5) },
    arcs,
    dormant: DORMANT_ARCS,
    history: HISTORY_EVENTS.filter((h) => h.grade !== 'B').reverse().map((h) => ({ title: h.title, grade: h.grade, start: h.start, summary: h.summary })),
  };
}
