// 세계 사건 진행기. 사건 대본은 world/, 판도라 분쟁만 arcs.ts에 따로 있다.
// 휴면 → 전조 → 발화 → 확산 → 정점 → 결말 → 다시 휴면.
// 단계 길이는 (시드, 사건, 회차, 단계)로만 정해져서 앞으로의 단계 시각을 미리 계산할 수 있다 (매크로 탭 일정).
// 시장 참여자(뉴스·커뮤니티)는 이 일정을 모른다. 단계가 바뀌는 순간 기사로 처음 알려진다.
// ARC_FROM 전에는 예전 사건(클론 전쟁·와칸다)의 전조 기사만 그때 그대로 낸다.

import { BAR_MS, DAY, HOUR, etToUtc } from './calendar';
import { COMPANIES, TICKER_INDEX } from './data/companies';
import { Rng, STREAM, strKey } from './rng';
import { emit, type NewsContext } from './news';
import { ARC_FROM, ARC_OF, SCRIPTS, WORLD_ARCS } from './world';
import type { Drift, WorldArticle } from './world/dsl';
import type { WorldArc } from './world/types';
import { initPandora, pandoraDuration } from './arcs';
import type { ArcStage, ArcState, MarketState } from './types';

const MONTH = 30.44 * DAY;
/** 쉬는 사건의 끝 시각 */
const NEVER = 8.64e15;

/** 결말 기사가 이어지는 시간 */
const ENDING = 3 * DAY;
/** 충격 회복의 시상수. 보통 사건은 한두 달, 초대형은 반년 이상에 걸쳐 회복한다 */
const HEAL = { 보통: 18 * DAY, 초대형: 75 * DAY };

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
  /** 다음에 터질 시각 */
  ignite?: number;
  /** 터진 순간의 지수와 원자재 값 (매크로 탭의 '터진 뒤' 변화) */
  mark?: { ix: number; cl: number; vib: number; uno: number };
  /** 이번 회차에 이미 낸 수시 기사 번호 */
  used?: number[];
  /** 지난 결말 뒤에 낸 뒷이야기 수 */
  echo?: number;
}

const NEXT: Record<Live, ArcStage> = { 휴면: '전조', 전조: '발화', 발화: '확산', 확산: '정점', 정점: '결말' };

function stageRng(seed: number, key: string, cycle: number, stage: ArcStage, salt = 0): Rng {
  return Rng.of(seed, STREAM.arc, strKey(key), cycle, strKey(stage), salt);
}

function sampleDuration(seed: number, key: string, cycle: number, stage: Live): number {
  const [lo, hi] = ARC_OF[key].duration[stage];
  return stageRng(seed, key, cycle, stage, 1).range(lo, hi) * MONTH;
}

/** 위기와 위기 사이를 띄우는 최소 날수 */
const GAP = 30 * DAY;
type Window = { from: number; to: number };

/** 터진 뒤 마무리까지 걸리는 시간 */
const liveSpan = (seed: number, key: string, cycle: number): number =>
  (['발화', '확산', '정점'] as const).reduce((a, st) => a + sampleDuration(seed, key, cycle, st), ENDING);

/** 판도라 분쟁이 터져 있는 때 (앞으로 몇 회차) */
function pandoraWindows(seed: number, arc: ArcState): Window[] {
  const dur = pandoraDuration(seed);
  const out: Window[] = [];
  let stage = arc.stage;
  let end = arc.stageEnd;
  let cycle = arc.cycle;
  let from = stage === '휴면' || stage === '전조' ? 0 : arc.stageStart;
  while (out.length < 8) {
    if (stage === '결말') {
      out.push({ from, to: end });
      stage = '휴면';
      end += dur('휴면', cycle);
      continue;
    }
    const next = NEXT[stage];
    if (next === '전조') cycle++;
    if (next === '발화') from = end;
    stage = next;
    end += next === '결말' ? ENDING : dur(next as Live, cycle);
  }
  return out;
}

/** from 뒤로 span만큼 비어 있고 앞뒤로 GAP이 남는 첫 자리 */
export function freeSlot(from: number, span: number, busy: Window[]): number {
  let t = from;
  for (const w of [...busy].sort((a, b) => a.from - b.from)) if (t < w.to + GAP && t + span + GAP > w.from) t = Math.max(t, w.to + GAP);
  return t;
}

/** 다른 위기들이 차지한 때 */
function busyWindows(seed: number, arcs: Record<string, SideArcState>, pandora: ArcState, except: string): Window[] {
  const out = pandoraWindows(seed, pandora);
  for (const a of WORLD_ARCS) {
    const s = arcs[a.key];
    if (!s || a.key === except || a.apart || a.paused) continue;
    if (s.ignite !== undefined) out.push({ from: s.ignite, to: s.ignite + liveSpan(seed, a.key, s.stage === '휴면' ? s.cycle + 1 : s.cycle) });
    else if (s.stage !== '휴면' && s.stage !== '전조') {
      const end = s.stage === '결말' ? s.stageEnd : arcSchedule(s, sideDuration(seed, a.key)).find((x) => x.stage === '결말')!.at + ENDING;
      out.push({ from: s.stageStart, to: end });
    }
  }
  return out;
}

/** 세계 사건의 첫 일정. 세계가 ARC_FROM보다 먼저 시작했으면 ARC_FROM부터 센다 */
export function initSideArcs(seed: number, startTime: number, pandora: ArcState = initPandora(seed, startTime)): Record<string, SideArcState> {
  const base = Math.max(startTime, ARC_FROM);
  const out: Record<string, SideArcState> = {};
  // 첫 위기는 두 달 반쯤 뒤. 그다음부터는 앞 사건이 끝나고 한두 달 쉰다
  let cursor = base + Rng.of(seed, STREAM.arc, strKey('first-crisis')).range(68, 76) * DAY;
  const afterOf = (x: { key: string; start?: true }) => out[x.key].ignite! + (x.start ? 0 : liveSpan(seed, x.key, 0));
  for (const a of WORLD_ARCS) {
    const r = Rng.of(seed, STREAM.arc, strKey(`${a.key}-first`));
    const s: SideArcState = { stage: '휴면', stageStart: base, stageEnd: NEVER, branch: null, history: [], bundleSent: 0, cycle: -1 };
    if (a.paused) {
      out[a.key] = s;
      continue;
    }
    if (a.apart) {
      const on = a.first.on && etToUtc({ y: a.first.on[0], m: a.first.on[1], d: a.first.on[2] }, a.first.on[3]);
      const after = a.first.after;
      const from = after ? afterOf(after) : base;
      const days = r.range(...(after?.days ?? a.first.range!));
      s.ignite = on && on > base + 20 * DAY ? on : from + days * DAY;
    } else {
      const span = liveSpan(seed, a.key, 0);
      const after = a.first.after;
      if (after) cursor = Math.max(cursor, afterOf(after) + r.range(...after.days) * DAY);
      s.ignite = freeSlot(cursor, span, busyWindows(seed, out, pandora, a.key));
      cursor = s.ignite + span + r.range(30, 50) * DAY;
    }
    out[a.key] = s;
    const omen = s.ignite - r.range(...a.first.lead) * DAY;
    if (omen > base) {
      s.stageEnd = omen;
      continue;
    }
    // 조짐은 세계가 시작되기 전부터 있었다
    s.stage = '전조';
    s.stageStart = omen;
    s.stageEnd = s.ignite;
    s.cycle = 0;
    s.bundleSent = 99;
  }
  return out;
}

/** 지금 상태의 세계 사건 일정. 아직 ARC_FROM 전이면 앞으로 쓸 일정을 돌려준다 */
export const sideArcsOf = (state: MarketState): Record<string, SideArcState> => (state.arcsV === 2 && state.sideArcs ? state.sideArcs : initSideArcs(state.seed, 0, state.pandora));

export const sideEndingName = (key: string, b: string) => SCRIPTS[key]?.endings[b]?.name ?? b;

/** {12~30}은 그 사이 숫자, {7}은 그대로 7 */
function fillNumbers(s: string, r: Rng): string {
  return s.replace(/\{([\d.]+)(?:~(\d+))?\}/g, (_, a: string, b?: string) => {
    if (!b) return a;
    const step = Number(a) >= 1000 ? 100 : Number(a) >= 100 && Number(a) % 10 === 0 ? 10 : 1;
    const v = r.int(Math.ceil(Number(a) / step), Math.floor(Number(b) / step)) * step;
    return v >= 1000 ? v.toLocaleString('en-US') : String(v);
  });
}

/** 그 사건의 마지막 결말 갈래 (판도라는 A·B·C) */
const lastEnd = (state: MarketState, key: string): string | undefined => (key === 'pandora' ? state.pandora : state.sideArcs?.[key])?.history.at(-1)?.branch;
const fits = (state: MarketState, a: WorldArticle): boolean => !a.when || a.when.ends.includes(lastEnd(state, a.when.key) ?? '');

/** 결말을 뽑는다. 앞 사건의 결말이 무게를 기울인다 */
export function pickEnding(def: WorldArc, r: Rng, state: MarketState): string {
  if (!def.ends) return def.ending!(r, state);
  const w = { ...def.ends };
  for (const [on, mul] of Object.entries(def.sway ?? {})) {
    const [key, end] = on.split('=');
    if (lastEnd(state, key) === end) for (const [k, m] of Object.entries(mul)) w[k] *= m;
  }
  return r.weighted(Object.keys(w), Object.values(w));
}

/** 상장한 회사만 남긴다 */
const listed = (d: Record<string, number>) => Object.fromEntries(Object.entries(d).filter(([t]) => t in TICKER_INDEX));

function emitArticle(ctx: NewsContext, key: string, a: WorldArticle, time: number, r: Rng) {
  const direct = listed(a.direct);
  const item = emit(ctx, {
    time,
    category: 'arc',
    source: a.source,
    headline: fillNumbers(a.h, r),
    body: fillNumbers(a.b, r),
    certainty: a.certainty,
    importance: a.importance,
    direct,
    vib: a.vib,
    uno: a.uno,
    cm: a.cl ? { CL: a.cl } : undefined,
    y2: a.y2,
    y10: a.y10,
    market: a.mkt,
    tags: a.tags,
    arc: ARC_OF[key].name,
    fade: a.fix ? undefined : HEAL[ARC_OF[key].scale ?? '보통'],
    kernel: a.temp ? { J: 0.6, tau: 6 * HOUR, R: 0.45, tauR: 15 * DAY } : undefined,
    fundamental: a.fix ? Object.fromEntries(Object.entries(direct).map(([t, v]) => [t, v * 0.6])) : undefined,
  });
  const stage = ctx.state.sideArcs![key].stage;
  item.talk = a.talk ?? ARC_OF[key].talk ?? (stage === '결말' ? 'arc-end' : stage === '전조' ? `arc-${key}-eve` : `arc-${key}`);
  if (a.vibRef) ctx.state.vib.lnRef += a.vibRef;
}

// ── ARC_FROM 전에 나간 전조 기사 (고치지 말 것. 이미 나온 기사다) ──
type Old = [source: string, certainty: '보도' | '루머', h: string, b: string, fx: { vib?: number; direct?: Record<string, number> }];
const OLD_OMENS: { key: string; name: string; every: number; items: Old[] }[] = [
  {
    key: 'clone',
    name: '클론 전쟁',
    every: 16 * DAY,
    items: [
      ['외곽 성계 방송', '보도', '외곽 개척지 대표들, 공화국 원로원 불참 선언', '독립 성계 선언 지지 행성이 늘고 있다.', { direct: { KUAT: 0.006 } }],
      ['소문 게시판', '루머', '[루머] 카미노 비밀 발주설 다시 돌아', '대규모 배양 설비 발주가 있었다는 이야기다. 확인되지 않았다.', { direct: { TYRL: 0.008, INGT: 0.006 } }],
      ['데일리 뷰글', '보도', '외곽 드로이드 공장 위성 사진 공개', '테크노 연합 공장 가동률이 크게 올랐다는 분석이다.', { direct: { OMNC: -0.008 } }],
      ['외곽 성계 방송', '보도', '두쿠 백작 "개척지는 더 이상 세금을 내지 않겠다"', '분리주의 연합의 발언 수위가 높아졌다.', { vib: 0.008 }],
    ],
  },
  {
    key: 'wakanda',
    name: '와칸다 왕위 계승',
    every: 18 * DAY,
    items: [
      ['소문 게시판', '루머', '[루머] 와칸다 왕실 회의에서 고성 오갔다', '수출 정책을 두고 부족장들 의견이 갈렸다는 이야기다.', { vib: 0.01 }],
      ['외곽 성계 방송', '보도', '자바리 부족, 비브라늄 수출 축소 요구', '산악 부족이 수출 확대에 반대하는 성명을 냈다.', { vib: 0.012 }],
      ['데일리 뷰글', '보도', '슈리 여왕 "기술 개방은 계속된다"', '여왕이 수출 정책 유지를 재확인했다.', { vib: -0.008 }],
    ],
  },
];

function stepOldOmens(ctx: NewsContext): void {
  for (const d of OLD_OMENS) {
    const rng = Rng.of(ctx.state.seed, STREAM.arc, strKey(d.key), ctx.bar);
    if (!rng.chance(BAR_MS / d.every)) continue;
    const [source, certainty, headline, body, fx] = rng.pick(d.items);
    emit(ctx, { time: ctx.t0 + rng.int(0, 299) * 1000, category: 'arc', source, headline, body, certainty, importance: 2, arc: d.name, ...fx });
  }
}

/** 그 단계(또는 결말)에 들어간 지 age가 지난 바에서 하루치 흐름을 낼 때가 됐으면 그 흐름과 하루 몫(0~1)을 돌려준다 */
export function driftShare(d: Drift, age: number): number {
  if (age < d.from || age >= d.to) return 0;
  const k = Math.floor((age - d.from) / BAR_MS);
  if (k % (DAY / BAR_MS) !== 0) return 0;
  return Math.min(DAY, d.to - age) / (d.to - d.from);
}

/** 하루치 흐름을 값과 기업 가치에 같이 더한다. 하루에 걸쳐 스며들어 기사 충격처럼 튀지 않는다 */
function applyDrift(state: MarketState, d: Drift, share: number, t0: number): void {
  COMPANIES.forEach((c, i) => {
    const A = (d.mkt * c.beta + (d.direct[c.ticker] ?? 0)) * share;
    if (!A || !state.stocks[i]) return;
    state.stocks[i].lnV += A;
    state.impulses.push({ target: i, A, J: 0, tau: DAY, R: 0, tauR: DAY, t0 });
  });
}

/** 한 바 진행: 단계 전이, 묶음 기사, 수시 기사 */
export function stepSideArcs(ctx: NewsContext): void {
  const { state, t0 } = ctx;
  if (t0 < ARC_FROM) return stepOldOmens(ctx);
  const t1 = t0 + BAR_MS;
  const seed = state.seed;
  if (state.arcsV !== 2) {
    state.sideArcs = initSideArcs(seed, t0, state.pandora);
    state.arcsV = 2;
  }
  for (const def of WORLD_ARCS) {
    const key = def.key;
    const arc = state.sideArcs![key];
    if (!arc || def.paused) continue;
    const script = SCRIPTS[key];
    if (arc.stageEnd < t1) {
      const at = Math.max(t0, arc.stageEnd);
      if (arc.stage === '결말') {
        arc.stage = '휴면';
        arc.stageStart = arc.stageEnd;
        // 다음 회차도 다른 위기와 겹치지 않는 자리에 놓는다
        const omen = sampleDuration(seed, key, arc.cycle + 1, '전조');
        const from = arc.stageStart + sampleDuration(seed, key, arc.cycle, '휴면') + omen;
        arc.ignite = def.apart ? from : freeSlot(from, liveSpan(seed, key, arc.cycle + 1), busyWindows(seed, state.sideArcs!, state.pandora, key));
        arc.stageEnd = arc.ignite - omen;
        arc.branch = null;
      } else {
        const next = NEXT[arc.stage];
        arc.stage = next;
        arc.stageStart = at;
        if (next === '결말') {
          arc.branch ??= Object.keys(script.endings)[0];
          arc.history.push({ branch: arc.branch, time: at });
          arc.echo = 0;
          arc.stageEnd = at + ENDING;
        } else {
          if (next === '전조') {
            arc.cycle++;
            arc.used = [];
          }
          arc.stageEnd = next === '전조' && arc.ignite !== undefined ? arc.ignite : at + sampleDuration(seed, key, arc.cycle, next as Live);
          if (next === '발화') {
            arc.ignite = undefined;
            arc.mark = { ix: state.index.level, cl: state.futures?.cm.CL.display ?? 0, vib: state.vib.display, uno: state.uno.display };
          }
          if (next === '정점') arc.branch = pickEnding(def, stageRng(seed, key, arc.cycle, '정점', 7), state);
        }
      }
      arc.bundleSent = 0;
    }

    const bundle = arc.stage === '결말' && arc.branch ? script.endings[arc.branch].articles : script.bundles[arc.stage];
    while (bundle && arc.bundleSent < bundle.length) {
      const a = bundle[arc.bundleSent];
      const time = arc.stageStart + a.at;
      if (time >= t1) break;
      if (fits(state, a)) emitArticle(ctx, key, a, Math.max(time, t0), stageRng(seed, key, arc.cycle, arc.stage, 100 + arc.bundleSent));
      arc.bundleSent++;
    }

    const age = t0 - arc.stageStart;
    const last = arc.history[arc.history.length - 1];
    while (last && arc.echo !== undefined && arc.echo < script.echo.length) {
      const a = script.echo[arc.echo];
      const time = last.time + a.at;
      if (time >= t1) break;
      if (fits(state, a)) emitArticle(ctx, key, { ...a, talk: a.talk ?? 'arc-after' }, Math.max(time, t0), stageRng(seed, key, arc.cycle, '휴면', 300 + arc.echo));
      arc.echo++;
    }
    for (const d of script.drifts) {
      if (d.stage === '결말' ? last?.branch !== d.branch : d.stage !== arc.stage) continue;
      const share = driftShare(d, d.stage === '결말' ? t0 - last!.time : age);
      if (share > 0) applyDrift(state, d, share, t0);
    }
    let first = 0;
    for (const per of script.periodic) {
      const from = first;
      first += per.items.length;
      if (per.stage !== arc.stage || age < per.from || age >= per.to) continue;
      const rng = Rng.of(seed, STREAM.arc, strKey(key), ctx.bar);
      if (!rng.chance(BAR_MS / per.every)) continue;
      // 같은 기사는 한 회차에 한 번만
      const used = (arc.used ??= []);
      const left = per.items.map((_, k) => from + k).filter((k) => !used.includes(k) && fits(state, per.items[k - from]));
      if (!left.length) continue;
      const k = rng.pick(left);
      used.push(k);
      emitArticle(ctx, key, per.items[k - from], t0 + rng.int(0, 299) * 1000, rng);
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
export function arcSchedule(arc: { stage: ArcStage; stageEnd: number; cycle: number; ignite?: number }, durationOf: (stage: Live, cycle: number) => number): ArcScheduleItem[] {
  const out: ArcScheduleItem[] = [];
  if (arc.stageEnd >= NEVER) return out;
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
      end += ENDING;
      continue;
    }
    if (next === '전조') cycle++;
    stage = next;
    end = next === '전조' && arc.ignite !== undefined ? arc.ignite : end + durationOf(next as Live, cycle);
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

export const sideDuration = (seed: number, key: string) => (stage: Live, cycle: number) => sampleDuration(seed, key, cycle, stage);
