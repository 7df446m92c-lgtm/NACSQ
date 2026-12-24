import { describe, expect, it } from 'vitest';
import { allArticleComments, articleComments } from '../src/engine/articleComments';
import { Rng, strKey } from '../src/engine/rng';
import type { Line } from '../src/engine/talk/dsl';
import { KINDS } from '../src/engine/talk/index';
import { topicOf } from '../src/engine/talk/kinds';
import { LORE } from '../src/engine/talk/lore';
import { buildThread } from '../src/engine/talk/thread';
import type { NewsItem } from '../src/engine/types';

const n: NewsItem = {
  id: 'n123',
  time: Date.parse('2026-12-14T15:00:00Z'),
  category: 'company',
  source: 'NACSQ 공시',
  headline: '스타크, 연합 우주청과 40억 NUD 규모 장기 계약 체결',
  body: '',
  tickers: ['STRK'],
  impact: { STRK: 4.2 },
  certainty: '공식',
  importance: 3,
};

describe('기사 댓글', () => {
  it('같은 시드·기사면 늘 같은 댓글 (다시 접속해도 그대로)', () => {
    expect(allArticleComments(7, n)).toEqual(allArticleComments(7, n));
  });
  it('시간이 지나면서 하나씩 붙는다', () => {
    const all = allArticleComments(7, n);
    expect(all.length).toBeGreaterThan(3);
    expect(articleComments(7, n, n.time).length).toBe(0);
    expect(articleComments(7, n, n.time + 86400_000).length).toBe(all.length);
    for (let i = 1; i < all.length; i++) expect(all[i].time).toBeGreaterThanOrEqual(all[i - 1].time);
  });
  it('티커 자리표시가 남지 않는다', () => {
    for (let s = 0; s < 50; s++) for (const c of allArticleComments(s, n)) expect(c.text).not.toMatch(/\{/);
  });
});

describe('기사 댓글 내용', () => {
  const war: NewsItem = { ...n, id: 'n77', headline: '분리주의 세력, 쿠앗 조선구 인근 항로 위협', body: '', tickers: ['KUAT'], impact: { KUAT: -5 } };
  it('속보는 댓글이 많이 달린다', () => {
    const avg = (x: NewsItem) => [...Array(20)].reduce((a, _, s) => a + allArticleComments(s, x).length, 0) / 20;
    expect(avg(war)).toBeGreaterThan(14);
    expect(avg({ ...war, importance: 1 })).toBeLessThan(9);
  });
  it('한 기사에 같은 말이 두 번 달리지 않는다 (말끝만 다른 것 포함)', () => {
    const baseText = (x: string) => x.replace(/[\s.…!?~ㅋㅎㅠ]/g, '');
    for (let s = 0; s < 30; s++) {
      const texts = allArticleComments(s, war).map((c) => baseText(c.text));
      expect(new Set(texts).size).toBe(texts.length);
    }
  });
  it('답글은 이미 달린 원 댓글에 붙는다', async () => {
    const { threadComments, commentNo } = await import('../src/engine/articleComments');
    const all = allArticleComments(3, war);
    const nos = new Set(all.filter((c) => c.replyTo === undefined).map(commentNo));
    for (const c of all) if (c.replyTo !== undefined) {
      expect(nos.has(c.replyTo)).toBe(true);
      expect(c.time).toBeGreaterThan(all.find((p) => commentNo(p) === c.replyTo)!.time);
    }
    const grouped = threadComments(all).reduce((a, g) => a + 1 + g.replies.length, 0);
    expect(grouped).toBe(all.length);
  });
  it('그 기사 사안의 대본과 그 회사 이야기에서만 댓글이 나온다', () => {
    const { kind, ticker, slots } = topicOf(war)!;
    expect([kind, ticker]).toEqual(['attack', 'KUAT']);
    const lines = (l: Line): Line[] => [l, ...l.replies.flatMap(lines)];
    const pool = ['attack', 'cobad'].flatMap((k) => [...KINDS[k].posts, ...KINDS[k].says]).flatMap(lines);
    const allowed = new Set([...pool.map((l) => l.key), ...LORE.KUAT[1].map((x) => strKey(`lore|${x}`))]);
    for (let s = 0; s < 40; s++) {
      const thread = buildThread({ rng: new Rng(s), topic: { kind, ticker, slots, sign: -1, rumor: false }, count: 14, used: () => false });
      expect(thread.length).toBeGreaterThan(3);
      for (const b of thread) for (const r of [b, ...b.replies]) expect(allowed.has(r.key), r.text).toBe(true);
    }
  });
  it('사안을 모르는 기사에는 엉뚱한 댓글 대신 댓글을 달지 않는다', () => {
    expect(allArticleComments(1, { ...n, category: 'market', headline: '정규장 개장 · NACSQ Composite 5,000 (+0.1%)', tickers: [], impact: {} })).toEqual([]);
  });
});
