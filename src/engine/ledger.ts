// 회사별 이슈 장부. 기사가 나올 때마다 그 회사에 있었던 일을 모아 두고, 분기 실적·어닝콜·주주총회가 여기서 꺼내 쓴다.
//  - 후속기사는 첫 기사와 한 건으로 묶고, 마지막 소식과 끝났는지 여부를 함께 남긴다.
//  - 분기 안에 있었던 일은 그 분기 숫자에, 분기가 끝난 뒤의 일과 아직 끝나지 않은 일은 다음 분기 전망에 들어간다.
//  - 이미 주가에 반영된 몫은 다시 치지 않는다. 좋은 일과 나쁜 일의 기대값이 같으므로 서프라이즈의 장기 평균도 0에 가깝게 남는다.
import { DAY, HOUR, etToUtc } from './calendar';
import { ALL_COMPANIES, ALL_INDEX, exposureCoefs } from './data/companies';
import { ISSUE_TALK, KIND_TOPIC, TOPIC_EFFECT } from './data/issueTalk';
import { shortName } from './data/nicknames';
import { Rng, strKey } from './rng';
import { kindOf, newsSign } from './talk/kinds';
import type { EarnIssue, Issue, MarketState, NewsItem } from './types';

/** 이날 뒤를 예전 규칙으로 계산해 둔 기기는 다시 계산한다 (공용 세계 첫 실적 발표 전) */
export const LEDGER_FROM = etToUtc({ y: 2027, m: 1, d: 11 }, 0);
/** 주주총회까지 쓰려고 넉 달쯤 남긴다 */
const KEEP = 135 * DAY;
const MAX_PER = 14;

const ledgerOf = (state: MarketState) => (state.ledger ??= { by: {}, cm0: [state.vib.display, state.uno.display], cm: {} });

/** 회사 한 곳이 주인공인 소식인가. 실적·일정 예고·시황·기관 지분·상장 절차는 뺀다 */
function ownNews(n: NewsItem): string | undefined {
  if (n.category !== 'company' || n.inst || n.ipo || n.rest || n.eventPhase === 'preview' || n.eventId?.startsWith('earn-') || n.eventId?.includes('agm')) return undefined;
  const t = n.tickers[0];
  return n.tickers.length <= 3 && t in ALL_INDEX && n.headline.includes(shortName(t, '')) ? t : undefined;
}

/** 이번 바의 기사를 장부에 적는다 */
export function noteIssues(state: MarketState, items: readonly NewsItem[], now: number): void {
  const led = ledgerOf(state);
  for (const n of items) {
    const own = ownNews(n);
    if (own) add(led.by, own, n, false);
    // 회사 하나의 일은 아니지만 그 회사 주가를 크게 움직인 업종·원자재·정치·세계관 소식
    else if ((n.category === 'sector' || n.category === 'commodity' || n.category === 'politics' || n.category === 'arc') && n.eventPhase !== 'preview' && n.certainty !== '루머')
      for (const [t, v] of Object.entries(n.impact)) if (t in ALL_INDEX && Math.abs(v) >= 1.5) add(led.by, t, n, true);
  }
  // 하루에 한 번 오래된 것을 지운다
  if (now % DAY < 5 * 60_000) for (const [t, list] of Object.entries(led.by)) led.by[t] = list.filter((x) => now - x.last < KEEP);
}

function add(by: Record<string, Issue[]>, t: string, n: NewsItem, wide: boolean) {
  const list = (by[t] ??= []);
  const id = n.story?.id ?? n.id;
  const s = wide ? (Math.sign(n.impact[t]) as 1 | -1) : newsSign(n);
  // 시장이 거꾸로 읽은 소식도 사업에는 소식 그대로의 방향으로 남는다
  const A = Math.round(s * Math.min(12, Math.abs(n.impact[t] ?? 0)) * 10) / 10;
  const kind = wide ? 'sector' : (kindOf(n) ?? (s < 0 ? 'bad' : 'good'));
  const h = n.headline.replace(/^\[루머\] /, '');
  const old = list.find((x) => x.id === id);
  if (old) {
    old.last = n.time;
    old.h2 = h;
    old.k2 = kind;
    old.s = s;
    old.A = Math.round(Math.max(-12, Math.min(12, old.A + A)) * 10) / 10;
    old.n++;
    old.nid = n.id;
    return;
  }
  const won = !wide && kind === 'deal' ? Number(`${n.headline} ${n.body}`.match(/([\d,]+)억 NUD/)?.[1].replaceAll(',', '')) || undefined : undefined;
  list.push({ id, nid: n.id, t0: n.time, last: n.time, h, k: kind, s0: s || 1, s, A, n: 1, ...(won ? { won } : {}), ...(wide ? { wide: true } : {}), ...(n.certainty === '루머' ? { rumor: true } : {}) });
  // 자리가 모자라면 가장 작은 일부터 뺀다
  if (list.length > MAX_PER) list.splice(list.indexOf(list.reduce((a, b) => (weight(b) < weight(a) ? b : a))), 1);
}

/** 얼마나 큰 일인가. 여러 번 이어진 소식일수록 무겁다 */
const weight = (x: Issue) => Math.abs(x.A) + 0.8 * (x.n - 1) + (x.wide ? -1 : 0);

const kst = (t: number) => new Date(t + 9 * HOUR);
/** "지난 13일", "지난달 17일", "11월 17일" */
export function whenWord(t: number, now: number): string {
  const a = kst(t);
  const b = kst(now);
  const k = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  const d = `${a.getUTCDate()}일`;
  return k === 0 ? (a.getUTCDate() === b.getUTCDate() ? '오늘' : `지난 ${d}`) : k === 1 ? `지난달 ${d}` : `${a.getUTCMonth() + 1}월 ${d}`;
}

/** 제목에서 회사 이름 머리를 떼고 낱말 단위로 줄인다. 따옴표는 겹치지 않게 바꾼다 */
export function shortHead(h: string, t: string, n = 34): string {
  const nm = shortName(t, '');
  let x = h.replace(/["“”]/g, "'");
  if (x.startsWith(nm)) x = /^[·&]/.test(x.slice(nm.length)) ? x : x.slice(nm.length).replace(/^(,|의 |이 |가 )?\s*/, '') || x;
  if (x.length <= n) return x;
  const at = x.lastIndexOf(' ', n);
  return `${x.slice(0, at > n / 2 ? at : n).replace(/[…,·]$/, '')}…`;
}

/** 아직 이어지는 이야기인가 */
const running = (state: MarketState, id: string) => (state.stories ?? []).some((s) => s.id === id);

function toneOf(x: Issue, open: boolean): EarnIssue['s'] {
  if (x.k2 === 'deny') return 'up';
  if (x.rumor && x.n === 1) return 'open';
  if (x.s0 > 0) return x.s < 0 ? 'down' : 'up';
  // 나쁜 일: 나아졌으면 up, 이어지는 중이거나 첫 보도뿐이면 open, 나쁘게 끝났으면 down
  if (x.s > 0) return 'up';
  return open || x.n === 1 ? 'open' : x.s < 0 ? 'down' : 'up';
}

const topicFor = (x: Issue) => (x.wide ? (/공격|폭파|테러|전투|침공|습격/.test(x.h) ? 'attack' : 'sector') : x.k2 === 'deny' || (x.rumor && x.n === 1) ? 'rumor' : (KIND_TOPIC[x.k] ?? (x.s0 < 0 ? 'badnews' : 'goodnews')));

/** 원자재를 많이 쓰거나 캐는 회사는 지난 발표 뒤 시세 변화도 이슈다 */
function material(state: MarketState, t: string, now: number): EarnIssue[] {
  const led = ledgerOf(state);
  const was = led.cm[t] ?? led.cm0;
  const e = exposureCoefs(ALL_COMPANIES[ALL_INDEX[t]]);
  const cur: [string, number, number, number][] = [
    ['비브라늄', state.vib.display, was[0], e.vib],
    ['언옵테늄', state.uno.display, was[1], e.uno],
  ];
  return cur.flatMap(([nm, p, p0, coef]): EarnIssue[] => {
    const d = p / p0 - 1;
    const A = Math.round(100 * coef * d * 10) / 10;
    if (Math.abs(d) < 0.08 || Math.abs(A) < 0.8) return [];
    return [{ id: `cm-${nm}`, t0: now, last: now, h: `${nm} 시세 ${Math.abs(d * 100).toFixed(0)}% ${d > 0 ? '상승' : '하락'}`, k: 'material', s: A > 0 ? 'up' : 'down', A, inQ: true, cm: true }];
  });
}

/** 장부에서 큰 일부터 꺼낸다. since 뒤에 새 소식이 있었던 것만 */
export function pickIssues(state: MarketState, t: string, now: number, since: number, qEnd: number, max = 4): EarnIssue[] {
  const list = (state.ledger?.by[t] ?? []).filter((x) => x.last > since && x.last <= now);
  const seen = new Set<string>();
  const out = list
    .sort((a, b) => weight(b) - weight(a) || a.t0 - b.t0)
    .map((x): EarnIssue => {
      const open = running(state, x.id);
      return { id: x.id, nid: x.nid, t0: x.t0, last: x.last, h: x.h, ...(x.h2 ? { h2: x.h2 } : {}), k: topicFor(x), s: toneOf(x, open), A: x.A, inQ: x.t0 < qEnd, ...(open ? { open } : {}), ...(x.won ? { won: x.won } : {}), ...(x.k2 === 'penalty' ? { fine: true } : {}) };
    })
    // 같은 주제를 두 번 묻지 않는다
    .filter((x) => (Math.abs(x.A) >= 0.4 || x.h2) && !seen.has(x.k) && !!seen.add(x.k));
  return out.slice(0, max);
}

/** 뉴스 전체의 평균이 조금 치우친 만큼을 되돌려, 실적 서프라이즈의 장기 평균을 0에 둔다 (1년 모의 시장 8개로 잰 값) */
const CENTER = [0.15, -0.05] as const;

/** 지난 발표 뒤 모든 일의 합. [분기 숫자 몫, 다음 분기 전망 몫] (z 단위, 각각 ±0.6 안) */
function tiltOf(state: MarketState, t: string, now: number, since: number, qEnd: number, cm: EarnIssue[], sig: number): [number, number] {
  let q = cm.reduce((a, x) => a + x.A, 0);
  let next = 0;
  for (const x of state.ledger?.by[t] ?? []) {
    if (x.last <= since || x.last > now) continue;
    const w = (x.wide ? 0.4 : 1) * x.A;
    // 분기가 끝난 뒤에 난 일은 전부 전망으로, 아직 끝나지 않은 일은 절반씩
    const share = x.t0 >= qEnd ? 0 : running(state, x.id) ? 0.5 : 0.8;
    q += w * share;
    next += w * (1 - share);
  }
  const z = (v: number) => Math.round(0.6 * Math.tanh(v / 100 / sig) * 1000) / 1000;
  return [z(q + CENTER[0] * 100 * sig), z(next + CENTER[1] * 100 * sig)];
}

const r1 = (v: number) => (v >= 100 ? Math.round(v) : Math.max(0.1, Math.round(v * 10) / 10));

/** 분기 'RE26 4Q'가 끝나는 시각 */
export function quarterEnd(q: string): number {
  const m = /^RE(\d+) (\d)Q$/.exec(q)!;
  const y = 2000 + Number(m[1]);
  const k = Number(m[2]) * 3;
  return etToUtc(k === 12 ? { y: y + 1, m: 1, d: 1 } : { y, m: k + 1, d: 1 }, 0);
}

/** 이번 발표에 반영할 이슈와 서프라이즈를 미는 힘 */
export function earnIssues(state: MarketState, t: string, q: string, now: number, sig: number): { issues: EarnIssue[]; tilt: [number, number] } {
  const since = state.earnLast?.[t]?.at ?? now - 100 * DAY;
  const qEnd = quarterEnd(q);
  const cm = material(state, t, now);
  return { issues: [...pickIssues(state, t, now, since, qEnd, cm.length ? 3 : 4), ...cm.slice(0, 1)], tilt: tiltOf(state, t, now, since, qEnd, cm, sig) };
}

/** 이슈마다 실적에 남은 금액을 붙인다 (억 NUD). 분기가 끝난 뒤에 난 일은 금액 없이 다음 분기로 넘긴다 */
export function sizeIssues(issues: EarnIssue[], t: string, q: string, rev: number): void {
  for (const x of issues) {
    const r = Rng.of(strKey('issue'), strKey(t), strKey(q), strKey(x.id));
    let eff = x.fine ? 'cost' : TOPIC_EFFECT[x.k];
    if (!eff || x.cm) continue;
    // 좋은 소식이 틀어졌으면 매출이 는 것이 아니라 줄었다
    if (eff === 'gain' && x.s === 'down') eff = 'loss';
    // 잘 풀렸지만 시장이 실망한 소식은 금액을 따로 적지 않는다
    else if (eff === 'gain' && x.A <= 0) continue;
    if (!x.inQ) {
      x.eff = 'next';
      continue;
    }
    x.eff = eff;
    const base = rev * (eff === 'cost' ? 0.005 : 0.006) * Math.min(3, Math.max(0.3, Math.abs(x.A) / 2)) * r.range(0.8, 1.2);
    // 계약은 전체 금액 가운데 이번 분기에 넘긴 만큼만 잡힌다
    x.amt = r1(eff === 'gain' && x.won ? Math.min(rev * 0.2, x.won * r.range(0.08, 0.25)) : x.s === 'up' && eff !== 'gain' ? base * 0.6 : base);
  }
}

/** 새 발표 뒤에는 원자재 시세 비교 기준도 새로 잡는다 */
export function closeLedger(state: MarketState, t: string): void {
  ledgerOf(state).cm[t] = [state.vib.display, state.uno.display];
}

export interface IssueQA {
  q: string;
  a: string;
  by: 'ceo' | 'cfo';
  /** 답의 첫 문장 (기사 인용용) */
  first: string;
}

const pickBy = <T,>(xs: readonly T[], ...key: string[]): T => xs[Rng.of(...key.map(strKey)).int(0, xs.length - 1)];

/** 이슈 하나를 두고 오간 질문과 답. 같은 행사에서는 전문과 기사에 같은 말이 나온다 */
export function issueQA(x: EarnIssue, t: string, salt: string, now: number, tone: number): IssueQA {
  const talk = ISSUE_TALK[x.k];
  const list = x.s === 'up' ? talk.up : x.s === 'down' ? talk.down : tone < -0.35 ? talk.guarded : talk.open;
  const a = pickBy(list, salt, x.id, 'a');
  const later = x.h2 && x.h2 !== x.h ? ` ${whenWord(x.last, now) === whenWord(x.t0, now) ? '이어서' : `${whenWord(x.last, now)}에는`.replace('오늘에는', '오늘은')} "${shortHead(x.h2, t)}" 소식도 나왔습니다.` : '';
  const lead = x.cm ? `지난 발표 뒤 ${x.h.replace(/상승$/, '올랐습니다').replace(/하락$/, '내렸습니다').replace(/ 시세 /, ' 시세가 ')}.` : `${whenWord(x.t0, now)} "${shortHead(x.h, t)}" 보도가 있었습니다.${later}`;
  return { q: `${lead} ${pickBy(talk.q, salt, x.id, 'q')}`, a, by: talk.by, first: a.slice(0, a.indexOf('. ') + 1) || a };
}
