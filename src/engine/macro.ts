// 매크로 탭: 지금 NUCA 시장에 걸려 있는 큰 흐름 (세계관 아크, 대통령 정책·진행 중인 일, 정상회의, 금리·지표 일정, 과거 큰 사건).
// 저장하지 않고 상태와 뉴스로 그때그때 만든다.

import { ALL_ARCS, DORMANT_ARCS, STAGES, type ArcInfo } from './data/arcsInfo';
import { COMPANIES, TICKER_INDEX } from './data/companies';
import { PRESIDENT } from './data/president';
import { pendingLabel, type PendingKind } from './president';
import { HISTORY_EVENTS } from './data/world';
import { DAY } from './calendar';
import { eventsBetween, type CalEvent } from './events';
import { shortName } from './data/nicknames';
import type { ArcStage, ArcState, MarketState, NewsItem } from './types';
import { ARC_OF, SCRIPTS, type ArcAct, type ArcImpact } from './world';
import { ACTS, CAUSES } from './world/saga';
import { pandoraDuration } from './arcs';
import { cmStressLabel, cmStressLevel } from './commodityShock';
import { arcSchedule, sideArcsOf, sideDuration, sideEndingName, type ArcScheduleItem, type SideArcState } from './sideArcs';

export interface ArcView {
  key: string;
  name: string;
  origin: string;
  kind: ArcInfo['kind'];
  stage: ArcStage;
  /** 화면에 쓸 단계 이름 (없으면 단계 그대로) */
  stageName: Partial<Record<ArcStage, string>>;
  /** 결말을 미리 알리지 않는 사건에 쓰는 안내문 */
  secret?: string;
  /** 앞으로 단계가 바뀌는 시각 (시장 참여자는 모른다) */
  schedule: ArcScheduleItem[];
  /** 지금 단계에 들어온 시각 */
  since: number;
  summary: string;
  now: string;
  /** 지금까지 지나온 국면 (오래된 것부터). 마지막이 지금 */
  acts: { name: string; tone: ArcAct['tone']; at: number; text?: string }[];
  /** 터진 뒤 지수·원자재 변화 (%) */
  moves: { k: 'ix' | 'cl' | 'vib' | 'uno'; pct: number }[];
  endings: string[];
  impacts: (ArcImpact & { name: string })[];
  commodity: string;
  news: NewsItem[];
  /** 왜 일어났나. 앞 사건이 끝났으면 그 결말에 맞춘 말 */
  why?: { text: string; from: { key: string; name: string } };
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
  /** 연대기: 막마다 이어지는 사건 (조짐 전의 폭락은 빠져 있다) */
  saga: { name: string; line: string; peak: string; arcs: string[] }[];
  /** 쉬게 했거나 아직 조짐이 없는 사건 */
  dormant: { name: string; origin: string; hint: string; tickers: string[]; paused?: boolean }[];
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

/** 이번 회차에서 그 단계가 시작된 시각. 지난 단계는 지금 단계 시작에서 길이를 빼서 구한다 */
function stageStartOf(state: MarketState, key: string, arc: ArcState | SideArcState, stage: ArcStage): number | undefined {
  const order: ArcStage[] = ['발화', '확산', '정점', '결말'];
  const cur = order.indexOf(arc.stage);
  const to = order.indexOf(stage);
  if (cur < 0 || to > cur) return undefined;
  const dur = key === 'pandora' ? pandoraDuration(state.seed) : sideDuration(state.seed, key);
  let at = arc.stageStart;
  for (let k = cur - 1; k >= to; k--) at -= dur(order[k] as '발화' | '확산' | '정점', arc.cycle);
  return at;
}

const arcName = (key: string) => ALL_ARCS.find((a) => a.key === key)!.name;

/** 연대기에서 그 사건이 일어난 까닭 */
function causeOf(state: MarketState, side: Record<string, SideArcState>, key: string): ArcView['why'] {
  const c = CAUSES[key];
  if (!c) return undefined;
  const end = (c.from === 'pandora' ? state.pandora : side[c.from])?.history.at(-1)?.branch;
  return { text: (end && c.by[end]) || c.base, from: { key: c.from, name: arcName(c.from) } };
}

export function buildMacro(state: MarketState, news: NewsItem[], now: number): MacroView {
  const side = sideArcsOf(state);
  const arcs: ArcView[] = ALL_ARCS.filter((a) => !a.paused).map((a) => {
    const pandora = a.key === 'pandora';
    const arc: ArcState | SideArcState = pandora ? state.pandora : side[a.key];
    const stage: ArcStage = arc.stage;
    const plan = arcSchedule(arc, pandora ? pandoraDuration(state.seed) : sideDuration(state.seed, a.key));
    const mark = 'mark' in arc && stage !== '전조' && stage !== '휴면' ? arc.mark : undefined;
    const acts =
      stage === '전조' || stage === '휴면'
        ? []
        : STAGES.slice(1)
            .flatMap((st) => {
              const from = stageStartOf(state, a.key, arc, st);
              if (from === undefined) return [];
              const own = (a.acts ?? []).filter((x) => x.stage === st).map(({ name, tone, day, text }) => ({ name, tone, at: from + day * DAY, text }));
              // 국면을 따로 적지 않은 단계는 단계 이름으로 한 줄
              return own[0]?.at === from ? own : [{ name: a.stageName?.[st] ?? st, tone: (st === '결말' ? 'flat' : a.kind === '호황' ? 'good' : 'bad') as ArcAct['tone'], at: from, text: undefined }, ...own];
            })
            .filter((x) => x.at <= now);
    const act = acts[acts.length - 1];
    return {
      key: a.key,
      name: a.name,
      origin: a.origin,
      kind: a.kind,
      stage,
      stageName: a.stageName ?? {},
      secret: a.secret ?? (stage === '전조' ? a.hush : undefined),
      why: causeOf(state, side, a.key),
      schedule: a.hush && stage === '전조' ? [] : a.secret ? plan.slice(0, plan.findIndex((x) => x.stage === '발화') + 1) : plan,
      since: arc.stageStart,
      summary: a.summary,
      now: stage === '휴면' && !arc.history.length ? '아직 조짐이 없어요.' : (stage !== '결말' && act?.text) || (a.stageText[stage] ?? ''),
      acts,
      moves: mark
        ? [
            { k: 'ix' as const, pct: (state.index.level / mark.ix - 1) * 100 },
            { k: 'cl' as const, pct: mark.cl ? ((state.futures?.cm.CL.display ?? mark.cl) / mark.cl - 1) * 100 : 0 },
            { k: 'vib' as const, pct: (state.vib.display / mark.vib - 1) * 100 },
            { k: 'uno' as const, pct: (state.uno.display / mark.uno - 1) * 100 },
          ]
        : [],
      endings: a.secret ? [] : a.endings ?? Object.values(SCRIPTS[a.key].endings).map((e) => e.name),
      impacts: a.impacts.filter((x) => x.t in TICKER_INDEX).map((x) => ({ ...x, name: nameOf(x.t) })),
      commodity: a.commodity,
      news: news.filter((n) => n.time <= now && (n.arc === a.name || a.re?.test(n.headline))).slice(0, 30),
      past: arc.history.map((h) => ({ branch: pandora ? (PANDORA_ENDING[h.branch] ?? h.branch) : sideEndingName(a.key, h.branch), time: h.time })),
    };
  });

  // 날짜를 미리 알리지 않는 폭락은 조짐이 보인 뒤에만 나온다
  const shown = arcs.filter((a) => a.stage !== '휴면' || a.past.length > 0 || !(a.key in ARC_OF) || !ARC_OF[a.key].hush);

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
    arcs: shown,
    saga: ACTS.map((x) => ({ name: x.name, line: x.line, peak: x.peak, arcs: x.arcs.filter((k) => shown.some((a) => a.key === k)) })),
    dormant: [...ALL_ARCS.filter((a) => a.paused).map((a) => ({ name: a.name, origin: a.origin, hint: a.paused!, tickers: a.impacts.map((x) => x.t), paused: true })), ...DORMANT_ARCS],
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
