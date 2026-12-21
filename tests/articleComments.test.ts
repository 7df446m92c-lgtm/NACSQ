import { describe, expect, it } from 'vitest';
import { allArticleComments, articleComments } from '../src/engine/articleComments';
import type { NewsItem } from '../src/engine/types';

const n: NewsItem = {
  id: 'n123',
  time: Date.parse('2026-12-14T15:00:00Z'),
  category: 'company',
  source: 'NACSQ 공시',
  headline: '테스트 기사',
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
  const war: NewsItem = { ...n, id: 'n77', headline: '외곽 성계 무력 충돌… 행성간 공화국 국방예산 증액', body: '', tickers: ['KUAT'], impact: { KUAT: 5 } };
  it('속보는 댓글이 많이 달린다', () => {
    const avg = (x: NewsItem) => [...Array(20)].reduce((a, _, s) => a + allArticleComments(s, x).length, 0) / 20;
    expect(avg(war)).toBeGreaterThan(40);
    expect(avg({ ...war, importance: 1 })).toBeLessThan(15);
  });
  it('한 기사에 같은 말이 두 번 달리지 않는다 (말끝만 다른 것 포함)', async () => {
    const { baseText } = await import('../src/engine/data/reactions');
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
  it('기사 주제에 맞는 반응이 달린다', async () => {
    const { TOPICS } = await import('../src/engine/data/reactions');
    const { EVENT_TALK } = await import('../src/engine/articleHooks');
    const t = TOPICS.find((x) => x.key === 'war')!;
    // 주제 반응 + 기사에 나온 사건(국방예산·충돌)·장소를 직접 짚는 댓글
    const hooks = EVENT_TALK.filter(([re]) => re.test(war.headline)).flatMap(([, v]) => v);
    const pool = new Set([...t.up, ...t.down, ...t.any, ...hooks, '외곽 성계'].map((x) => x.replaceAll('{t}', 'KUAT').split('{')[0]).filter((x) => x.length > 1));
    const all = allArticleComments(5, { ...war, importance: 2 }).filter((c) => c.replyTo === undefined);
    const hit = all.filter((c) => [...pool].some((p) => c.text.startsWith(p))).length;
    expect(hit / all.length).toBeGreaterThan(0.4);
  });
});
