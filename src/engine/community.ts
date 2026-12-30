// 커뮤니티 글 만들기 (엔진 12장).
// - 글감은 메인 화면 "실시간 이슈"와 같은 순위에서 나온다 (issues.ts). 이슈마다 그 사안의 대본(talk/)에서 글을 고른다.
// - 그다음이 장 분위기: 최근 5거래일과 오늘 지수를 보고 오르는 장이면 긍정, 내리는 장이면 부정 글이 주를 이룬다.
// - 나머지는 많이 움직인 종목, 거래 인증, 회사 이야기.
// - 글 수를 줄이고 한 글에 댓글이 이어지게 한다. 최근에 쓴 글·댓글 대본은 다시 쓰지 않는다.
// 아크 전조 루머의 약 30%만 사실이다 [확정]. 플레이어는 어느 것이 진짜인지 모른다.

import { pandoraTransitionSoon } from './arcs';
import { BAR_MS, DAY, etWall, type Session } from './calendar';
import { BADGES } from './data/community';
import { COMPANIES, N, TICKER_INDEX } from './data/companies';
import { etfTalk } from './etfNews';
import { filingTalk } from './filingNews';
import { rankIssues } from './issues';
import { seasoning } from './listings';
import { writerFor } from './nick';
import { indexTrend, marketMood } from './mood';
import { recordTalk } from './records';
import { breakAt, kstDayHour, type Break } from './restDay';
import { Rng, STREAM } from './rng';
import { fillLine, type Line, type Slots } from './talk/dsl';
import { KINDS } from './talk/index';
import { companySlots, newsSign, subject, topicOf, type Topic } from './talk/kinds';
import { LIVE, buildThread, voiceLine, weightedPick } from './talk/thread';
import type { Comment, MarketState, NewsItem, Post, TradeProof } from './types';

export { indexTrend, marketMood };

const MIN = 60_000;
const BARS_PER_DAY = DAY / BAR_MS;
/** 이만큼의 글·댓글 대본은 다시 쓰지 않는다 (글은 사흘쯤) */
const POST_MEMORY = 300;
const COMMENT_MEMORY = 700;
/** 이슈별로 쓴 글 수를 기억하는 개수 */
const TALLY = 80;

/** 다시 열리기 전 이만큼(시간)은 개장 준비 이야기를 한다 */
const EVE = 12;
/** 쉬는 날 이야기 글은 이만큼 기억한다 (두세 주 치) */
const REST_MEMORY = 400;

/** 한 시간에 올라오는 글 수 */
function ratePerHour(session: Session, rest: Break | null): number {
  // 현실에서도 주말 글은 평일의 60% 안팎까지만 준다. 다시 열리기 전 반나절은 조금 붐빈다
  if (rest) return rest.left <= EVE ? 2.1 : 1.7;
  return session === 'regular' ? 7.5 : session === 'pre' ? 3.2 : session === 'day' ? 4 : 2;
}

export interface CommunityInput {
  state: MarketState;
  bar: number;
  t0: number;
  session: Session;
  /** 최근 24시간 뉴스 */
  recentNews: NewsItem[];
  /** 종목별 상대 거래량 (평소 = 1) */
  activity?: Float64Array;
}

/** 지금 장에 맞는 대본. 첫 번째가 주로 쓰는 것 */
export function marketScenes(state: MarketState): string[] {
  const { day, week } = indexTrend(state);
  const mood = marketMood(state);
  if (day <= -0.022) return ['crash', 'bear'];
  if (week > 0.015 && day < -0.006) return ['pullback'];
  if (week < -0.015 && day > 0.006) return ['rebound'];
  if (mood > 0.15) return [mood > 1 ? 'bull2' : 'bull1', 'bull'];
  if (mood < -0.15) return [mood < -1 ? 'bear2' : 'bear1', 'bear'];
  return ['flat', 'mid'];
}

const pctText = (x: number) => `${x >= 0 ? '+' : ''}${(Math.round(x * 1000) / 10).toFixed(1)}%`;
const money = (v: number) => `${v >= 0 ? '+' : '-'}${Math.round(Math.abs(v)).toLocaleString('en-US')} NUD`;

function badgeOf(rng: Rng): string | undefined {
  let r = rng.next();
  for (const [b, p] of BADGES) {
    if (r < p) return b;
    r -= p;
  }
  return undefined;
}

/** 사상 최고가보다 비싸게 산 사람은 없다. 최고가 근처에서 큰 손실이 나오면 그만큼 이익으로 바꾼다 */
function possible(state: MarketState, ticker: string, ret: number): number {
  const i = TICKER_INDEX[ticker];
  const ath = state.records?.[i]?.ath;
  return ath && ret < state.stocks[i].display / ath - 1 ? Math.abs(ret) : ret;
}
/** 팔았거나 아직 안 산 사람의 글에는 보유 수익률을 붙이지 않는다 */
const NOT_HOLDING = /팔았|팔고 나|안 삼|사려고|못 산/;

/** 거래 인증 (구매·판매·보유). 수량·평단·손익은 지금 가격으로 맞춘다 */
function makeProof(ticker: string, px: number, change: number, t0: number, rng: Rng, state: MarketState): TradeProof {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const shares = Math.max(1, Math.round(Math.exp(Math.log(9000) + 1.25 * rng.normal()) / px));
  const r = rng.next();
  if (r < 0.35) return { kind: 'buy', shares, avg: round2(px), price: round2(px) };
  // 오늘 오른 종목은 익절, 내린 종목은 손절 쪽으로 치우친다
  const ret = Math.max(-0.7, Math.min(3, (0.04 + 0.22 * rng.normal() + 4 * change) * seasoning(ticker, t0)));
  const avg = round2(px / (1 + possible(state, ticker, ret)));
  return { kind: r < 0.75 ? 'sell' : 'hold', shares, avg, price: round2(px), pnl: (px - avg) * shares };
}

interface Draft {
  line: Line;
  topic: Pick<Topic, 'kind' | 'sign' | 'ticker' | 'slots' | 'rumor' | 'read'>;
  tag: Post['tag'];
  also?: string[];
  news?: NewsItem;
  ticker?: string;
  proof?: TradeProof;
  truth?: boolean;
  /** 댓글 수의 평균 */
  talk: number;
}

export function generatePosts(inp: CommunityInput): Post[] {
  const { state, bar, t0, session } = inp;
  const rng = Rng.of(state.seed, STREAM.community, bar);
  const open = session !== 'closed';
  const rest = breakAt(t0);
  const changes = state.stocks.map((s) => (s.prevClose > 0 ? s.display / s.prevClose - 1 : 0));
  const { day, week } = indexTrend(state);
  const mood = marketMood(state);
  const act = inp.activity ?? new Float64Array(N).fill(1);

  // 거래가 몰리거나 지수가 크게 움직이면 글이 조금 늘어난다
  const caps = COMPANIES.map((c) => Math.pow(c.capT, 0.55));
  const busy = COMPANIES.reduce((a, _, i) => a + caps[i] * Math.max(0.2, act[i]), 0) / caps.reduce((a, b) => a + b, 0);
  const heat = open ? Math.max(0.7, Math.min(1.8, Math.pow(busy, 0.5) * (1 + 12 * Math.abs(day)))) : 1;
  // 쉬는 날에는 글이 뜸해 우연히 몇 시간씩 비기도 한다. 게시판이 멈춘 것처럼 보이지 않게 한 시간 반이 지나면 하나는 올린다
  const quiet = rest && t0 - (state.lastPostAt ?? t0) > 90 * MIN ? 1 : 0;
  const count = Math.max(quiet, rng.poisson((ratePerHour(session, rest) / 12) * heat));

  const seenPosts = (state.recentPostKeys ??= []);
  const seenComments = (state.recentCommentKeys ??= []);
  const tally = (state.talkTally ??= []);
  const postUsed = new Set(seenPosts);
  const commentUsed = new Set(seenComments);
  const tallyOf = (k: string) => tally.find(([id]) => id === k)?.[1] ?? 0;
  const addTally = (k: string) => {
    const e = tally.find(([id]) => id === k);
    if (e) e[1]++;
    else tally.push([k, 1]);
    if (tally.length > TALLY) tally.splice(0, tally.length - TALLY);
  };

  const news = inp.recentNews.filter((n) => n.time <= t0);
  const issues: { n: NewsItem; topic: Topic }[] = [];
  let loaded = false;
  const loadIssues = () => {
    if (loaded) return issues;
    loaded = true;
    for (const n of rankIssues(news, t0, 10)) {
      const topic = topicOf(n);
      if (topic) issues.push({ n, topic });
    }
    return issues;
  };

  /** 아직 안 쓴 대본 가운데 채울 수 있는 것. 장 분위기와 같은 쪽 글이 더 잘 나온다 */
  const choose = (lines: Line[], slots: Slots, k: number): Line | undefined =>
    weightedPick(
      lines.filter((l) => !postUsed.has(l.key) && !(rest && LIVE.test(l.text)) && fillLine(l.text, slots, new Rng(1)) !== null),
      (l) => Math.exp(k * mood * l.s),
      rng,
    );

  /** 쉬는 날 이야기: 심심함, 휴장, 다음 개장 걱정과 기대. 마지막 장과 쉬는 동안 나온 소식에 맞춰 고른다 */
  const seenRest = (state.recentRestKeys ??= []);
  const restDraft = (): Draft | null => {
    if (!rest) return null;
    const last = state.futures?.dayChg ?? 0;
    const bad = loadIssues().find((x) => x.topic.sign < 0 && x.n.importance >= 2 && x.topic.slots.subj);
    const at = kstDayHour(rest.opens);
    const slots: Slots = {
      again: at.dow,
      opens: `${at.dow} ${at.hour}`,
      left: String(rest.left),
      hol: rest.holiday ?? undefined,
      ldn: last < -0.004 ? pctText(last).slice(1) : undefined,
      lup: last > 0.004 ? pctText(last).slice(1) : undefined,
      wk: (last < 0 ? week < -0.003 : week > 0.003) ? pctText(week) : undefined,
      iss: bad?.topic.slots.subj,
    };
    const scenes: [string, number][] = [
      ['restday', 1],
      ['restwk', rest.weekend && !rest.today ? 0.6 : 0],
      ['resthol', rest.today ? 1.4 : 0],
      ['restlong', rest.days >= 3 ? 0.6 : 0],
      ['resteve', rest.left <= EVE ? 2.2 : 0],
      ['restdown', last < -0.004 ? 0.5 + Math.min(1.5, -60 * last) : 0],
      ['restup', last > 0.004 ? 0.5 + Math.min(1, 40 * last) : 0],
      ['restbad', bad ? 0.7 : 0],
    ];
    const live = scenes.filter(([, w]) => w > 0);
    const fresh = (k: string) => KINDS[k].posts.filter((l) => !seenRest.includes(l.key) && fillLine(l.text, slots, new Rng(1)) !== null);
    const left = live.map(([k, w]) => ({ k, w, lines: fresh(k) })).filter((x) => x.lines.length);
    const scene = weightedPick(left, (x) => x.w * Math.min(1, x.lines.length / 3), rng);
    if (!scene) {
      // 다 썼으면 오래된 4분의 1을 잊는다. 더 잊으면 긴 연휴 뒤 주말에 방금 쓴 글이 되풀이된다. 이번에는 다른 글감으로 넘어간다
      seenRest.splice(0, Math.ceil(seenRest.length / 4));
      return null;
    }
    const line = weightedPick(scene.lines, (l) => Math.exp(0.35 * mood * l.s), rng)!;
    seenRest.push(line.key);
    if (seenRest.length > REST_MEMORY) seenRest.splice(0, seenRest.length - REST_MEMORY);
    return { line, topic: { kind: scene.k, sign: 0, slots, rumor: false }, tag: line.q ? '질문' : '잡담', talk: 6 };
  };

  /** 실시간 이슈 글 */
  const issueDraft = (): Draft | null => {
    const list = loadIssues();
    // 순위가 높을수록 많이, 이미 많이 얘기한 이슈는 덜 나온다
    const pickable = list.map((x, i) => ({ ...x, w: Math.pow(i + 1, -0.6) * Math.exp(-0.35 * tallyOf(x.n.id)) })).filter((x) => tallyOf(x.n.id) < (x.n.importance === 3 ? 10 : x.n.importance === 2 ? 6 : 4));
    for (let k = 0; k < 4 && pickable.length; k++) {
      const x = weightedPick(pickable, (y) => y.w, rng)!;
      pickable.splice(pickable.indexOf(x), 1);
      const kind = KINDS[x.topic.kind];
      // 대부분은 긴 글, 가끔 한 줄 글
      const line = rng.chance(0.93) ? choose(kind.posts, x.topic.slots, 0.35) : choose(kind.says.filter((l) => l.replies.length > 0 || l.text.length > 24), x.topic.slots, 0.35);
      if (!line) continue;
      const debate = line.replies.some((c) => c.replies.length > 0);
      return {
        line,
        topic: x.topic,
        news: x.n,
        ticker: x.topic.ticker,
        tag: line.q ? '질문' : x.topic.rumor ? '뇌피셜' : debate ? '토론' : '잡담',
        talk: x.n.importance === 3 ? 10 : x.n.importance === 2 ? 7.5 : 5.5,
      };
    }
    return null;
  };

  /** 장 분위기 글 */
  const marketDraft = (): Draft | null => {
    // 쉬는 날에는 restDraft가 대신한다 (장 분위기 대본은 장이 열린 날의 말이다)
    if (rest) return null;
    const scenes = marketScenes(state);
    const order = [...changes.keys()].sort((a, b) => changes[b] - changes[a]);
    const best = order[0];
    const worst = order[N - 1];
    const nm = (i: number) => companySlots(COMPANIES[i].ticker).co;
    const good = loadIssues().find((x) => x.topic.sign > 0 && x.topic.slots.subj);
    const bad = loadIssues().find((x) => x.topic.sign < 0 && x.topic.slots.subj);
    const bull = scenes.includes('bull');
    const bear = scenes.includes('bear');
    const slots: Slots = {
      // 오르는 장 대본에 마이너스 숫자가 들어가면 말이 안 맞으므로 비운다
      tpct: (bull && week < 0.003) || (bear && week > -0.003) ? undefined : pctText(week),
      dpct: Math.abs(day) < 0.0005 || (bull && day < 0.002) || (bear && day > -0.002) ? undefined : pctText(day),
      idx: Math.round(state.index.level).toLocaleString('en-US'),
      top: open && changes[best] > 0.01 ? nm(best) : undefined,
      bot: open && changes[worst] < -0.01 ? nm(worst) : undefined,
      t: COMPANIES[mood < 0 ? worst : best].ticker,
      iss: bad?.topic.slots.subj,
      good: good?.topic.slots.subj,
    };
    const line = choose(scenes.flatMap((k) => KINDS[k].posts), slots, 0.9);
    if (!line) return null;
    const kind = scenes.find((k) => KINDS[k].posts.includes(line))!;
    return { line, topic: { kind, sign: 0, slots, rumor: false }, also: scenes.filter((k) => k !== kind), tag: line.q ? '질문' : '잡담', talk: 6 };
  };

  /** 많이 움직인 종목 글. 같은 방향 소식이 있으면 그 얘기를 한다 */
  const moverDraft = (): Draft | null => {
    if (!open) return null;
    const cand = [...changes.keys()].filter((i) => Math.abs(changes[i]) >= 0.02 && tallyOf(`m:${COMPANIES[i].ticker}:${Math.sign(changes[i])}`) < 3);
    const i = weightedPick(cand, (k) => caps[k] * Math.abs(changes[k]), rng);
    if (i === undefined) return null;
    const t = COMPANIES[i].ticker;
    const up = changes[i] > 0;
    const cause = causeOf(news, t, up ? 1 : -1);
    const why = cause && topicOf(cause)?.slots.subj;
    const kind = `${up ? 'up' : 'down'}${why ? 'news' : 'none'}`;
    const slots: Slots = { ...companySlots(t), up: up ? pctText(changes[i]) : undefined, dn: up ? undefined : pctText(changes[i]), why };
    const line = choose(KINDS[kind].posts, slots, 0.35);
    if (!line) return null;
    addTally(`m:${t}:${up ? 1 : -1}`);
    return { line, topic: { kind, sign: 0, ticker: t, slots, rumor: false }, news: why ? cause : undefined, ticker: t, tag: line.q ? '질문' : '잡담', talk: 5 };
  };

  /** 요 며칠 최고가를 쓴 종목 이야기. 기사가 이슈에서 내려간 뒤에도 며칠은 이어진다. 한 종목은 하루 두 번까지 */
  const recordDraft = (): Draft | null => {
    const today = Math.floor(t0 / DAY);
    const x = weightedPick(recordTalk(state, t0).filter((r) => tallyOf(`r:${COMPANIES[r.i].ticker}:${today}`) < 2), (r) => r.w, rng);
    if (!x) return null;
    const t = COMPANIES[x.i].ticker;
    const slots: Slots = { ...companySlots(t), ...x.slots };
    slots.subj = subject(x.kind, slots);
    const line = choose(KINDS[x.kind].posts, slots, 0.35);
    if (!line) return null;
    addTally(`r:${t}:${today}`);
    return { line, topic: { kind: x.kind, sign: 0, ticker: t, slots, rumor: false }, ticker: t, tag: line.q ? '질문' : '토론', talk: 6.5 };
  };

  /** 기관 공시 마감 뒤 며칠 동안의 공시 이야기. 하루 두 번까지 */
  const filings = filingTalk(state, t0);
  const filingDraft = (): Draft | null => {
    const id = `f13:${Math.floor(t0 / DAY)}`;
    if (!filings || tallyOf(id) >= 2) return null;
    const slots: Slots = { ...filings, subj: KINDS.f13wrap.subj };
    const line = choose(KINDS.f13wrap.posts, slots, 0.2);
    if (!line) return null;
    addTally(id);
    return { line, topic: { kind: 'f13wrap', sign: 0, slots, rumor: false }, tag: line.q ? '질문' : '토론', talk: 6.5 };
  };

  /** 새해에 처음 나온 ETF 이야기 */
  const etf = etfTalk(state, t0);
  const etfDraft = (): Draft | null => {
    const id = `etf:${Math.floor(t0 / DAY)}`;
    if (!etf || tallyOf(id) >= etf.n) return null;
    const slots: Slots = { ...etf.v, subj: KINDS[etf.kind].subj };
    const told = (state.recentEtfKeys ??= []);
    const line = choose(KINDS[etf.kind].posts.filter((l) => !told.includes(l.key)), slots, 0.2);
    if (!line) {
      if (told.length > 20) told.splice(0, 10);
      return null;
    }
    told.push(line.key);
    addTally(id);
    return { line, topic: { kind: etf.kind, sign: 0, slots, rumor: false }, tag: line.q ? '질문' : '토론', talk: 6.5 };
  };

  const pickStock = () => weightedPick([...changes.keys()], (i) => caps[i] * Math.max(0.3, act[i]) * (1 + 6 * Math.abs(changes[i])), rng)!;

  const proofDraft = (): Draft | null => {
    if (!open) return null;
    const i = pickStock();
    const t = COMPANIES[i].ticker;
    const proof = makeProof(t, state.stocks[i].display, changes[i], t0, rng, state);
    const kind = proof.kind === 'buy' ? 'buyproof' : proof.kind === 'hold' ? 'holdproof' : proof.pnl! >= 0 ? 'profitproof' : 'lossproof';
    const slots: Slots = {
      ...companySlots(t),
      n: proof.shares.toLocaleString('en-US'),
      pnl: proof.pnl === undefined ? undefined : money(proof.pnl),
      dayword: changes[i] > 0.01 ? '오르는 날에' : changes[i] < -0.01 ? '빠지는 날에' : '이런 날에',
    };
    const line = choose(KINDS[kind].posts, slots, 0);
    return line ? { line, topic: { kind, sign: 0, ticker: t, slots, rumor: false }, ticker: t, tag: '인증', proof, talk: 3.5 } : null;
  };

  const companyDraft = (): Draft | null => {
    const et = etWall(t0).minuteOfDay;
    const edge = session === 'regular' && (et < 10 * 60 || et >= 15 * 60 + 40);
    if (edge && rng.chance(0.4)) {
      const line = choose(KINDS.openclose.posts.filter((l) => (et < 10 * 60) === /개장/.test(l.text)), {}, 0);
      if (line) return { line, topic: { kind: 'openclose', sign: 0, slots: {}, rumor: false }, tag: '잡담', talk: 4 };
    }
    const t = COMPANIES[pickStock()].ticker;
    const slots = companySlots(t);
    const line = choose(KINDS.company.posts, slots, 0.35);
    return line ? { line, topic: { kind: 'company', sign: 0, ticker: t, slots, rumor: false }, ticker: t, tag: line.q ? '질문' : '토론', talk: 6 } : null;
  };

  const posts: Post[] = [];
  const publish = (d: Draft) => {
    const { line } = d;
    const text = voiceLine(fillLine(line.text, d.topic.slots, rng)!, line.s, rng);
    postUsed.add(line.key);
    seenPosts.push(line.key);
    if (d.news) addTally(d.news.id);
    const w = writerFor(text, d.ticker, rng);
    const time = t0 + rng.int(0, 299) * 1000;
    const total = Math.max(2, Math.min(18, rng.poisson(d.talk * (0.8 + 0.2 * heat))));
    const thread = buildThread({ rng, topic: d.topic, post: line, also: d.also, mood, count: total, used: (k) => commentUsed.has(k) || postUsed.has(k), quiet: !!rest && !d.topic.kind.startsWith('rest') });
    const comments: Comment[] = [];
    // 댓글은 글이 올라온 뒤 시간을 두고 달린다. 장중에는 빨리, 밤에는 천천히
    const gap = (session === 'regular' ? 5 : session === 'pre' ? 8 : 14) * MIN;
    let at = time + rng.int(40, 300) * 1000;
    for (const b of thread) {
      const parent = comments.length;
      const talkers: string[] = [];
      const add = (r: { key: number; text: string; op?: boolean }, when: number, replyTo?: number) => {
        // 원 댓글을 쓴 사람이나 글쓴이가 아닌 새 사람이 답글을 단다
        let author = r.op ? w.author : writerFor(r.text, undefined, rng).author;
        if (!r.op && (author === w.author || talkers.includes(author))) author = writerFor(r.text, undefined, rng).author;
        talkers.push(author);
        commentUsed.add(r.key);
        seenComments.push(r.key);
        comments.push({ author, text: r.text, time: when, replyTo, op: r.op || undefined, likes: rng.poisson(replyTo === undefined ? 2.2 : 1) });
      };
      add(b, at);
      let rt = at;
      for (const r of b.replies) {
        rt += Math.round(30_000 - Math.log(rng.open()) * gap * 0.7);
        add(r, rt, parent);
      }
      at += Math.round(15_000 - Math.log(rng.open()) * gap * (1 + 0.12 * comments.length));
    }
    const ti = d.ticker !== undefined ? TICKER_INDEX[d.ticker] : undefined;
    posts.push({
      id: `p${state.postSeq++}`,
      time,
      tag: d.tag,
      author: w.author,
      fixed: w.fixed,
      text,
      ticker: ti === undefined ? undefined : d.ticker,
      up: rng.poisson(3 + 1.6 * comments.length * (0.6 + 0.8 * rng.next()) + (d.news ? d.news.importance * 2 : 0)),
      down: rng.poisson(1.2),
      comments,
      truth: d.truth,
      badge: w.voice === 'gall' && !w.fixed ? undefined : badgeOf(rng),
      // 종목 글 일부에는 보유 수익률이 붙는다 (오늘 등락 쪽으로 치우친다). 거래 인증은 인증 내역을 따른다
      hold: d.proof
        ? d.proof.kind === 'buy'
          ? undefined
          : Math.round((d.proof.price / d.proof.avg - 1) * 1000) / 10
        : ti !== undefined && !line.q && w.voice === 'toss' && rng.chance(0.4) && !(d.topic.kind.startsWith('rec') && NOT_HOLDING.test(text))
          ? Math.round(possible(state, d.ticker!, ((rng.normal() * 22 + 400 * changes[ti]) * seasoning(d.ticker!, t0)) / 100) * 1000) / 10
          : undefined,
      proof: d.proof,
      voice: w.voice,
      stance: line.s,
      news: d.news ? { id: d.news.id, headline: d.news.headline } : undefined,
    });
  };

  // 글감 비율: 실시간 이슈 > 장 분위기 > 움직인 종목 > 인증·회사 이야기. 장이 한쪽으로 기울수록 장 얘기가 는다
  const wMarket = 0.16 + 0.07 * Math.min(1.5, Math.abs(mood));
  // 쉬는 날에는 쉬는 이야기와 이슈가 반반이고, 회사를 차분히 뜯어보는 글이 는다
  const hot: [number, () => Draft | null][] = recordTalk(state, t0).length ? [[rest ? 0.09 : 0.07, recordDraft]] : [];
  if (filings) hot.push([rest ? 0.09 : 0.07, filingDraft]);
  if (etf) hot.push([rest ? 0.12 : etf.n > 1 ? 0.09 : 0.04, etfDraft]);
  const makers: [number, () => Draft | null][] = rest ? [
    [0.52, issueDraft],
    [0.36, restDraft],
    [0.12, companyDraft],
    ...hot,
  ] : [
    [0.62, issueDraft],
    [wMarket, marketDraft],
    [0.1, moverDraft],
    [0.05, proofDraft],
    [0.05, companyDraft],
    ...hot,
  ];
  for (let k = 0; k < count; k++) {
    const left = [...makers];
    while (left.length) {
      const m = weightedPick(left, (x) => x[0], rng)!;
      const d = m[1]();
      if (d) {
        publish(d);
        break;
      }
      left.splice(left.indexOf(m), 1);
    }
  }

  // 판도라 소문. 단계가 바뀌기 10일 전부터는 진짜 소문이 섞인다.
  const rumorRate = open ? 1 : 0.3;
  const soon = pandoraTransitionSoon(state.pandora, t0, 10);
  const pandoraRumor = (truth: boolean) => {
    const slots = companySlots('RDA');
    const line = choose(KINDS.pandorarumor.posts, slots, 0);
    if (line) publish({ line, topic: { kind: 'pandorarumor', sign: 0, ticker: 'RDA', slots, rumor: false }, ticker: 'RDA', tag: '뇌피셜', truth, talk: 5 });
  };
  if (soon && rng.chance((0.8 / BARS_PER_DAY) * rumorRate)) pandoraRumor(true);
  if (state.pandora.stage !== '휴면' && rng.chance((0.15 / BARS_PER_DAY) * rumorRate)) pandoraRumor(false);

  if (seenPosts.length > POST_MEMORY) seenPosts.splice(0, seenPosts.length - POST_MEMORY);
  if (seenComments.length > COMMENT_MEMORY) seenComments.splice(0, seenComments.length - COMMENT_MEMORY);
  posts.sort((a, b) => a.time - b.time);
  if (posts.length) state.lastPostAt = posts[posts.length - 1].time;
  else state.lastPostAt ??= t0;
  return posts;
}

/** 이 종목이 오늘 움직인 까닭으로 볼 만한 소식: 같은 방향이고 이 회사를 직접 다룬 최근 24시간 기사 */
export function causeOf(news: NewsItem[], ticker: string, dir: 1 | -1): NewsItem | undefined {
  let best: NewsItem | undefined;
  let top = 0.3;
  for (const n of news) {
    const v = (n.impact[ticker] ?? 0) * dir;
    if (v > top && n.tickers[0] === ticker && n.tickers.length <= 3 && n.category !== 'market' && newsSign(n) === dir) {
      top = v;
      best = n;
    }
  }
  return best;
}

/** 지금까지 달린 댓글만 (글은 올라온 뒤 시간이 지나며 댓글이 붙는다) */
export function commentsBy(p: Post, now: number): Comment[] {
  return p.comments.filter((c) => c.time === undefined || c.time <= now);
}

/** 지금까지 받은 좋아요. 두세 시간에 걸쳐 는다 */
export function likesBy(p: Post, now: number): number {
  return Math.round(p.up * Math.min(1, Math.sqrt(Math.max(0, now - p.time) / (150 * MIN))));
}
