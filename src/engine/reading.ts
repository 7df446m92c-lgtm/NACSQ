// 뉴스 해석: 같은 소식도 시장이 어떻게 읽느냐에 따라 주가와 경쟁사가 다르게 움직인다.
//  1) 소식이 나오면 사안·장 분위기·그동안의 주가·앞 기사 해석을 보고 읽는 방식을 하나 고른다 (readNews)
//  2) 그 방식대로 주인공 충격을 바꾸고 경쟁사 충격을 만든다. 해석이 갈리면 방향 대신 출렁임이 커진다
//  3) 장이 열려 있는 동안 지켜보다가 실제로 그렇게 움직였으면 시황 기사를 낸다 (stepReadings). 일부는 다음 날 해석이 바뀐다
//
// 주인공 충격은 어떤 상황에서든 기대값이 원래 충격과 같게 맞춘다. 경쟁사 충격은 소식 방향에 비례하고
// 몇 주에 걸쳐 모두 되돌아가므로(news.ts RIVAL_KERNEL) 길게 보면 한쪽으로 쌓이지 않는다.
import { BAR_MS, HOUR } from './calendar';
import { ALL_COMPANIES, ALL_INDEX, TICKER_INDEX } from './data/companies';
import { shortName } from './data/nicknames';
import { namedRival, rivalsOf, type Rival } from './data/rivals';
import { marketMood } from './mood';
import { RIVAL_KERNEL, addHeat, emit, heatFor, type NewsContext } from './news';
import { Rng, strKey } from './rng';
import { fillLine } from './talk/dsl';
import { companySlots, kindOf, subject } from './talk/kinds';
import type { MarketState, NewsItem, NewsRead, ReadKind, ReadWatch } from './types';

const STREAM_READ = strKey('reading');
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** 고객이 다른 곳을 찾게 되는 일 / 업계 전체를 다시 보게 되는 일. 나머지는 그 회사 안에서 끝난다 */
const MOVES_CUSTOMERS = new Set(['recall', 'accident', 'outage', 'strike', 'delay', 'churn', 'brain', 'reject', 'attack', 'leak', 'feud', 'resign', 'layoff', 'opsdown', 'penalty', 'deal', 'launch', 'science', 'suitwin', 'expand', 'discover', 'merge', 'pharma', 'approve', 'opsup', 'earnmid']);
const SHAKES_INDUSTRY = new Set(['probe', 'pressure', 'ai', 'escape', 'mystery', 'protest', 'hearing', 'hearingbad', 'hearingok', 'pharmafail', 'scandal', 'short', 'cost', 'growth', 'busy', 'earnbeat', 'earnmiss', 'callup', 'calldown']);

/** 읽는 방식별 주인공 충격 배수 (되돌림을 뺀 최종 몫) */
const OWN: Record<ReadKind, number> = { shift: 1.15, spread: 1.1, stale: -0.35, over: 1, split: 0.45, flip: -0.7, plain: 1 };
/** 과한 반응: 처음에 이만큼 크게 움직이고 하루 이틀에 걸쳐 되돌린다 */
const OVER_KERNEL = { J: 0.75, tau: HOUR, R: 0.45, tauR: 30 * HOUR };
/** 읽는 방식별로 커지는 며칠간의 출렁임 */
const STIR: Record<ReadKind, number> = { shift: 0.2, spread: 0.2, stale: 0.2, over: 0.4, split: 1, flip: 0, plain: 0 };

export interface Reading {
  read: NewsRead;
  /** 주인공 충격 배수 */
  own: number;
  kernel?: typeof OVER_KERNEL;
  rivals: Map<string, number>;
  watch: ReadWatch;
}

type Weights = Partial<Record<ReadKind, number>>;

/** 고른 방식과, 기대값이 1이 되게 맞춘 배수 */
function choose(rng: Rng, w: Weights): { k: ReadKind; own: number } {
  const ks = Object.keys(w) as ReadKind[];
  const total = ks.reduce((a, k) => a + w[k]!, 0);
  const mean = ks.reduce((a, k) => a + w[k]! * OWN[k], 0) / total;
  const k = rng.weighted(ks, ks.map((x) => w[x]!));
  return { k, own: OWN[k] / Math.max(0.5, mean) };
}

/** 경쟁사가 받는 충격 배수: 큰 회사가 흔들릴수록, 작고 변동성 큰 경쟁사일수록 크게 */
function reach(main: string, r: Rival): number {
  const a = ALL_COMPANIES[ALL_INDEX[main]];
  const b = ALL_COMPANIES[ALL_INDEX[r.ticker]];
  return Math.sqrt(r.w) * clamp(Math.pow(a.capT / b.capT, 0.35), 0.4, 2) * clamp(Math.pow(b.idio / 0.25, 0.4), 0.7, 1.4);
}

export interface ReadInput {
  ticker: string;
  A: number;
  time: number;
  headline: string;
  body: string;
  category: NewsItem['category'];
  certainty: NewsItem['certainty'];
  industry?: boolean;
  eventId?: string;
  eventPhase?: NewsItem['eventPhase'];
  /** 같은 이야기의 앞 기사를 읽은 방식 */
  prior?: ReadKind;
  /** 앞 기사 해석을 그대로 따른다 (소문 부인·확인) */
  keep?: boolean;
  /** 후속기사에 적힌 사안 */
  kind?: string;
  sequel?: boolean;
  /** 이어지는 이야기 번호 */
  of?: string;
}

export function readNews(state: MarketState, inp: ReadInput): Reading | undefined {
  const { ticker, A } = inp;
  if (Math.abs(A) < 0.004) return undefined;
  const s = A > 0 ? 1 : -1;
  const kind = inp.kind ?? kindOf({ id: '', time: inp.time, category: inp.category, source: '', headline: inp.headline, body: inp.body, tickers: [ticker], impact: { [ticker]: A * 100 }, certainty: inp.certainty, importance: 1, eventId: inp.eventId, eventPhase: inp.eventPhase }) ?? (s > 0 ? 'good' : 'bad');
  // 실적·행사 결과는 숫자와 문구가 충격 크기에 맞춰져 있으므로 경쟁사 반응만 정한다
  const fixed = !!inp.eventId;
  const named = namedRival(ticker, `${inp.headline} ${inp.body}`);
  const list = [...(named ? [named] : []), ...rivalsOf(ticker).filter((r) => r.ticker !== named?.ticker)].filter((r) => r.ticker in TICKER_INDEX);
  // 실적 발표와 어닝콜은 한 사건이므로 같은 눈으로 읽는다
  const rng = Rng.of(state.seed, STREAM_READ, fixed ? strKey(inp.eventId!) : state.newsSeq);

  let own = 1;
  let k: ReadKind;
  if (inp.keep) {
    if (!inp.prior) return undefined;
    k = inp.prior === 'spread' ? 'spread' : inp.prior === 'shift' ? 'shift' : 'plain';
  } else {
    const mood = clamp(marketMood(state), -2, 2) * s;
    const moves = MOVES_CUSTOMERS.has(kind);
    const shakes = SHAKES_INDUSTRY.has(kind);
    const w: Weights = {
      shift: named ? 6 : moves ? 2.8 : shakes ? 1.3 : 0,
      // 자사주·배당·신용등급처럼 그 회사 안에서 끝나는 일은 경쟁사로 번지지 않는다. 분위기와 같은 방향의 소식일수록 업계 전체의 일로 번진다
      spread: (named ? 0.3 : moves ? 0.8 : shakes ? 2 : 0) * (inp.industry ? 2.5 : 1) * Math.exp(0.35 * mood),
      plain: 1.4,
    };
    if (!fixed) {
      const st = state.stocks[TICKER_INDEX[ticker]];
      // 소식 전에 이미 그 방향으로 많이 움직였으면 "다 반영됐다"
      const run = (st.lnP - (st.lnAvg ?? st.lnP)) * s;
      w.stale = 0.55 * clamp(Math.exp(12 * run), 0.3, 4) * (inp.sequel ? 1.5 : 1) * Math.exp(-0.3 * mood);
      w.over = (kind === 'csr' ? 0.05 : 0.7) * Math.exp(0.5 * mood);
      w.split = 0.55 * (inp.certainty === '루머' ? 2.5 : 1);
    }
    if (inp.prior && inp.prior in w) w[inp.prior] = Math.max(1, w[inp.prior]!) * 2.5;
    const c = choose(rng, w);
    k = c.k;
    if (!fixed) own = c.own;
  }

  const size = Math.abs(A) * (fixed ? 0.4 : own > 0 ? own : 0.3);
  // 돈이 한곳으로 몰리는 날: 경쟁사가 주인공보다 더 크게 뛴다
  const rush = k === 'shift' && !fixed && rng.chance(0.2) ? rng.range(2, 3.8) : 1;
  const rivals = new Map<string, number>();
  list.slice(0, 4).forEach((r, i) => {
    const g = k === 'shift' ? -rng.range(0.9, 1.7) * rush : k === 'spread' ? rng.range(0.6, 1.3) : k === 'plain' ? -rng.range(0.1, 0.35) : 0;
    // 가장 먼저 떠오르는 경쟁사에 가장 많이 몰린다
    const a = clamp(s * size * g * reach(ticker, r) * (i === 0 ? 1.15 : k === 'shift' ? 0.7 : 1), -0.22, 0.22);
    if (Math.abs(a) >= 0.0015) rivals.set(r.ticker, a);
  });
  const order = [...rivals].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const field = list.find((r) => r.ticker === order[0]?.[0])?.field ?? '';
  const read: NewsRead = { k, s, ...(order.length && (k === 'shift' || k === 'spread') ? { rivals: order.map((x) => x[0]).slice(0, 3), field } : {}) };
  const price = (t: string) => state.stocks[TICKER_INDEX[t]].lnP;
  return {
    read,
    own,
    kernel: k === 'over' && !fixed ? OVER_KERNEL : undefined,
    rivals,
    watch: { headline: inp.headline, of: inp.of ?? '', time: inp.time, ticker, k, s, field, what: subject(kind, companySlots(ticker)) || `${shortName(ticker, '')} 소식`, rivals: order.slice(0, 3), p0: [price(ticker), ...order.slice(0, 3).map(([t]) => price(t))], hi: price(ticker), lo: price(ticker), n: 0 },
  };
}

/** 해석에 따라 출렁임·거래량을 키우고, 급등락 기사에 쓸 까닭을 남기고, 지켜볼 소식에 넣는다 */
export function applyReading(state: MarketState, r: Reading, item: NewsItem): void {
  const { read, watch } = r;
  const { k, s } = read;
  const main = shortName(watch.ticker!, '');
  const st = state.stocks[TICKER_INDEX[watch.ticker!]];
  const big = Math.min(1, Math.abs((item.impact[watch.ticker!] ?? 0) / 100) / 0.025 + (k === 'split' ? 0.4 : 0));
  const stir = (x: typeof st, v: number) => (x.earnVol = Math.min(2, (x.earnVol ?? 0) + v));
  if (STIR[k] && !item.eventId) stir(st, STIR[k] * big);
  const head = item.headline.replace('[루머] ', '').replace(/"/g, "'");
  for (const [t, A] of r.rivals) {
    const x = state.stocks[TICKER_INDEX[t]];
    addHeat(state, TICKER_INDEX[t], 0.8 * heatFor(A));
    if (Math.abs(A) < 0.012) continue;
    stir(x, 0.15 * Math.min(1, Math.abs(A) / 0.03));
    const why = k === 'shift' ? (s < 0 ? '반사이익을 볼 수 있다는' : '점유율을 뺏길 수 있다는') : k === 'spread' ? (s < 0 ? '업계 전체로 번질 수 있다는' : '업황이 좋다는 신호라는') : undefined;
    if (why) x.echo = { text: `앞서 나온 경쟁사 ${main}의 "${head}" 소식을 두고 ${why} 해석이 나왔다.`, time: item.time, dir: A > 0 ? 1 : -1 };
  }
  if (k === 'stale' && !item.eventId) {
    // 소식과 반대로 움직였으니 소식 자체를 까닭으로 들지 않는다
    delete st.lastCause;
    st.echo = { text: `앞서 "${head}" ${item.certainty === '루머' ? '소문이 돌았지만' : '소식이 나왔지만'} 이미 주가에 반영됐다는 해석이 많았다.`, time: item.time, dir: s > 0 ? -1 : 1 };
  }
  item.read = read;
  if (k === 'plain' || item.eventPhase === 'call') return;
  watch.of ||= item.eventId ? `e:${item.eventId}` : item.id;
  if (!item.eventId) item.read.of = watch.of;
  const list = (state.reads ??= []);
  list.push(watch);
  if (list.length > 60) list.shift();
}

/** 거시 지표 해석. 경기 지표가 나쁜데 금리 인하 기대로 오르거나, 너무 좋아서 긴축 걱정으로 내린다 */
export function readMacro(state: MarketState, headline: string, base: number, growth: boolean, key: number): { own: number; read: NewsRead } {
  const s = base >= 0 ? 1 : -1;
  if (!base) return { own: 1, read: { k: 'plain', s } };
  const rng = Rng.of(state.seed, STREAM_READ, key, strKey(headline));
  const mood = clamp(marketMood(state), -2, 2) * s;
  // 금리가 높을수록 경기보다 금리를 먼저 본다
  const tight = clamp(((state.schedule.policyRate ?? 4.25) - 2) / 2.5, 0.2, 1.4);
  // 지표는 좋고 나쁨이 반반이라 기대값을 따로 맞추지 않는다. 맞추면 지수가 지나치게 출렁인다
  const { k } = choose(rng, { plain: 3, flip: growth ? 1.3 * tight : 0.15, over: 0.6 * Math.exp(0.4 * mood), split: 0.5 });
  if (k === 'split') state.marketVol = Math.min(2.5, state.marketVol * 1.15);
  return { own: OWN[k] * 1.1, read: { k, s } };
}

export function watchMacro(state: MarketState, item: NewsItem, read: NewsRead): void {
  item.read = read;
  if (read.k !== 'flip') return;
  const of = item.eventId ? `e:${item.eventId}` : item.id;
  if (!item.eventId) item.read.of = of;
  const p = Math.log(state.index.level);
  (state.reads ??= []).push({ headline: item.headline, of, time: item.time, k: read.k, s: read.s, field: '', what: item.headline.split('…')[0].replace(/\(.*?\)/g, '').replace(/ [\d.+-]+(%| ?만 ?[명건])?$/, '').trim(), rivals: [], p0: [p], hi: p, lo: p, n: 0 });
}

// ── 시황 기사 ──
// 자리표: {co} 주인공, {rv} 가장 크게 움직인 경쟁사, {rvs} 경쟁사들, {field} 시장, {what} 사안, {m} 주인공 등락, {r} 경쟁사 등락, {rj} 경쟁사 등락과 급등·상승, {deed} 회사 이름을 뺀 사안
const H: Record<string, string[]> = {
  shiftbad: ['{rv} {rj}… {what}에 반사이익 기대', '{co} 고객 어디로 가나… {rv} {rj}', '{what}, 웃은 쪽은 {rv}… {rj}'],
  shiftgood: ['{rv} {rj}… {what}에 점유율 걱정', '{what}에 경쟁사 {rv} {rj}', '{co} 치고 나가자 {rv} {rj}'],
  spreadbad: ['{what}, 업계 전체로 번지나… {rvs} {jump}', '{co} 악재에 {field} 관련주 함께 {jump}… {rv} {r}'],
  spreadgood: ['{what}에 {field} 관련주 함께 {jump}… {rv} {r}', '{co} 호재, 경쟁사에도 훈풍… {rv} {rj}'],
  stalebad: ['{co}, 나쁜 소식에도 {m}… "이미 반영됐다"', '{deed}에도 {co} {m}… 불확실성 걷혔다는 해석'],
  stalegood: ['{co}, 좋은 소식에 되레 {m}… 재료 소멸', '{deed} 나오자 차익 실현… {co} {m}'],
  overbad: ['{co} {m}… {deed}에 투매', '{deed}에 {co} {m}, 과한 반응이라는 말도'],
  overgood: ['{co} {m}… {deed}에 매수 몰려', '{deed}에 {co} {m}, 너무 빠르다는 말도'],
  splitbad: ['{co} 위아래로 출렁… {deed} 두고 해석 엇갈려', '{co} 변동성 확대… {deed} 파장 놓고 의견 갈려'],
  splitgood: ['{co} 위아래로 출렁… {deed} 두고 해석 엇갈려', '{co} 변동성 확대… {deed} 값어치 놓고 의견 갈려'],
  flipbad: ['나쁜 지표에 오른 증시… 금리 인하 기대가 앞서', '{what} 부진에도 지수 {m}… "금리 내릴 이유 늘었다"'],
  flipgood: ['좋은 지표에 내린 증시… 긴축 걱정이 앞서', '{what} 호조에도 지수 {m}… "금리 인하 멀어졌다"'],
  backshiftbad: ['{rv} 반사이익 기대 식어… {r}', '{what} 해석 달라져… {rv} {r}, 업계로 번질 걱정'],
  backshiftgood: ['{rv} 점유율 걱정 덜어… {r} 반등', '{what} 다시 보니… {rv} {r}, 낙폭 되찾아'],
  backspreadbad: ['"{co}만의 문제"… {rv} {r} 반등', '{what} 해석 달라져… {rv} {r}, 옥석 가리기'],
  backspreadgood: ['{co} 훈풍 식어… {rv} {r}', '"{co}만 좋은 것"… {rv} {r} 되돌림'],
  backoverbad: ['{co} 투매 멎자 반등… {m}', '{deed} 충격 과했나… {co} {m} 되찾아'],
  backovergood: ['{co} 과열 식어… {m}', '{deed} 흥분 가라앉자 {co} {m} 되돌림'],
};
const B: Record<string, string> = {
  shiftbad: '시장은 {co}의 {field} 고객이 {rv} 쪽으로 옮겨 갈 수 있다고 읽었다.',
  shiftgood: '시장은 {co}가 {field} 시장에서 {rv}의 몫을 가져갈 수 있다고 읽었다.',
  spreadbad: '시장은 {co} 한 곳이 아니라 {field} 업계 전체의 문제로 읽었다.',
  spreadgood: '시장은 {field} 수요가 살아났다는 신호로 읽었다.',
  stalebad: '걱정하던 일이 드러나면서 불확실성이 줄었다는 해석이 많았다.',
  stalegood: '기대가 미리 주가에 들어가 있었다는 해석이 많았다.',
  overbad: '파장을 확인하기 전에 팔고 보자는 주문이 몰렸다.',
  overgood: '늦기 전에 사자는 주문이 짧은 시간에 몰렸다.',
  splitbad: '한쪽은 일회성으로, 다른 쪽은 더 큰 문제의 시작으로 봤다.',
  splitgood: '한쪽은 실적으로 이어질 일로, 다른 쪽은 이름뿐인 소식으로 봤다.',
  flipbad: '경기가 식으면 연합준비은행이 금리를 내릴 수 있다는 기대가 더 컸다.',
  flipgood: '경기가 뜨거우면 연합준비은행이 금리를 내리기 어렵다는 걱정이 더 컸다.',
  backshiftbad: '고객이 옮겨 갈 것이라는 기대보다 같은 일이 {rv}에도 생길 수 있다는 걱정이 커졌다.',
  backshiftgood: '{field} 시장이 커지면 {rv}에도 몫이 돌아간다는 쪽으로 해석이 바뀌었다.',
  backspreadbad: '{co}의 문제가 {rv}와는 상관없다는 쪽으로 해석이 바뀌었다.',
  backspreadgood: '{co}의 성과가 {rv}까지 이어지지는 않는다는 쪽으로 해석이 바뀌었다.',
  backoverbad: '처음 반응이 지나쳤다고 본 매수 주문이 들어왔다.',
  backovergood: '처음 반응이 지나쳤다고 본 차익 실현 주문이 나왔다.',
};
/** 해석 → 커뮤니티 사안 (talk/readTalk.ts) */
const TALK: Record<string, string> = {
  shiftbad: 'readwin', shiftgood: 'readlose', spreadbad: 'readcontag', spreadgood: 'readtide', stalebad: 'readshrug', stalegood: 'readsold', overbad: 'readpanic', overgood: 'readhype',
  splitbad: 'readsplit', splitgood: 'readsplit', flipbad: 'readbadgood', flipgood: 'readgoodbad',
  backshiftbad: 'readback', backshiftgood: 'readback', backspreadbad: 'readback', backspreadgood: 'readback', backoverbad: 'readback', backovergood: 'readback',
};

const move = (d: number) => Math.exp(d) - 1;
const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
const jump = (x: number) => (x >= 0.1 ? '폭등' : x >= 0.045 ? '급등' : x >= 0 ? '상승' : x > -0.045 ? '하락' : x > -0.1 ? '급락' : '폭락');

function article(ctx: NewsContext, w: ReadWatch, time: number, now: number[], back: boolean): boolean {
  const tone = `${back ? 'back' : ''}${w.k}${w.s > 0 ? 'good' : 'bad'}`;
  const rng = Rng.of(ctx.state.seed, STREAM_READ, strKey(w.of), Math.round(w.time / 1000), back ? 1 : 0);
  const d = now.map((p, i) => move(p - w.p0[i]));
  // 해석과 같은 방향으로 크게 움직인 경쟁사부터
  const dir = d[1] === undefined ? 1 : Math.sign(w.rivals[0][1]) * (back ? -1 : 1);
  const rv = w.rivals.map(([t], i) => ({ t, r: d[i + 1] })).filter((x) => x.r * dir > 0.004).sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  const nick = (t: string) => shortName(t, '');
  const slots: Record<string, string> = {
    co: w.ticker ? nick(w.ticker) : '',
    what: w.what,
    deed: w.ticker && w.what.startsWith(`${nick(w.ticker)} `) ? w.what.slice(nick(w.ticker).length + 1) : w.what,
    m: pct(d[0]),
    field: rivalsOf(w.ticker ?? '').find((x) => x.ticker === rv[0]?.t)?.field ?? w.field,
    ...(rv.length ? { rv: nick(rv[0].t), rvs: rv.slice(0, 2).map((x) => nick(x.t)).join('·'), r: pct(rv[0].r), jump: jump(rv[0].r), rj: `${Math.abs(rv[0].r * 100).toFixed(1)}% ${jump(rv[0].r)}` } : {}),
  };
  const list = H[tone].filter((h) => fillLine(h, slots, rng) !== null && (!h.includes('{rvs}') || rv.length > 1));
  if (!list.length) return false;
  // 같은 회사들 얘기를 반나절 안에 또 쓰지 않는다
  const seen = (ctx.state.recentHeads ??= {});
  const lead = `read|${rv[0]?.t ?? w.ticker ?? ''}`;
  if (time - (seen[lead] ?? -Infinity) < 10 * HOUR) return false;
  seen[lead] = time;
  const facts = w.k === 'split' ? `${slots.co} 주가는 ${pct(move(w.lo - w.p0[0]))}와 ${pct(move(w.hi - w.p0[0]))} 사이를 오갔다` : [...(w.ticker ? [`${slots.co} ${slots.m}`] : [`NACSQ Composite ${slots.m}`]), ...rv.map((x) => `${nick(x.t)} ${pct(x.r)}`)].join(', ');
  const item = emit(ctx, {
    time,
    category: 'market',
    source: 'NACSQ 시황',
    headline: fillLine(rng.pick(list), slots, rng)!,
    body: `${fillLine(B[tone], slots, rng)!} ${back ? '해석이 바뀐 뒤' : '소식이 나온 뒤'} ${facts}.`,
    certainty: '공식',
    importance: Math.max(...d.map(Math.abs)) > 0.07 ? 3 : 2,
  });
  item.tickers = [...(w.ticker ? [w.ticker] : []), ...rv.map((x) => x.t)];
  item.read = { k: w.k, s: w.s, of: w.of, kind: TALK[tone], what: w.what, ...(rv.length ? { rivals: rv.map((x) => x.t), field: slots.field } : {}) };
  return true;
}

/** 소식이 나온 뒤 지켜보는 시간 (장중 바). 25분 뒤부터 다섯 시간까지 */
const FIRST = 5;
const LAST = 60;

/** 장이 열린 바마다: 해석대로 움직였으면 시황 기사, 때가 되면 해석이 바뀐다 */
export function stepReadings(ctx: NewsContext): void {
  const { state, t0 } = ctx;
  if (!state.reads?.length) return;
  const keep: ReadWatch[] = [];
  for (const w of state.reads) {
    if (w.time >= t0 + BAR_MS) {
      keep.push(w);
      continue;
    }
    const tickers = [...(w.ticker ? [w.ticker] : []), ...w.rivals.map(([t]) => t)];
    const now = w.ticker ? tickers.map((t) => state.stocks[TICKER_INDEX[t]].lnP) : [Math.log(state.index.level)];
    const at = t0 + BAR_MS - 1000;
    if (w.again && w.n < 0) {
      // 해석이 바뀌는 때를 기다린다
      if (at < w.again) {
        keep.push(w);
        continue;
      }
      if (w.k !== 'over') {
        const rng = Rng.of(state.seed, STREAM_READ, strKey(w.of), Math.round(w.time / 1000), 2);
        for (const [t, A] of w.rivals) {
          const B_ = clamp(-A * rng.range(0.8, 1.5), -0.15, 0.15);
          state.impulses.push({ target: TICKER_INDEX[t], A: B_, ...RIVAL_KERNEL, t0: at });
          addHeat(state, TICKER_INDEX[t], 0.6 * heatFor(B_));
        }
      }
      keep.push({ ...w, n: 0, p0: now });
      continue;
    }
    w.n++;
    w.hi = Math.max(w.hi, now[0]);
    w.lo = Math.min(w.lo, now[0]);
    if (w.n < FIRST) {
      keep.push(w);
      continue;
    }
    const d = now.map((p, i) => p - w.p0[i]);
    if (happened(w, d)) {
      if (!article(ctx, w, at, now, !!w.again) || w.again) continue;
      const rng = Rng.of(state.seed, STREAM_READ, strKey(w.of), Math.round(w.time / 1000), 3);
      if (w.k === 'over' || ((w.k === 'shift' || w.k === 'spread') && rng.chance(0.35))) keep.push({ ...w, n: -1, again: at + rng.range(5, 30) * HOUR, move: w.k === 'over' ? d[0] : undefined, p0: now });
      continue;
    }
    if (w.n < LAST * (w.again && w.k === 'over' ? 3 : 1)) keep.push(w);
  }
  state.reads = keep;
}

/** 주가가 정말 해석대로 움직였나 */
function happened(w: ReadWatch, d: number[]): boolean {
  if (w.k === 'shift' || w.k === 'spread') {
    if (!w.rivals.length) return false;
    const dir = Math.sign(w.rivals[0][1]) * (w.again ? -1 : 1);
    if (!w.again && d[0] * w.s < 0.003) return false;
    return d.slice(1).some((x) => x * dir > 0.022);
  }
  if (w.k === 'over') return w.again ? d[0] * w.s < -Math.max(0.015, 0.3 * Math.abs(w.move ?? 0)) : d[0] * w.s > 0.028;
  if (w.k === 'stale') return d[0] * w.s < -0.012;
  if (w.k === 'split') return w.hi - w.lo > 0.028 && w.hi - w.p0[0] > 0.008 && w.p0[0] - w.lo > 0.008;
  if (w.k === 'flip') return d[0] * w.s < -0.0035;
  return false;
}
