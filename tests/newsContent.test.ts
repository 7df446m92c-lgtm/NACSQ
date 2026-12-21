import { describe, expect, it } from 'vitest';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { barOf, DAY } from '../src/engine/calendar';
import { newsArticle } from '../src/engine/newsArticle';
import { bumpCmStress, cmMarketVolMul, cmStressLevel, decayCmStress, processOilShocks } from '../src/engine/commodityShock';
import { generatePosts, marketMood } from '../src/engine/community';
import type { NewsItem } from '../src/engine/types';

const kst = (s: string) => Date.parse(s + '+09:00');
/** 기사에 쓰면 안 되는 증시·종목 방향 표현 */
const MARKET_TALK = /(?<![발수])주가|증시|수혜|강세|약세|호재|악재|매수세|매도세|투자 심리|투자자들|목표가|반등|급등세|급락세|주식이|업종이 (동반|강세)/;

describe('기사에는 사안만 쓴다', () => {
  it('기사 원문·한눈에 보기에 주가·증시 방향 문장이 없다', () => {
    const ctx = buildCtx();
    const start = kst('2026-12-15T06:00:00');
    const state = createInitialState(20261215, start, ctx);
    const end = barOf(start + 12 * DAY);
    const news: NewsItem[] = [];
    for (let b = state.bar; b < end; b++) news.push(...simulateBar(state, ctx, b, { light: false, community: false, recentNews: [], tenYearReturn: () => null }).news);
    const checked = news.filter((n) => n.category !== 'market' && n.category !== 'system');
    expect(checked.length).toBeGreaterThan(100);
    const bad: string[] = [];
    for (const n of checked) {
      const a = newsArticle(20261215, n);
      for (const p of [n.body, ...a.paragraphs, ...a.points, a.quote?.text ?? '']) if (MARKET_TALK.test(p)) bad.push(`${n.headline} → ${p}`);
    }
    expect(bad).toEqual([]);
  }, 120_000);
});

describe('원자재 충격과 증시 변동성', () => {
  const ctx = buildCtx();
  it('큰 원자재 충격은 스트레스를 쌓아 시장 변동성을 키우고, 며칠 뒤 가라앉는다', () => {
    const state = createInitialState(7, kst('2026-12-15T06:00:00'), ctx);
    decayCmStress(state, state.bar);
    bumpCmStress(state, { CL: 0.02 });
    expect(cmStressLevel(state)).toBeLessThan(0.1);
    bumpCmStress(state, { CL: 0.12 });
    const s = cmStressLevel(state);
    expect(s).toBeGreaterThan(1.5);
    expect(cmMarketVolMul(s)).toBeGreaterThan(1.3);
    decayCmStress(state, state.bar + (6 * DAY) / (5 * 60_000));
    expect(cmStressLevel(state)).toBeLessThan(s / 4);
  });
  it('큰 원유 사건이 나오면 며칠 안에 후속 기사가 따라온다', () => {
    const state = createInitialState(11, kst('2026-12-15T06:00:00'), ctx);
    const items: NewsItem[] = [];
    // 사건이 나올 때까지 바를 돌린다 (뉴스 생성만)
    let bar = barOf(kst('2026-12-16T00:00:00'));
    for (let k = 0; k < 300_000 && !items.length; k++, bar++) processOilShocks({ state, bar, t0: bar * 5 * 60_000, session: 'regular', items }, bar * 5 * 60_000);
    expect(items.length).toBe(1);
    expect(items[0].importance).toBe(3);
    expect(items[0].impact.CL).toBeDefined();
    const first = items[0].time;
    for (let k = 0; k < (5 * DAY) / (5 * 60_000) && items.length < 2; k++, bar++) processOilShocks({ state, bar, t0: bar * 5 * 60_000, session: 'regular', items }, bar * 5 * 60_000);
    expect(items.length).toBe(2);
    expect(items[1].time - first).toBeLessThan(4.5 * DAY);
  });
});

describe('NUX Space 장 분위기', () => {
  const ctx = buildCtx();
  it('지수가 크게 빠지면 하락장 글, 크게 오르면 불장 글이 쏟아진다', () => {
    const state = createInitialState(3, kst('2026-12-15T06:00:00'), ctx);
    const t0 = kst('2026-12-16T01:00:00');
    const bar = barOf(t0);
    const run = (chg: number) => {
      state.index.level = state.index.prevClose * (1 + chg);
      state.stocks.forEach((s) => (s.display = s.prevClose * (1 + chg)));
      const posts = [];
      for (let k = 0; k < 40; k++) posts.push(...generatePosts({ state, bar: bar + k, t0: t0 + k * 300_000, session: 'regular', recentNews: [] }));
      return posts.map((p) => p.text).join('\n');
    };
    state.futures!.closes = [state.index.prevClose];
    expect(marketMood({ ...state, index: { ...state.index, level: state.index.prevClose * 0.97 } })).toBeLessThan(-1);
    const down = run(-0.03);
    expect(down).toMatch(/구조대|한강|지하|라면|물타기|파란불|계좌|NACD|장투 강제|손절/);
    const up = run(0.03);
    expect(up).toMatch(/대풀롱|간다|불장|NAC3|숏충|빨간불|가즈아/);
  });
});
