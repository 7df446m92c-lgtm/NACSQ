import { describe, expect, it } from 'vitest';
import { barOf, DAY } from '../src/engine/calendar';
import { ALL_COMPANIES } from '../src/engine/data/companies';
import { namedRival, rivalsOf } from '../src/engine/data/rivals';
import { rankIssues } from '../src/engine/issues';
import { buildCtx, createInitialState } from '../src/engine/model';
import { readMacro, readNews } from '../src/engine/reading';
import { simulateBar } from '../src/engine/sim';
import { storyKey } from '../src/engine/stories/key';
import { KINDS } from '../src/engine/talk';
import { kindOf, newsSign, topicOf } from '../src/engine/talk/kinds';
import type { NewsItem, ReadKind } from '../src/engine/types';

const ctx = buildCtx();
const T0 = Date.parse('2026-12-15T06:00:00+09:00');
const fresh = () => createInitialState(77, T0, ctx);
const base = { time: T0, category: 'company' as const, certainty: '보도' as const, body: '' };

/** 같은 소식을 여러 번 읽혀 본다 */
function many(headline: string, ticker: string, A: number, extra: { body?: string } = {}, n = 4000) {
  const state = fresh();
  return Array.from({ length: n }, () => {
    state.newsSeq++;
    return readNews(state, { ...base, ...extra, headline, ticker, A })!;
  });
}

describe('뉴스 해석', () => {
  it('모든 회사에 상장된 경쟁사가 있다', () => {
    for (const c of ALL_COMPANIES) expect(rivalsOf(c.ticker).length, c.ticker).toBeGreaterThan(0);
  });

  it('같은 악재도 읽는 방식이 여러 가지이고, 주인공 충격의 기대값은 그대로다', () => {
    const rs = many('스타크, 아크 원자로 대규모 리콜 착수', 'STRK', -0.03);
    expect(new Set(rs.map((r) => r.read.k))).toEqual(new Set<ReadKind>(['shift', 'spread', 'stale', 'over', 'split', 'plain']));
    expect(rs.reduce((a, r) => a + r.own, 0) / rs.length).toBeCloseTo(1, 1);
  });

  it('고객이 옮겨 간다고 읽으면 경쟁사가 오르고, 업계 문제로 읽으면 같이 내린다. 호재는 반대다', () => {
    for (const [h, A] of [['스타크, 아크 원자로 대규모 리콜 착수', -0.03], ['스타크, 도시 12곳과 아크 원자로 구독 계약', 0.03]] as const)
      for (const r of many(h, 'STRK', A, {}, 600)) {
        const v = r.rivals.get('SHRA');
        if (r.read.k === 'shift') expect(Math.sign(v!)).toBe(-Math.sign(A));
        if (r.read.k === 'spread') expect(Math.sign(v!)).toBe(Math.sign(A));
      }
    // 큰 악재에 돈이 한쪽으로 몰리면 경쟁사가 폭등한다
    expect(Math.max(...many('스타크, 아크 원자로 대규모 리콜 착수', 'STRK', -0.06).map((r) => r.rivals.get('SHRA') ?? 0))).toBeGreaterThan(0.12);
  });

  it('기사에 이름이 나온 경쟁사가 가장 크게 움직인다', () => {
    const body = '밀리테크 일부 물량이 캉타오가 아닌 아라사카 쪽으로 옮겨 간다는 보도가 나왔다.';
    expect(namedRival('MLTC', body)?.ticker).toBe('ARSK');
    const rs = many('밀리테크 대형 고객 이탈설', 'MLTC', -0.03, { body }, 1500);
    expect(rs.filter((r) => r.read.k === 'shift').length / rs.length).toBeGreaterThan(0.45);
  });

  it('회사 안에서 끝나는 일은 경쟁사 해석으로 번지지 않는다', () => {
    for (const r of many('스타크, 자사주 20억 NUD 매입 검토 보도', 'STRK', 0.02, {}, 500)) expect(['shift', 'spread']).not.toContain(r.read.k);
  });

  it('나쁜 경기 지표를 금리 인하 기대로 읽기도 한다', () => {
    const state = fresh();
    const rs = Array.from({ length: 3000 }, (_, i) => readMacro(state, '비농업 고용', -0.01, true, i));
    const flips = rs.filter((r) => r.read.k === 'flip');
    expect(flips.length).toBeGreaterThan(200);
    expect(flips.every((r) => r.own < 0)).toBe(true);
  });
});

describe('해석이 시장에 드러나는 방식', () => {
  const state = fresh();
  const news: NewsItem[] = [];
  for (let b = state.bar; b < barOf(T0 + 45 * DAY); b++) news.push(...simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null }).news);
  const reads = news.filter((n) => n.category === 'market' && n.read);

  it('해석 시황이 하루 몇 건 나오고, 앞선 소식과 한 이야기로 묶인다', () => {
    expect(reads.length).toBeGreaterThan(40);
    expect(reads.length).toBeLessThan(220);
    expect(new Set(reads.map((n) => n.read!.k)).size).toBeGreaterThanOrEqual(5);
    for (const n of reads) {
      const src = news.find((x) => x.category !== 'market' && storyKey(x) === storyKey(n));
      expect(src, n.headline).toBeDefined();
      expect(src!.time).toBeLessThan(n.time);
    }
  });

  it('제목에 적힌 경쟁사 방향이 실제 숫자와 맞고 빈 자리표가 없다', () => {
    for (const n of reads) {
      const text = `${n.headline} ${n.body}`;
      expect(text).not.toMatch(/[{}]|undefined|NaN/);
      const kind = n.read!.kind!;
      expect(KINDS[kind], kind).toBeDefined();
      expect(kindOf(n)).toBe(kind);
      expect(topicOf(n)!.slots.subj, kind).toBeTruthy();
      const nums = n.body.slice(n.body.indexOf('뒤 ')).match(/[+-][\d.]+(?=%)/g)!.map(Number);
      if (kind === 'readwin' || kind === 'readtide') expect(nums[1], text).toBeGreaterThan(0);
      if (kind === 'readlose' || kind === 'readcontag') expect(nums[1], text).toBeLessThan(0);
      if (kind === 'readshrug') expect(nums[0], text).toBeGreaterThan(0);
      if (kind === 'readsold') expect(nums[0], text).toBeLessThan(0);
    }
  });

  it('소식의 방향은 주가가 거꾸로 가도 바뀌지 않는다', () => {
    const odd = news.filter((n) => n.category === 'company' && n.read?.k === 'stale');
    expect(odd.length).toBeGreaterThan(3);
    for (const n of odd) if (n.story?.s === undefined) expect(newsSign(n)).toBe(n.read!.s);
  });

  it('해석 시황도 실시간 이슈에 오른다', () => {
    expect(reads.some((n) => rankIssues(news.filter((x) => x.time <= n.time), n.time + 60_000, 10).includes(n))).toBe(true);
  });
});
