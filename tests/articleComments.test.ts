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
