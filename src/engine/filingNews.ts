// 13F 공시가 나올 때의 기사와 주가 반응. 보유 내역은 filings.ts가 정하고, 여기서는 뜻밖의 내용만 골라 알린다.
//  - 연기금·은행의 비중 조정에는 거의 반응하지 않는다. 새로 사거나 다 판 종목, 상장사의 투자, 공매도 기관의 풋옵션에 반응한다
//  - 45일 지난 정보라 처음 움직인 폭의 절반은 며칠 안에 되돌린다
//  - 사고파는 소식의 충격 범위를 같게 두어 길게 보면 한쪽으로 쌓이지 않는다
//  - 하루에 많아야 다섯 건. 마감일 저녁에는 전체를 정리하는 시황 기사가 하나 나온다
import { BAR_MS, DAY, HOUR, MIN, etToUtc, etWall, ymdKey } from './calendar';
import { ALL_COMPANIES, TICKER_INDEX, sharesOf } from './data/companies';
import { INSTITUTIONS, VENTURES, type Institution, type InstType } from './data/institutions';
import { shortName } from './data/nicknames';
import { FIRST_QUARTER, deadline, filedAt, filingBoard, filingEventId, optionsAt, quarterEnd, quarterName, quarterOf, sharesAt, type CloseAt, type Quarter } from './filings';
import { emit, type NewsContext } from './news';
import { Rng, strKey } from './rng';
import { openStory, storyVars } from './stories';
import { fillLine, withJosa, type Slots } from './talk/dsl';
import type { FilingItem, MarketState } from './types';

/**
 * 이 규칙을 쓰기 시작하는 때 (뉴욕 2027년 1월 1일). 첫 공시 기사는 1월 말에 나온다.
 * 이 뒤를 예전 규칙으로 계산해 둔 기기는 engine.ts가 계좌를 남기고 시장만 다시 계산한다.
 */
export const FILING_FROM = etToUtc({ y: 2027, m: 1, d: 1 }, 0);

const STREAM_FILING = strKey('13f-news');
const MAX_PER_DAY = 5;
/** 처음 두세 시간에 들어가고 절반은 며칠에 걸쳐 되돌린다 */
const KERNEL = { J: 0.6, tau: 2 * HOUR, R: 0.5, tauR: 3 * DAY };
/** 마감 뒤 이만큼은 커뮤니티에서 공시 이야기가 이어진다 */
const TALK_DAYS = 5;

export const isFilingNews = (kind: string | undefined): boolean => !!kind?.startsWith('f13');

type Move = 'new' | 'exit' | 'add' | 'cut';
interface Found {
  move: Move;
  i: number;
  n: number;
  b: number;
  /** 움직인 주식의 값 */
  size: number;
}

/** 금액: 조·억 단위 */
function money(x: number): string {
  if (x >= 1e12) return `${(x / 1e12).toFixed(2)}조 NUD`;
  const e = x / 1e8;
  return `${e >= 100 ? Math.round(e).toLocaleString('en-US') : e.toFixed(1)}억 NUD`;
}
const stock = (n: number) => (n >= 1e8 ? `${(n / 1e8).toFixed(2)}억 주` : `${Math.round(n / 1e4).toLocaleString('en-US')}만 주`);
const own = (n: number, i: number) => {
  const p = (n / sharesOf(ALL_COMPANIES[i])) * 100;
  return `${p.toFixed(p < 1 ? 2 : 1)}%`;
};
const dayOf = (q: Quarter) => `${quarterEnd(q).m}월 ${quarterEnd(q).d}일`;

function findMoves(seed: number, inst: Institution, q: Quarter, at: CloseAt): Found[] {
  const now = sharesAt(seed, inst, q, at);
  const before = sharesAt(seed, inst, q - 1, at);
  const px = at(q);
  const old = at(q - 1);
  return now.flatMap((n, i): Found[] => {
    const b = before[i];
    // 막 상장한 회사는 지난 분기에 시세가 없어 새로 산 것과 원래 갖던 것을 가릴 수 없다
    if (n === b || !(px[i] > 0) || !(old[i] > 0)) return [];
    const move: Move = !b ? 'new' : !n ? 'exit' : n > b ? 'add' : 'cut';
    return [{ move, i, n, b, size: Math.abs(n - b) * px[i] }];
  });
}

/** 유형별로 비중을 얼마나 바꿔야 기사가 되나 (로그 주식 수). 없으면 비중 조정은 다루지 않는다 */
const NOTABLE: Partial<Record<InstType, number>> = { 연기금: 0.05, 국부펀드: 0.1, 운용사: 0.25, 가치투자: 0.15, 은행: 0.15, 재단: 0.08, '가문 자산': 0.05, 행동주의: 0.35, 헤지펀드: 0.35, '대학 기금': 0.2 };
const WEIGHT: Partial<Record<InstType, number>> = { 가치투자: 6, 운용사: 5, 행동주의: 5, 헤지펀드: 3.5, 은행: 3, 국부펀드: 4, '대학 기금': 2.5, 연기금: 3, '가문 자산': 3, 재단: 1.5 };

const HEAD: Record<Move, string[]> = {
  new: ['{inst}, {co} {amt} 새로 담았다', '{inst} 보유 목록에 {co} 첫 등장', '{inst}, {co} 지분 {own} 신규 공개'],
  exit: ['{inst}, {co} 전량 처분', '{inst} 보유 목록에서 {co} 빠졌다', '{inst}, 지난 분기 {co} {amt}어치 모두 정리'],
  add: ['{inst}, {co} 보유 주식 {chg} 늘려', '{inst}, {co} 지분 {own}로 확대'],
  cut: ['{inst}, {co} 보유 주식 {chg} 줄여', '{inst}, {co} 지분 {own}로 축소'],
};
const FACT: Record<Move, string> = {
  new: '{inst}가 {day} 기준 {co} 주식 {sh}, {amt}어치를 갖고 있다고 NSEC에 신고했다. 회사 전체 주식의 {own}다. 지난 분기 공시에는 없던 종목이다.',
  exit: '{inst}의 {day} 기준 보유 목록에 {co}가 없었다. 지난 분기에는 {sh}, 회사 전체 주식의 {own}를 갖고 있었다.',
  add: '{inst}의 {day} 기준 {co} 보유 주식은 {sh}로 지난 분기보다 {chg} 늘었다. 평가액은 {amt}, 회사 전체 주식의 {own}다.',
  cut: '{inst}의 {day} 기준 {co} 보유 주식은 {sh}로 지난 분기보다 {chg} 줄었다. 평가액은 {amt}, 회사 전체 주식의 {own}다.',
};

const say = (text: string, slots: Slots, rng: Rng): string => fillLine(text, slots, rng)!;

interface Pick extends FilingItem {
  score: number;
}

/** q분기 공시에서 기사로 낼 것을 모두 고른다. 시드와 분기 말 종가로만 정해진다 */
export function planFilings(seed: number, q: Quarter, closeAt: CloseAt): FilingItem[] {
  const px = closeAt(q);
  const list: Pick[] = [];
  for (const inst of INSTITUTIONS) {
    const rng = Rng.of(seed, STREAM_FILING, strKey(inst.key), q);
    const at = filedAt(seed, inst, q) + rng.int(4, 25) * MIN;
    const base = { inst: inst.key, day: dayOf(q) };
    const total = sharesAt(seed, inst, q, closeAt).reduce((s, n, i) => s + n * px[i], 0);
    const add = (f: Found, A: number, kind: string, score: number, head: string[], extra: string, k: number) => {
      const co = shortName(ALL_COMPANIES[f.i].ticker, ALL_COMPANIES[f.i].name);
      const held = f.n || f.b;
      const slots: Slots = { inst: inst.name, co, day: base.day, sh: stock(held), amt: money(held * (f.n ? px : closeAt(q - 1))[f.i]), own: own(held, f.i), chg: f.b && f.n ? `${Math.abs((f.n / f.b - 1) * 100).toFixed(1)}%` : undefined };
      list.push({
        at: at + k * rng.int(9, 20) * MIN,
        inst: inst.key,
        ticker: ALL_COMPANIES[f.i].ticker,
        headline: say(rng.pick(head), slots, rng),
        body: [say(FACT[f.move], slots, rng), extra].filter(Boolean).join('\n'),
        A,
        kind,
        s: A > 0 ? 1 : -1,
        v: { inst: inst.name, day: base.day, own: slots.own! },
        score,
      });
    };
    const capT = (i: number) => (px[i] * sharesOf(ALL_COMPANIES[i])) / 1e12;
    const moves = findMoves(seed, inst, q, closeAt).sort((a, b) => b.size - a.size);

    if (inst.type === '상장사') {
      for (const f of moves.filter((x) => x.move === 'new' || x.move === 'exit')) {
        const t = ALL_COMPANIES[f.i].ticker;
        const field = VENTURES.find(([a, b]) => a === inst.key && b === t)?.[2];
        const A = (f.move === 'new' ? 1 : -1) * (capT(f.i) < 1 ? rng.range(0.05, 0.12) : rng.range(0.01, 0.04));
        const why = field ? (f.move === 'new' ? `두 회사는 ${field} 분야에서 맞닿아 있다. ` : `두 회사가 함께 보던 분야는 ${withJosa(field, '였다. ')}`) : '';
        add(f, A, f.move === 'new' ? 'f13corp' : 'f13corpout', 10, f.move === 'new' ? ['{inst}, {co} 지분 {own} 보유 첫 공개', '{inst}가 {co} 주주였다… 지분 {own} 공개'] : ['{inst}, {co} 지분 모두 정리', '{inst}, {co} 주주 명단에서 빠졌다'], `${why}${inst.name} 쪽은 ${f.move === 'new' ? '투자 목적을' : '처분 까닭을'} 밝히지 않았다.`, 0);
      }
      continue;
    }

    if (inst.options === 'puts') {
      const now = optionsAt(seed, inst, q, closeAt);
      const before = optionsAt(seed, inst, q - 1, closeAt);
      const fresh = now.filter((o) => !before.some((x) => x.ticker === o.ticker));
      const gone = before.filter((o) => !now.some((x) => x.ticker === o.ticker));
      let k = 0;
      for (const [o, isNew] of [...fresh.map((x) => [x, true] as const), ...gone.map((x) => [x, false] as const)]) {
        const co = shortName(o.ticker, '');
        const slots: Slots = { inst: inst.name, co, amt: money(o.value), day: base.day };
        const A = (isNew ? -1 : 1) * rng.range(0.02, 0.05);
        list.push({
          at: at + k++ * rng.int(9, 20) * MIN,
          inst: inst.key,
          ticker: o.ticker,
          headline: say(rng.pick(isNew ? ['{inst}, {co} 풋옵션 {amt} 보유 공개', '{inst}의 다음 표적은 {co}? 풋옵션 {amt} 신고'] : ['{inst}, {co} 풋옵션 모두 정리', '{inst} 풋옵션 목록에서 {co} 빠졌다']), slots, rng),
          body: say(isNew ? '공매도 보고서를 내는 {inst}가 {day} 기준 {co} 주식 {amt}어치에 걸린 풋옵션을 신고했다. 지난 분기에는 없던 이름이다.\n공매도 자체는 13F에 나오지 않는다. {inst}는 보고서를 준비하는지 묻는 말에 답하지 않았다.' : '{inst}의 {day} 기준 보유 목록에서 {co} 풋옵션이 사라졌다. 지난 분기에는 주식 {amt}어치에 걸린 풋옵션을 갖고 있었다.\n공매도 자체는 13F에 나오지 않아 남은 물량이 있는지는 알 수 없다.', slots, rng),
          A,
          kind: isNew ? 'f13put' : 'f13putout',
          s: A > 0 ? 1 : -1,
          v: { inst: inst.name, day: base.day },
          score: isNew ? 9 : 5,
        });
      }
      continue;
    }

    const line = NOTABLE[inst.type];
    if (line === undefined) continue;
    /** 이 기관에서 그 종목이 차지하는 자리 */
    const place = (f: Found) => (f.n ? `이번에 신고한 주식 ${money(total)}어치 가운데 ${(((f.n * px[f.i]) / total) * 100).toFixed(1)}%를 차지한다.` : `남은 보유 주식은 모두 ${money(total)}어치다.`);
    // 큰 회사는 한 기관이 사고팔아도 덜 놀란다
    const mega = (i: number) => Math.min(1, Math.pow(3 / capT(i), 0.3));
    let k = 0;
    for (const move of ['new', 'exit'] as const) {
      const f = moves.find((x) => x.move === move);
      if (!f) continue;
      const A = (move === 'new' ? 1 : -1) * rng.range(0.01, 0.03) * mega(f.i) * (inst.sizeT < 0.1 ? 0.6 : 1);
      add(f, A, move === 'new' ? 'f13buy' : 'f13sell', WEIGHT[inst.type]! + 2, HEAD[move], place(f), k++);
    }
    const turn = (f: Found) => Math.abs(Math.log(f.n / f.b));
    const f = moves.filter((x) => (x.move === 'add' || x.move === 'cut') && turn(x) >= line).sort((a, b) => turn(b) * Math.sqrt(b.size) - turn(a) * Math.sqrt(a.size))[0];
    if (!f) continue;
    const up = f.move === 'add';
    // 연기금·은행의 비중 조정은 0.5% 안쪽
    const small = ['연기금', '은행', '재단', '가문 자산'].includes(inst.type);
    const A = (up ? 1 : -1) * (small ? rng.range(0.002, 0.005) : rng.range(0.004, 0.012)) * mega(f.i);
    if (inst.key === 'civil' && up) add(f, A, 'fund', WEIGHT[inst.type]! + 1, ['연합 공무원연금, {co} 지분 확대'], place(f), k);
    else add(f, A, up ? 'f13buy' : 'f13sell', WEIGHT[inst.type]!, HEAD[f.move], place(f), k);
  }

  // 하루치가 넘치면 눈에 띄는 것부터 남긴다
  const days = new Map<string, Pick[]>();
  for (const x of list) {
    const d = ymdKey(etWall(x.at));
    days.set(d, [...(days.get(d) ?? []), x]);
  }
  return [...days.values()].flatMap((v) => v.sort((a, b) => b.score + Math.abs(b.A) - a.score - Math.abs(a.A)).slice(0, MAX_PER_DAY)).map(({ score: _, ...x }) => x).sort((a, b) => a.at - b.at);
}

/** 마감일 저녁: 이번 분기 공시 정리 */
function wrap(ctx: NewsContext, q: Quarter, time: number, closeAt: CloseAt, items: FilingItem[]): void {
  const { state } = ctx;
  const b = filingBoard(state.seed, time, closeAt);
  const nm = (t: string) => shortName(t, '');
  const net = b.moves.map((m) => ({ ...m, net: m.up - m.down }));
  const up = net.filter((m) => m.net > 0).sort((x, y) => y.net - x.net || y.up - x.up).slice(0, 3);
  const down = net.filter((m) => m.net < 0).sort((x, y) => x.net - y.net || y.down - x.down).slice(0, 3);
  const corp = items.filter((x) => x.kind === 'f13corp');
  const puts = items.filter((x) => x.kind === 'f13put');
  const v: Record<string, string> = { day: dayOf(q) };
  if (up[0]) Object.assign(v, { hot: nm(up[0].ticker), hotn: String(up[0].up) });
  if (down[0]) Object.assign(v, { cold: nm(down[0].ticker), coldn: String(down[0].down) });
  const many = (xs: typeof net, k: 'up' | 'down') => xs.map((m) => `${nm(m.ticker)}(${m[k]}곳)`).join(', ');
  const item = emit(ctx, {
    time,
    category: 'market',
    source: 'NACSQ 시황',
    headline: `${quarterName(q)} 기관 공시 마감… ${up[0] ? `가장 많이 늘린 종목은 ${v.hot}` : `${b.rows.length}곳 보유 내역 공개`}`,
    body: [
      `주요 기관과 상장사 ${b.rows.length}곳이 ${v.day}에 갖고 있던 주식을 모두 공개했다. 평가액을 더하면 ${money(b.rows.reduce((s, r) => s + r.value, 0))}다.`,
      [up.length && `늘린 기관이 많은 종목은 ${many(up, 'up')}이다.`, down.length && `줄인 기관이 많은 종목은 ${many(down, 'down')}이다.`].filter(Boolean).join(' '),
      [corp.length && `상장사가 새로 산 지분으로는 ${corp.map((x, k) => `${x.v.inst}의 ${k < corp.length - 1 ? nm(x.ticker) : withJosa(nm(x.ticker), '이 나왔다.')}`).join(', ')}`, puts.length && `레드 라인 리서치는 ${puts.map((x) => nm(x.ticker)).join(', ')} 풋옵션을 새로 신고했다.`].filter(Boolean).join(' '),
      '모두 분기 마지막 날의 모습이라 지금 보유량과는 다를 수 있다.',
    ].filter(Boolean).join('\n'),
    certainty: '공식',
    importance: 2,
    eventId: filingEventId(q),
    eventPhase: 'result',
  });
  item.tickers = [...up, ...down].map((m) => m.ticker).filter((t) => t in TICKER_INDEX);
  item.story = { id: `f13:${q}`, n: 0, s: 0, kind: 'f13wrap', v };
  item.inst = 'all';
  state.filings!.talk = { until: time + TALK_DAYS * DAY, v };
}

/** 한 바: 제출이 시작되기 전에 분기 계획을 세워 두고, 때가 된 기사를 낸다 */
export function stepFilings(ctx: NewsContext, closes: (() => CloseAt) | undefined): void {
  const { state, t0 } = ctx;
  if (!closes || t0 < FILING_FROM) return;
  // 가장 빠른 제출도 분기가 끝나고 20일은 지나야 나온다
  const q = quarterOf(etWall(t0 - 20 * DAY)) - 1;
  if (q >= FIRST_QUARTER && state.filings?.q !== q) {
    const end = etToUtc(deadline(q), 17 * 60 + 30) + Rng.of(state.seed, STREAM_FILING, q).int(35, 60) * MIN;
    state.filings = { q, items: planFilings(state.seed, q, closes()).filter((x) => x.at >= t0), done: [], wrapAt: end >= t0 ? end : 0 };
  }
  const f = state.filings;
  if (!f) return;
  const t1 = t0 + BAR_MS;
  while (f.items.length && f.items[0].at < t1) {
    const x = f.items.shift()!;
    f.done.push(x);
    if (x.ticker in TICKER_INDEX) publish(ctx, x);
  }
  if (f.wrapAt && f.wrapAt < t1) {
    wrap(ctx, f.q, f.wrapAt, closes(), f.done);
    f.wrapAt = 0;
    f.done = [];
  }
}

function publish(ctx: NewsContext, x: FilingItem): void {
  const { state } = ctx;
  const A = Math.abs(x.A);
  const item = emit(ctx, {
    time: x.at,
    category: 'company',
    source: 'NSEC 전자공시',
    headline: x.headline,
    body: x.body,
    certainty: '공식',
    importance: A >= 0.1 ? 3 : A >= 0.02 || x.kind === 'f13corp' ? 2 : 1,
    direct: { [x.ticker]: x.A },
    alone: true,
    kernel: KERNEL,
  });
  item.inst = x.inst;
  // 공무원연금이 지분을 늘리면 주주 서한이나 보유 목적 설명이 뒤따른다 (stories/common.ts)
  if (x.kind === 'fund') openStory(state, item, { scope: 'company', head: PENSION, ticker: x.ticker, size: 0.006, vars: storyVars(state, x.ticker, Rng.of(state.seed, STREAM_FILING, strKey(x.ticker), x.at)) });
  else item.story = { id: `f13:${x.inst}:${x.ticker}:${Math.floor(x.at / DAY)}`, n: 0, s: x.s, kind: x.kind, v: x.v };
}

/** 13F가 나오는 때에만 쓰는 기사 틀 */
export const PENSION = '연합 공무원연금, {name} 지분 확대';

/** 고담 이벤트 파트너스가 담는 회사와 그 지분(%). 펀드 규모로 살 수 있는 만큼이다 */
export function gothamStake(ticker: string): string | undefined {
  const g = INSTITUTIONS.find((x) => x.key === 'gotham')!;
  const w = g.picks![ticker];
  const c = ALL_COMPANIES.find((x) => x.ticker === ticker)!;
  if (!w) return undefined;
  const sum = Object.values(g.picks!).reduce((a, b) => a + b, 0);
  return ((g.sizeT * w * 100) / sum / c.capT).toFixed(1);
}

/** 마감 뒤 며칠 동안 커뮤니티에서 할 공시 이야기 */
export function filingTalk(state: MarketState, t0: number): Record<string, string> | null {
  const t = state.filings?.talk;
  return t && t0 < t.until ? t.v : null;
}
