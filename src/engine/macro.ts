// 매크로 탭: 지금 NUCA 시장에 걸려 있는 큰 흐름 (세계관 아크, 대통령 정책·진행 중인 일, 정상회의, 금리·지표 일정, 과거 큰 사건).
// 저장하지 않고 상태와 뉴스로 그때그때 만든다.

import { ACTIVE_ARCS, DORMANT_ARCS, STAGES, type ArcImpact } from './data/arcsInfo';
import { COMPANIES, TICKER_INDEX } from './data/companies';
import { PRESIDENT } from './data/president';
import { pendingLabel, type PendingKind } from './president';
import { HISTORY_EVENTS } from './data/world';
import { DAY } from './calendar';
import { eventsBetween, type CalEvent } from './events';
import { shortName } from './data/nicknames';
import type { ArcStage, MarketState, NewsItem } from './types';
import { pandoraDuration } from './arcs';
import { cmStressLabel, cmStressLevel } from './commodityShock';
import { arcSchedule, initSideArcs, sideDuration, sideEndingName, type ArcScheduleItem, type SideArcKey } from './sideArcs';

export interface ArcView {
  key: string;
  name: string;
  stage: ArcStage;
  /** 엔진이 단계를 실제로 진행시키는 아크인지 */
  live: boolean;
  /** 앞으로 단계가 바뀌는 시각 (시장 참여자는 모른다) */
  schedule: ArcScheduleItem[];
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

const PANDORA_ENDING: Record<string, string> = { A: '나비족 승리', B: 'RDA 강행', C: '공동 관리 협정' };

export interface PendingView {
  kind: PendingKind;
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
  president: { name: string; pending: PendingView[]; approval: number; mood: string; posts: NewsItem[] };
  /** 3주 안의 정상회의 (개막 기준) */
  summits: CalEvent[];
  arcs: ArcView[];
  dormant: { name: string; hint: string; tickers: string[] }[];
  history: { title: string; grade: string; start: string; summary: string }[];
  /** 원자재와 증시 변동성 */
  commodity: {
    stress: number;
    label: string;
    /** 원유 선물 값과 평소 수준 대비 (%) */
    oil: number;
    oilDev: number;
    vib: number;
    uno: number;
    news: NewsItem[];
  };
}

const nameOf = (t: string) => (t in TICKER_INDEX ? shortName(t, COMPANIES[TICKER_INDEX[t]].name) : t);

export function buildMacro(state: MarketState, news: NewsItem[], now: number): MacroView {
  const pand = state.pandora;
  const side = state.sideArcs ?? initSideArcs(state.seed, now);
  const arcs: ArcView[] = ACTIVE_ARCS.map((a) => {
    const isPandora = a.key === 'pandora';
    const sk = a.key as SideArcKey;
    const arc = isPandora ? pand : side[sk];
    const stage: ArcStage = arc.stage;
    return {
      key: a.key,
      name: a.name,
      stage,
      live: true,
      schedule: arcSchedule(arc, isPandora ? pandoraDuration(state.seed) : sideDuration(state.seed, sk)),
      since: arc.stageStart,
      summary: a.summary,
      now: a.stageText[stage] ?? '',
      stages: STAGES,
      endings: a.endings,
      impacts: a.impacts.map((x) => ({ ...x, name: nameOf(x.t) })),
      commodity: a.commodity,
      news: news.filter((n) => n.time <= now && (n.arc === a.name || a.re.test(n.headline))).slice(0, 6),
      past: arc.history.map((h) => ({ branch: isPandora ? (PANDORA_ENDING[h.branch] ?? h.branch) : sideEndingName(sk, h.branch), time: h.time })),
    };
  });

  const p = state.president;
  const pending: PendingView[] = (p?.pending ?? []).map((x) => ({ kind: x.kind, ...pendingLabel(x) }));
  const approval = p?.approval ?? PRESIDENT.approval;
  const mood = approval >= 58 ? '지지율 높음. 법안 통과 가능성이 큰 시기' : approval >= 48 ? '지지율 무난. 의회와 줄다리기' : '지지율 낮음. 법안이 막힐 수 있다';

  const ev = eventsBetween(now, now + 21 * DAY);
  const upcoming = ev.filter((e) => (e.kind === 'macro' || e.kind === 'rate' || e.kind === 'minutes' || e.kind === 'commodity' || e.kind === 'opex' || e.kind === 'futexp') && e.importance >= 2).slice(0, 10);
  const nextRate = eventsBetween(now, now + 60 * DAY).find((e) => e.kind === 'rate') ?? null;

  return {
    rate: state.schedule.policyRate ?? 4.25,
    nextRate,
    upcoming,
    macroNews: news.filter((n) => n.time <= now && n.category === 'macro').slice(0, 8),
    president: { name: PRESIDENT.name, pending, approval, mood, posts: news.filter((n) => n.time <= now && n.category === 'politics').slice(0, 5) },
    summits: ev.filter((e) => e.kind === 'summit' && e.phase === 'open'),
    arcs,
    dormant: DORMANT_ARCS,
    commodity: (() => {
      const stress = cmStressLevel(state);
      const cl = state.futures?.cm.CL;
      return {
        stress,
        label: cmStressLabel(stress),
        oil: cl?.display ?? 0,
        oilDev: cl ? (Math.exp(cl.x) - 1) * 100 : 0,
        vib: state.vib.display,
        uno: state.uno.display,
        news: news.filter((n) => n.time <= now && n.category === 'commodity' && n.importance >= 2).slice(0, 6),
      };
    })(),
    history: HISTORY_EVENTS.filter((h) => h.grade !== 'B').reverse().map((h) => ({ title: h.title, grade: h.grade, start: h.start, summary: h.summary })),
  };
}
