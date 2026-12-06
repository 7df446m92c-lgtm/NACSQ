// NUX Space 피드 생성 (엔진 12장). 가격·뉴스·아크에 반응해 글이 생긴다.
// 아크 전조 루머의 약 30%만 사실이다 [확정]. 플레이어는 어느 것이 진짜인지 모른다.

import { COMPANIES, N } from './data/companies';
import {
  CITY_CODES,
  COMMENTS,
  COMMODITY_TALK,
  DOWN_TEMPLATES,
  INDEX_DOWN,
  INDEX_UP,
  LOSS_TEMPLATES,
  NEWS_REACT,
  PERSONAS,
  PROFIT_TEMPLATES,
  RUMOR_GENERIC,
  RUMOR_PANDORA,
  SESSION_TALK,
  UP_TEMPLATES,
  type Persona,
} from './data/community';
import { BAR_MS, DAY, etWall, type Session } from './calendar';
import { pandoraTransitionSoon } from './arcs';
import { Rng, STREAM } from './rng';
import type { MarketState, NewsItem, Post } from './types';

const BARS_PER_DAY = DAY / BAR_MS;

function rateFor(session: Session, t: number): number {
  const d = etWall(t).dow;
  if (d === 0 || d === 6) return 0.25;
  // 나이트 세션은 한국 낮 시간이라 NUX Space가 꽤 붐빈다. 애프터마켓은 한국 새벽~아침.
  const rate: Record<Session, number> = { regular: 2.5, pre: 1.5, night: 1.2, post: 0.8, closed: 0.4 };
  return rate[session];
}

function anon(rng: Rng): string {
  return `ㅇㅇ(${rng.pick(CITY_CODES)}.${rng.int(10, 99)})`;
}

function personaFor(ticker: string | undefined, rng: Rng): Persona {
  if (ticker) {
    const fans = PERSONAS.filter((p) => p.tickers.includes(ticker));
    if (fans.length && rng.chance(0.6)) return rng.pick(fans);
  }
  return rng.pick(PERSONAS);
}

function pctStr(x: number): string {
  const v = Math.round(x * 1000) / 10;
  return `${v >= 0 ? '+' : ''}${v}%`;
}

function typo(text: string, rng: Rng): string {
  if (!rng.chance(0.05)) return text;
  const i = text.indexOf(' ', rng.int(0, Math.max(0, text.length - 1)));
  return i > 0 ? text.slice(0, i) + text.slice(i + 1) : text;
}

export interface CommunityInput {
  state: MarketState;
  bar: number;
  t0: number;
  session: Session;
  /** 최근 30분 뉴스 */
  recentNews: NewsItem[];
}

export function generatePosts(inp: CommunityInput): Post[] {
  const { state, bar, t0, session } = inp;
  const rng = Rng.of(state.seed, STREAM.community, bar);
  const changes = state.stocks.map((s) => (s.prevClose > 0 ? s.display / s.prevClose - 1 : 0));
  const idxChange = state.index.prevClose > 0 ? state.index.level / state.index.prevClose - 1 : 0;
  const maxMove = Math.max(...changes.map(Math.abs));
  const spike = Math.min(6, 1 + Math.max(0, maxMove - 0.05) * 40 + Math.max(0, Math.abs(idxChange) - 0.02) * 100);
  const open = session !== 'closed';
  const count = rng.poisson(rateFor(session, t0) * 5 * (open ? spike : 1));
  const movers = open ? changes.map((c, i) => [c, i] as [number, number]).filter(([c]) => Math.abs(c) >= 0.03) : [];
  const posts: Post[] = [];

  const make = (tag: Post['tag'], text: string, ticker?: string, persona?: Persona, truth?: boolean): void => {
    const fixed = persona !== undefined || rng.chance(0.3);
    const p = persona ?? personaFor(ticker, rng);
    const author = fixed ? rng.pick(p.nicks) : anon(rng);
    let body = text;
    if (fixed && rng.chance(0.5)) body += rng.pick(p.tails);
    body = typo(body, rng);
    const hot = Math.abs(maxMove) > 0.08 || tag === '뇌피셜' || tag === '인증';
    const nComments = rng.poisson(hot ? 1.8 : 0.6);
    const comments = Array.from({ length: Math.min(4, nComments) }, () => ({
      author: rng.chance(0.25) ? rng.pick(rng.pick(PERSONAS).nicks) : anon(rng),
      text: rng.pick(COMMENTS),
    }));
    posts.push({
      id: `p${state.postSeq++}`,
      time: t0 + rng.int(0, 299) * 1000,
      tag,
      author,
      fixed,
      text: body,
      ticker,
      up: rng.poisson(hot ? 12 : 3),
      down: rng.poisson(hot ? 4 : 1),
      comments,
      truth,
    });
  };

  for (let k = 0; k < count; k++) {
    const r = rng.next();
    if (movers.length && r < 0.38) {
      const [c, i] = rng.pick(movers);
      const co = COMPANIES[i];
      const fill = (s: string) => s.replaceAll('{t}', co.ticker).replaceAll('{name}', co.name).replaceAll('{pct}', pctStr(c)).replaceAll('{abs}', String(Math.abs(Math.round(c * 1000) / 10)));
      if (rng.chance(0.25)) make('인증', fill(rng.pick(c > 0 ? PROFIT_TEMPLATES : LOSS_TEMPLATES)), co.ticker);
      else if (rng.chance(0.25)) make('질문', fill(c > 0 ? '{t} 지금 들어가도 됨? 너무 오른 것 같은데' : '{t} 지금 사면 바닥임?'), co.ticker);
      else make('잡담', fill(rng.pick(c > 0 ? UP_TEMPLATES : DOWN_TEMPLATES)), co.ticker);
    } else if (inp.recentNews.length && r < 0.58) {
      const n = rng.pick(inp.recentNews);
      const t = n.tickers[0] ?? (n.impact.UNO ? 'RDA' : COMPANIES[rng.int(0, N - 1)].ticker);
      const headline = n.headline.replace('[루머] ', '').slice(0, 30);
      make(rng.chance(0.4) ? '정보' : '잡담', rng.pick(NEWS_REACT).replaceAll('{headline}', headline).replaceAll('{t}', t), n.tickers[0]);
    } else if (open && r < 0.68) {
      make('잡담', rng.pick(idxChange >= 0 ? INDEX_UP : INDEX_DOWN));
    } else if (r < 0.84) {
      const p = rng.pick(PERSONAS);
      make('잡담', rng.pick(p.chatter), p.tickers[0], p);
    } else if (r < 0.92) {
      const text = rng
        .pick(COMMODITY_TALK)
        .replace('{vib}', Math.round(state.vib.display).toLocaleString('en-US'))
        .replace('{uno}', Math.round(state.uno.display).toLocaleString('en-US'));
      make(rng.chance(0.5) ? '정보' : '잡담', text, 'RDA');
    } else {
      const talk = SESSION_TALK[session];
      make('잡담', rng.pick(talk).replace('{t}', COMPANIES[rng.int(0, N - 1)].ticker));
    }
  }

  // 판도라 루머 (뇌피셜). 단계 전이 10일 전부터는 진짜 루머가 섞인다.
  const w = rateFor(session, t0);
  const soon = pandoraTransitionSoon(state.pandora, t0, 10);
  if (soon && rng.chance((0.5 / BARS_PER_DAY) * w * 2)) {
    const insider = PERSONAS.find((p) => p.key === 'pandora')!;
    make('뇌피셜', rng.pick(RUMOR_PANDORA), 'RDA', rng.chance(0.5) ? insider : undefined, true);
  }
  if (state.pandora.stage !== '휴면' && rng.chance((0.06 / BARS_PER_DAY) * w * 2)) {
    make('뇌피셜', rng.pick(RUMOR_PANDORA), 'RDA', undefined, false);
  }
  if (rng.chance((0.5 / BARS_PER_DAY) * w)) {
    const c = COMPANIES[rng.int(0, N - 1)];
    make('뇌피셜', rng.pick(RUMOR_GENERIC).replaceAll('{name}', c.name).replaceAll('{t}', c.ticker), c.ticker);
  }

  posts.sort((a, b) => a.time - b.time);
  return posts;
}
