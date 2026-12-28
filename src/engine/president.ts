// NUCA 대통령 브리짓 스트랜드의 성명·연설과 정상회의가 시장을 움직이는 엔진.
// 인물·규칙은 data/president.ts 머리 주석을 따른다.
//
// 바(5분)마다:
// 1) 일정(연설·회견, events.ts의 'president')이 오면 성명을 낸다.
// 2) 정상회의(events.ts의 'summit')는 개막 날 기대, 폐막 날 결과(합의·예상대로·불발)를 낸다.
// 3) 진행 중인 일(의회 표결·감사·테러 대응·건강 브리핑)의 결말 시각이 오면 결과를 낸다.
// 4) 업무 시간에 몰린 포아송 과정으로 새 성명을 낸다. SNS가 없어 새벽·주말 글은 드물다.
// 같은 시드·같은 바면 언제 계산해도 같은 결과가 나온다.

import { shortName } from './data/nicknames';
import { COMPANIES, TICKER_INDEX } from './data/companies';
import {
  AUDITS,
  AUDIT_CLEAR,
  AUDIT_FINE,
  BILL_AMEND,
  BILL_FAIL,
  BILL_PASS,
  CHIRAL_LINKS,
  CONTRACTS,
  DEMENS_ATTACK,
  DEMENS_RESPONSE,
  DIPLOMACY,
  HEALTH_CANCEL,
  HEALTH_OK,
  HEALTH_TREAT,
  LEADERS,
  NOISE,
  POLICIES,
  PRESIDENT,
  SUMMITS,
  leaderOf,
  type Summit,
} from './data/president';
import { BAR_MS, DAY, HOUR, etWall } from './calendar';
import { eventRng, eventsBetween, type CalEvent } from './events';
import { FRESH_OTHER, emit, pickFresh, type EmitSpec, type NewsContext } from './news';
import { restDayAt } from './restDay';
import { Rng, strKey } from './rng';
import type { MarketState, NewsItem } from './types';

const STREAM_PRESIDENT = strKey('president-strand');
const BARS_PER_DAY = DAY / BAR_MS;

export type PendingKind = 'bill' | 'audit' | 'demens' | 'health';

/** 발표 뒤 결말을 기다리는 일 */
export interface Pending {
  id: number;
  kind: PendingKind;
  /** 업종 코드(법안), 티커(감사), 장소(테러), 'health' */
  target: string;
  /** 이름 (법안 이름·장소) */
  label: string;
  /** 처음 충격 크기와 방향 */
  move: number;
  sign: 1 | -1;
  resolveAt: number;
}

export interface PresidentState {
  pending: Pending[];
  seq: number;
  /** 지지율 (%) */
  approval: number;
  /** 마지막 건강 이상설·테러 시각 (너무 잦지 않게) */
  healthAt: number;
  demensAt: number;
}

export function initPresident(): PresidentState {
  return { pending: [], seq: 1, approval: PRESIDENT.approval, healthAt: 0, demensAt: 0 };
}

/** 하루 평균 건수 (평일 기준) */
const RATE = {
  policy: 0.03,
  chiral: 0.011,
  contract: 0.024,
  audit: 0.012,
  demens: 0.008,
  health: 0.004,
  diplomacy: 0.02,
  noise: 0.22,
};

/** 뉴욕 시각대 가중: 공식 성명이라 업무 시간에 몰린다. 평균이 1이 되게 맞춘다 */
const HOUR_W = [0.1, 0.05, 0.05, 0.05, 0.05, 0.1, 0.3, 0.8, 1.4, 1.8, 2.0, 2.0, 1.6, 1.8, 2.0, 1.9, 1.6, 1.2, 0.9, 1.1, 1.3, 0.8, 0.4, 0.2];
const HOUR_SUM = HOUR_W.reduce((a, b) => a + b, 0) / 24;

function hourWeight(t: number): number {
  const w = etWall(t);
  const base = HOUR_W[w.hh] / HOUR_SUM;
  return w.dow === 0 || w.dow === 6 || restDayAt(t) ? base * 0.3 : base;
}

/** 받침에 맞는 조사 (영문·숫자로 끝나면 받침 있음으로 본다) */
export function josa(word: string, pair: '이/가' | '을/를' | '와/과' | '은/는' | '으로/로'): string {
  const ch = word[word.length - 1] ?? '';
  const code = ch.charCodeAt(0);
  const hangul = code >= 0xac00 && code <= 0xd7a3;
  // 알파벳·숫자는 읽는 소리로 본다 (RDA가, 엠·엔·엘·알로 끝나면 받침 있음)
  const has = hangul ? (code - 0xac00) % 28 !== 0 : /[LMNR0136-8]/i.test(ch);
  const rieul = hangul ? (code - 0xac00) % 28 === 8 : /[LR178]/i.test(ch);
  const [a, b] = pair.split('/');
  if (pair === '으로/로') return word + (has && !rieul ? a : b);
  // 와/과는 순서가 반대 (받침 없으면 와)
  if (pair === '와/과') return word + (has ? b : a);
  return word + (has ? a : b);
}
/** 문장 안의 {n}와 / {b}이 같은 자리를 받침에 맞게 채운다 */
const fillJ = (tpl: string, v: Record<string, string | number>) =>
  tpl.replace(/\{(\w+)\}(와|이|을|은)?/g, (_, k, j) => {
    const w = String(v[k] ?? '');
    if (!j) return w;
    return josa(w, j === '와' ? '와/과' : j === '이' ? '이/가' : j === '을' ? '을/를' : '은/는');
  });

/** 시장 전체 충격 (베타 비례) + 종목별 덧셈 */
function marketDirect(rng: Rng, move: number, extra: Record<string, number> = {}): Record<string, number> {
  const d: Record<string, number> = {};
  for (const c of COMPANIES) d[c.ticker] = move * c.beta * rng.range(0.85, 1.15);
  for (const [t, a] of Object.entries(extra)) if (t in d) d[t] += a;
  return d;
}
function sectorDirect(rng: Rng, sector: string, move: number, out: Record<string, number> = {}): Record<string, number> {
  for (const c of COMPANIES) if (c.sector === sector || c.sector2 === sector) out[c.ticker] = (out[c.ticker] ?? 0) + move * rng.range(0.7, 1.3);
  return out;
}

/** 공식 발표라 반응이 빠르고 되돌림이 적다 */
const KERNEL_FIRM = { J: 0.8, tau: 2 * HOUR, R: 0.05, tauR: 120 * HOUR };
const KERNEL_STOCK = { J: 0.7, tau: 2 * HOUR, R: 0.12, tauR: 120 * HOUR };
/** 기대가 먼저 들어오는 좋은 소식: 며칠에 걸쳐 절반쯤 되돌린다 (뉴스에 팔자) */
const KERNEL_FADE = { J: 0.8, tau: 2 * HOUR, R: 0.45, tauR: 120 * HOUR };

function post(ctx: NewsContext, time: number, text: string, h: string, spec: Partial<EmitSpec>, bump = 0, source?: string): NewsItem {
  const st = ctx.state;
  if (bump) st.marketVol = Math.min(2.5, st.marketVol + bump);
  const big = Object.values(spec.direct ?? {}).reduce((m, a) => Math.max(m, Math.abs(a)), 0);
  const item = emit(ctx, {
    time,
    category: 'politics',
    source: source ?? `${PRESIDENT.platform} · ${PRESIDENT.name}`,
    headline: h.startsWith('[') || h.includes('스트랜드') ? h : `스트랜드 대통령 ${h}`,
    body: `“${text}”\n— ${PRESIDENT.call}, ${PRESIDENT.office}`,
    certainty: '공식',
    importance: big >= 0.04 || (spec.direct && Object.keys(spec.direct).length > 20 && big >= 0.009) ? 3 : big >= 0.006 ? 2 : 1,
    kernel: KERNEL_FIRM,
    ...spec,
  });
  item.post = text;
  return item;
}

/** 결말을 기다릴 일로 올리고, 방금 낸 기사와 나중에 나올 결말을 한 이야기로 묶는다 */
function follow(ctx: NewsContext, p: PresidentState, x: Omit<Pending, 'id'>) {
  const id = p.seq++;
  p.pending.push({ id, ...x });
  ctx.items[ctx.items.length - 1].story = { id: `pres:${id}`, n: 0 };
}

// ── 성명 종류 ──
function policy(ctx: NewsContext, rng: Rng, time: number, p: PresidentState) {
  const sp = rng.pick(POLICIES);
  if (p.pending.some((x) => x.kind === 'bill' && x.label === sp.bill)) return;
  const move = sp.sign * rng.range(0.01, 0.022);
  post(ctx, time, sp.text, sp.h, { direct: sectorDirect(rng, sp.sector, move), industry: false, kernel: sp.sign > 0 ? KERNEL_FADE : KERNEL_FIRM });
  follow(ctx, p, { kind: 'bill', target: sp.sector, label: sp.bill, move, sign: sp.sign, resolveAt: time + rng.range(8, 30) * DAY });
}

function chiralLink(ctx: NewsContext, rng: Rng, time: number) {
  const l = rng.pick(CHIRAL_LINKS);
  const d = sectorDirect(rng, 'CIV', rng.range(0.008, 0.016));
  d.BRGS = (d.BRGS ?? 0) + rng.range(0.025, 0.05);
  sectorDirect(rng, 'TEC', rng.range(0.003, 0.008), d);
  post(ctx, time, l.text, `"${l.place} 카이랄망 연결"`, { direct: d, tags: [{ tag: '도시재건', I: 0.002 }], heat: { BRGS: 3 }, kernel: KERNEL_FADE });
}

function contract(ctx: NewsContext, rng: Rng, time: number) {
  const c = rng.pick(COMPANIES);
  const n = shortName(c.ticker, c.name);
  const text = fillJ(rng.pick(CONTRACTS), { n, b: rng.pick([800, 1500, 3000, 5000]).toLocaleString('en-US') });
  post(ctx, time, text, `"${josa(n, '와/과')} 연합 계약"`, { direct: { [c.ticker]: rng.range(0.015, 0.045) }, kernel: KERNEL_FADE, heat: { [c.ticker]: 2 } });
}

/** 감사는 의혹이 잦은 회사에 몰린다 */
const AUDIT_POOL = ['UMBR', 'WYLT', 'RDA', 'ARSK', 'TYRL', 'OSCP', 'APTS', 'INGT', 'SHRA', 'BLKM', 'CYDY'];
/** 상장한 뒤부터 감사 대상에 드는 회사 */
const AUDIT_LATER = ['PTRC', 'SOVO', 'ZETA', 'KRSH', 'MCRT', 'NCRP'];
function audit(ctx: NewsContext, rng: Rng, time: number, p: PresidentState) {
  const t = rng.pick([...AUDIT_POOL, ...AUDIT_LATER.filter((x) => TICKER_INDEX[x] !== undefined)]);
  if (p.pending.some((x) => x.kind === 'audit' && x.target === t)) return;
  const c = COMPANIES[TICKER_INDEX[t]];
  const n = shortName(c.ticker, c.name);
  const move = -rng.range(0.03, 0.07);
  post(ctx, time, fillJ(rng.pick(AUDITS), { n }), `"${n} 특허장 감사" 지시`, { direct: { [t]: move }, kernel: KERNEL_STOCK, heat: { [t]: 3 } });
  follow(ctx, p, { kind: 'audit', target: t, label: n, move, sign: -1, resolveAt: time + rng.range(10, 40) * DAY });
}

function demens(ctx: NewsContext, rng: Rng, time: number, p: PresidentState) {
  if (time - p.demensAt < 40 * DAY) return;
  p.demensAt = time;
  const a = rng.pick(DEMENS_ATTACK);
  const m = rng.range(0.004, 0.01);
  const extra: Record<string, number> = { BRGS: -rng.range(0.04, 0.08) };
  sectorDirect(rng, 'CIV', -m * 1.5, extra);
  for (const t of ['HELX', 'TRAT', 'MLTC', 'ARSK']) extra[t] = (extra[t] ?? 0) + rng.range(0.01, 0.025);
  emit(ctx, {
    time,
    category: 'politics',
    source: '브리지스 상황실',
    headline: a.h,
    body: `${josa(a.where, '이/가')} 공격을 받아 일대 카이랄망 연결이 끊겼다. 브리지스는 복구 인력을 보냈다고 밝혔다.`,
    certainty: '보도',
    importance: 3,
    direct: marketDirect(rng, -m, extra),
    tags: [{ tag: '군사충돌', I: 0.003 }],
    kernel: { J: 0.7, tau: 3 * HOUR, R: 0.2, tauR: 96 * HOUR },
    heat: { BRGS: 4 },
  });
  ctx.state.marketVol = Math.min(2.5, ctx.state.marketVol + 0.15);
  follow(ctx, p, { kind: 'demens', target: 'BRGS', label: a.where, move: -m, sign: -1, resolveAt: time + rng.range(3, 12) * HOUR });
}

function health(ctx: NewsContext, rng: Rng, time: number, p: PresidentState) {
  if (time - p.healthAt < 120 * DAY || p.pending.some((x) => x.kind === 'health')) return;
  p.healthAt = time;
  const move = -rng.range(0.005, 0.012);
  emit(ctx, {
    time,
    category: 'politics',
    source: '연합 기자단',
    headline: rng.pick(HEALTH_CANCEL),
    body: '대통령실은 이유를 밝히지 않았다. 지난 투병 이력 때문에 건강 이상설이 돌고 있다.',
    certainty: '루머',
    importance: 2,
    direct: marketDirect(rng, move, { BRGS: -rng.range(0.01, 0.025) }),
    kernel: KERNEL_FIRM,
  });
  follow(ctx, p, { kind: 'health', target: 'health', label: '건강 브리핑', move, sign: -1, resolveAt: time + rng.range(1, 3) * DAY });
}

function diplomacy(ctx: NewsContext, rng: Rng, time: number) {
  const l = rng.pick(LEADERS.filter((x) => x.key !== 'cis' && x.key !== 'talokan'));
  const text = fillJ(rng.pick(DIPLOMACY), { l: l.name, t: l.title, nation: l.nation });
  const d: Record<string, number> = {};
  for (const t of l.tickers) d[t] = rng.range(0.004, 0.012);
  post(ctx, time, text, `${l.nation} ${l.name} ${josa(l.title, '와/과')} 통화`, { direct: d, vib: l.vib ? -l.vib * 0.3 : undefined });
}

function noise(ctx: NewsContext, rng: Rng, time: number) {
  const n = pickFresh(ctx.state, rng, NOISE, (x) => `pres|${x.h}`, time, FRESH_OTHER);
  const item = post(ctx, time, n.text, n.h, {});
  item.importance = 1;
}

// ── 결말 ──
function resolve(ctx: NewsContext, rng: Rng, x: Pending, p: PresidentState) {
  const time = x.resolveAt;
  if (x.kind === 'bill') {
    const roll = rng.next();
    if (roll < 0.72) {
      // 통과. 발표 때 대부분 반영돼 반응이 작고, 가끔 "소문에 사서 뉴스에 판다"
      const k = rng.chance(0.35) ? -rng.range(0.1, 0.25) : rng.range(0.1, 0.3);
      post(ctx, time, fillJ(rng.pick(BILL_PASS), { b: x.label }), `"${x.label} 의회 통과"`, { direct: sectorDirect(rng, x.target, x.move * k) });
      p.approval = Math.min(70, p.approval + 0.6);
    } else if (roll < 0.88) {
      post(ctx, time, fillJ(rng.pick(BILL_AMEND), { b: x.label }), `"${x.label} 축소 통과"`, { direct: sectorDirect(rng, x.target, -x.move * rng.range(0.3, 0.5)) });
    } else {
      post(ctx, time, fillJ(rng.pick(BILL_FAIL), { b: x.label }), `"${x.label} 부결"`, { direct: sectorDirect(rng, x.target, -x.move * rng.range(0.7, 1.0)) });
      p.approval = Math.max(30, p.approval - 1.5);
    }
    return;
  }
  if (x.kind === 'audit') {
    const t = x.target;
    if (rng.chance(0.55)) post(ctx, time, fillJ(rng.pick(AUDIT_CLEAR), { n: x.label }), `"${x.label} 감사 종결, 중대 위반 없어"`, { direct: { [t]: -x.move * rng.range(0.6, 0.9) }, kernel: KERNEL_STOCK });
    else post(ctx, time, fillJ(rng.pick(AUDIT_FINE), { n: x.label }), `"${x.label} 과징금·시정 명령"`, { direct: { [t]: -rng.range(0.01, 0.03) }, kernel: KERNEL_STOCK });
    return;
  }
  if (x.kind === 'demens') {
    const text = fillJ(rng.pick(DEMENS_RESPONSE), { w: x.label });
    post(ctx, time, text, '"연결은 끊기지 않는다" 테러 대응 성명', { direct: marketDirect(rng, -x.move * 0.5, { BRGS: rng.range(0.015, 0.03) }) });
    return;
  }
  if (x.kind === 'health') {
    if (rng.chance(0.8)) {
      post(ctx, time, rng.pick(HEALTH_OK), '주치의 "정기 검진, 결과 양호"', { direct: marketDirect(rng, -x.move * rng.range(0.7, 1.1)) }, 0, '대통령 주치의 브리핑');
    } else {
      post(ctx, time, rng.pick(HEALTH_TREAT), '주치의 "예정된 치료 재개, 직무는 유지"', { direct: marketDirect(rng, x.move * 0.6), kernel: { J: 0.5, tau: 24 * HOUR, R: 0.4, tauR: 240 * HOUR } }, 0.15, '대통령 주치의 브리핑');
      p.approval = Math.min(70, p.approval + 2);
    }
  }
}

// ── 정상회의 ──
/** 정상회의 결과를 미리 정한다 (같은 회의는 개막·폐막 모두 같은 결과를 본다) */
export function summitOutcome(seed: number, evId: string): 'deal' | 'flat' | 'fail' {
  const r = eventRng(seed, evId, 11).next();
  return r < 0.42 ? 'deal' : r < 0.78 ? 'flat' : 'fail';
}

function summitSectors(rng: Rng, s: Summit, k: number): Record<string, number> {
  const d: Record<string, number> = {};
  for (const [sec, sign] of Object.entries(s.sectors)) sectorDirect(rng, sec, (sign ?? 1) * k, d);
  for (const key of s.with) for (const t of leaderOf(key).tickers) d[t] = (d[t] ?? 0) + k * 0.6;
  return d;
}

/** 양자 회담은 상대 정상으로 회의 설정을 만든다 */
function summitOf(key: string): Summit | undefined {
  if (!key.startsWith('bi:')) return SUMMITS[key];
  const l = leaderOf(key.slice(3));
  return { key, name: `${l.nation} 정상회담`, short: `${l.short} 정상회담`, days: 1, theme: 'trade', with: [l.key], detail: '무역·원자재·안보 논의', sectors: {}, vib: l.vib ? -l.vib * 0.5 : undefined, uno: l.uno ? -l.uno * 0.5 : undefined };
}

function summit(ctx: NewsContext, ev: CalEvent) {
  const s = summitOf(ev.summit ?? '');
  if (!s) return;
  const rng = eventRng(ctx.state.seed, ev.id, 13);
  const where = ev.detail.split(' · ')[0];
  const bi = s.key.startsWith('bi:');
  const leaders = s.with.map((k) => `${leaderOf(k).name} ${leaderOf(k).title}`).slice(0, 3).join(', ');
  if (ev.phase === 'open') {
    // 개막: 기대가 먼저 들어온다 (작게)
    const it = post(ctx, ev.time, bi ? `오늘 ${josa(leaders, '을/를')} 만납니다. ${josa(s.detail, '이/가')} 중심입니다.` : `${where}에서 ${josa(s.name, '이/가')} 열립니다. ${s.detail}.`, bi ? `[${s.short}] 스트랜드 대통령, ${josa(leaders, '와/과')} 회담 시작` : `[${s.short}] 개막, 스트랜드 대통령 ${where} 도착`, { direct: summitSectors(rng, s, rng.range(0.002, 0.005)) }, 0, `${s.short} 공동 기자단`);
    it.importance = 2;
    it.eventId = ev.id;
    it.eventPhase = 'preview';
    return;
  }
  const out = summitOutcome(ctx.state.seed, ev.id);
  let it: NewsItem;
  if (bi) {
    const l = leaderOf(s.with[0]);
    const k = out === 'deal' ? rng.range(0.01, 0.025) : out === 'flat' ? -rng.range(0.001, 0.004) : -rng.range(0.01, 0.02);
    const d = summitSectors(rng, s, k);
    const text = out === 'deal' ? `${l.name} ${josa(l.title, '와/과')} 무역·원자재 협력 합의문에 서명했습니다.` : out === 'flat' ? `${l.name} ${josa(l.title, '와/과')} 솔직한 대화를 나눴습니다. 실무 협의를 이어 갑니다.` : `${josa(l.nation, '와/과')}의 입장 차이를 확인했습니다. 대화의 문은 열어 두겠습니다.`;
    const h = out === 'deal' ? `[${s.short}] 무역·원자재 협력 합의` : out === 'flat' ? `[${s.short}] 회담 종료, 구체적 합의는 없어` : `[${s.short}] 회담 결렬, 입장 차 확인`;
    it = post(ctx, ev.time, text, h, { direct: d, kernel: KERNEL_FADE, vib: out === 'deal' ? s.vib : s.vib ? -s.vib : undefined, uno: out === 'deal' ? s.uno : s.uno ? -s.uno : undefined }, 0, `${s.short} 공동 기자단`);
    it.importance = out === 'flat' ? 1 : 2;
  } else if (out === 'deal') {
    const big = rng.range(0.008, 0.018);
    it = post(ctx, ev.time, `${s.short}에서 ${leaders} 등과 공동선언에 합의했습니다. 약속은 이제 실행의 문제입니다.`, `[${s.short}] 공동선언 채택, 예상보다 큰 합의`, { direct: summitSectors(rng, s, big), vib: s.vib, uno: s.uno, kernel: KERNEL_FADE }, 0, `${s.short} 공동 기자단`);
  } else if (out === 'flat') {
    // 예상대로: 이미 가격에 들어가 있어 오히려 조금 빠진다
    it = post(ctx, ev.time, `${s.short}가 끝났습니다. 의제마다 의미 있는 진전이 있었습니다.`, `[${s.short}] 폐막, 예상 범위의 합의`, { direct: summitSectors(rng, s, -rng.range(0.001, 0.004)) }, 0, `${s.short} 공동 기자단`);
  } else {
    it = post(ctx, ev.time, `이번에는 모두가 같은 문장에 서명하지 못했습니다. 그래도 대화는 계속됩니다.`, `[${s.short}] 공동선언 무산, 일부 회원 서명 거부`, { direct: marketDirect(rng, -rng.range(0.002, 0.006), summitSectors(rng, s, -rng.range(0.006, 0.012))), vib: s.vib ? -s.vib : undefined, uno: s.uno ? -s.uno : undefined }, 0.08, `${s.short} 공동 기자단`);
  }
  if (!bi) it.importance = out === 'flat' ? 2 : 3;
  it.eventId = ev.id;
  it.eventPhase = 'result';
}

// ── 일정 발언 (연설·회견) ──
function scheduled(ctx: NewsContext, t0: number, t1: number, p: PresidentState) {
  for (const ev of eventsBetween(t0, t1)) {
    if (ev.kind === 'summit') {
      summit(ctx, ev);
      continue;
    }
    if (ev.kind !== 'president') continue;
    const r = eventRng(ctx.state.seed, ev.id, 7);
    const roll = r.next();
    const before = ctx.items.length;
    if (roll < 0.35) policy(ctx, r, ev.time, p);
    else if (roll < 0.5) chiralLink(ctx, r, ev.time);
    else if (roll < 0.62) contract(ctx, r, ev.time);
    else if (roll < 0.72) diplomacy(ctx, r, ev.time);
    else noise(ctx, r, ev.time);
    for (const n of ctx.items.slice(before)) {
      n.eventId = ev.id;
      n.eventPhase = 'result';
      n.headline = `[${ev.title.replace('스트랜드 대통령 ', '')}] ${n.headline}`;
    }
  }
}

/** 한 바의 대통령 성명 */
export function stepPresident(ctx: NewsContext): void {
  const st: MarketState = ctx.state;
  if (!st.president || !Array.isArray((st.president as Partial<PresidentState>).pending)) st.president = initPresident();
  const p = st.president;
  const t0 = ctx.t0;
  const t1 = t0 + BAR_MS;
  const rng = Rng.of(st.seed, STREAM_PRESIDENT, ctx.bar);
  const at = () => t0 + rng.int(0, 299) * 1000;

  if (p.pending.length) {
    const due = p.pending.filter((x) => x.resolveAt >= t0 && x.resolveAt < t1);
    p.pending = p.pending.filter((x) => x.resolveAt >= t1);
    for (const x of due) {
      const from = ctx.items.length;
      resolve(ctx, Rng.of(st.seed, STREAM_PRESIDENT, x.id, 99), x, p);
      for (const item of ctx.items.slice(from)) item.story = { id: `pres:${x.id}`, n: 1 };
    }
  }

  scheduled(ctx, t0, t1, p);

  const w = hourWeight(t0) / BARS_PER_DAY;
  if (rng.chance(RATE.policy * w)) policy(ctx, rng, at(), p);
  if (rng.chance(RATE.chiral * w)) chiralLink(ctx, rng, at());
  if (rng.chance(RATE.contract * w)) contract(ctx, rng, at());
  if (rng.chance(RATE.audit * w)) audit(ctx, rng, at(), p);
  if (rng.chance(RATE.diplomacy * w)) diplomacy(ctx, rng, at());
  if (rng.chance(RATE.noise * w)) noise(ctx, rng, at());
  // 테러·건강 이상설은 시각과 상관없이
  if (rng.chance(RATE.demens / BARS_PER_DAY)) demens(ctx, rng, at(), p);
  if (rng.chance(RATE.health / BARS_PER_DAY)) health(ctx, rng, at(), p);
}

/** 진행 중인 일 설명 (매크로·리포트 화면용) */
export function pendingLabel(x: Pending): { label: string; detail: string } {
  if (x.kind === 'bill') return { label: `${x.label} 의회 표결 대기`, detail: x.sign > 0 ? '통과하면 소폭 추가 반영, 부결이면 되돌림' : '통과하면 규제 확정, 부결이면 안도 반등' };
  if (x.kind === 'audit') return { label: `${x.label} 특허장 감사 중`, detail: '감사 결과에 따라 반등 또는 과징금' };
  if (x.kind === 'demens') return { label: `${x.label} 복구 중`, detail: '호모 데멘스 공격 뒤 브리지스 복구·대응 성명 대기' };
  return { label: '대통령 건강 브리핑 대기', detail: '주치의 데드맨 브리핑 예정' };
}

