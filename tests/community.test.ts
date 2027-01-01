import { describe, expect, it } from 'vitest';
import { barOf, DAY } from '../src/engine/calendar';
import { commentsBy, likesBy } from '../src/engine/community';
import { rankIssues } from '../src/engine/issues';
import { buildCtx, createInitialState } from '../src/engine/model';
import { labelFor } from '../src/engine/news';
import { newsArticle } from '../src/engine/newsArticle';
import { Rng } from '../src/engine/rng';
import { simulateBar } from '../src/engine/sim';
import { fillLine, withJosa, type Line } from '../src/engine/talk/dsl';
import { KINDS } from '../src/engine/talk/index';
import { topicOf } from '../src/engine/talk/kinds';
import type { NewsItem, Post } from '../src/engine/types';

const kst = (s: string) => Date.parse(s + '+09:00');
const plain = (s: string) => s.replace(/[\s.…!?~ㅋㅎㅠ]/g, '');

/** 열흘치 뉴스와 글 */
const world = (() => {
  const ctx = buildCtx();
  const start = kst('2026-12-15T06:00:00');
  const state = createInitialState(20261215, start, ctx);
  const end = barOf(start + 10 * DAY);
  const news: NewsItem[] = [];
  const posts: Post[] = [];
  for (let b = state.bar; b < end; b++) {
    const t = b * 300_000;
    const r = simulateBar(state, ctx, b, { light: false, community: true, recentNews: news.filter((n) => n.time > t - DAY), tenYearReturn: () => null });
    news.push(...r.news);
    posts.push(...r.posts);
  }
  return { news, posts };
})();

describe('대본', () => {
  const lines = (l: Line): Line[] => [l, ...l.replies.flatMap(lines)];
  const all = Object.values(KINDS).flatMap((k) => [...k.posts, ...k.says].flatMap(lines));

  it('자리표는 정해진 것만 쓰고, 약속한 말만 쓴다', () => {
    const known = new Set(['co', 'role', 'ex', 'acting', 'new', 't', 'ceo', 'rival', 'item', 'site', 'client', 'city', 'part', 'won', 'subj', 'tpct', 'dpct', 'idx', 'top', 'bot', 'iss', 'good', 'up', 'dn', 'why', 'n', 'pnl', 'dayword', 'rv', 'field', 'what', 'again', 'opens', 'left', 'hol', 'ldn', 'lup', 'wk', 'hi', 'px', 'old', 'gap', 'cnt', 'gain', 'off', 'ath', 'inst', 'day', 'own', 'hot', 'hotn', 'cold', 'coldn']);
    for (const l of all) {
      for (const m of l.text.matchAll(/\{(\w+)\}/g)) expect(known.has(m[1]), l.text).toBe(true);
      expect(l.text).not.toMatch(/밀텍|한강|자살/);
    }
  });
  it('글마다 그 글에만 달리는 댓글이 두 개 이상 있다', () => {
    for (const k of Object.values(KINDS)) for (const p of k.posts) expect(p.replies.length, p.text).toBeGreaterThanOrEqual(2);
  });
  it('조사를 받침에 맞춘다', () => {
    expect(withJosa('신라', '이요.')).toBe('신라요.');
    expect(withJosa('발람', '를 사자')).toBe('발람을 사자');
    expect(withJosa('RDA', '은 좋다')).toBe('RDA는 좋다');
    expect(withJosa('애너하임', '로 간다')).toBe('애너하임으로 간다');
    expect(withJosa('오스코프', ' 이번 건')).toBe('오스코프 이번 건');
    expect(fillLine('{co} {rival}', { co: '스타크' }, new Rng(1))).toBeNull();
  });
});

describe('커뮤니티', () => {
  const { news, posts } = world;
  it('글의 절반 이상이 그때 실시간 이슈에 오른 기사를 얘기한다', () => {
    const about = posts.filter((p) => p.news);
    expect(about.length / posts.length).toBeGreaterThan(0.5);
    const byId = new Map(news.map((n) => [n.id, n]));
    let onList = 0;
    for (const p of about) {
      const n = byId.get(p.news!.id)!;
      expect(n.time).toBeLessThanOrEqual(p.time);
      const t0 = Math.floor(p.time / 300_000) * 300_000;
      if (rankIssues(news.filter((x) => x.time <= t0), t0, 10).some((x) => x.id === n.id)) onList++;
    }
    // 나머지는 오늘 크게 움직인 종목의 까닭으로 든 기사
    expect(onList / about.length).toBeGreaterThan(0.85);
  });
  it('하루 글 수는 줄이고 댓글이 이어진다', () => {
    const weekdays = 7;
    expect(posts.length / weekdays).toBeLessThan(140);
    expect(posts.length / weekdays).toBeGreaterThan(30);
    expect(posts.reduce((a, p) => a + p.comments.length, 0) / posts.length).toBeGreaterThan(3.5);
  });
  it('빈 자리표가 남지 않고, 한 글 안에서 같은 말이 없고, 답글은 앞선 댓글에 붙는다', () => {
    for (const p of posts) {
      expect(p.text).not.toMatch(/[{}[\]|]|undefined/);
      const texts = p.comments.map((c) => plain(c.text));
      expect(new Set(texts).size).toBe(texts.length);
      p.comments.forEach((c, k) => {
        expect(c.text).not.toMatch(/[{}|]|undefined/);
        expect(c.time!).toBeGreaterThan(p.time);
        if (c.op) expect(c.author).toBe(p.author);
        if (c.replyTo === undefined) return;
        expect(c.replyTo).toBeLessThan(k);
        expect(p.comments[c.replyTo].replyTo).toBeUndefined();
        expect(c.time!).toBeGreaterThan(p.comments[c.replyTo].time!);
      });
    }
  });
  it('가까운 글끼리 같은 글·댓글이 되풀이되지 않는다', () => {
    for (let i = 0; i + 60 <= posts.length; i += 30) {
      const near = posts.slice(i, i + 60);
      const ts = near.map((p) => plain(p.text));
      expect(new Set(ts).size).toBe(ts.length);
      const cs = near.flatMap((p) => p.comments.map((c) => plain(c.text)));
      expect(new Set(cs).size / cs.length).toBeGreaterThan(0.97);
    }
  });
  it('댓글과 좋아요는 시간이 지나며 붙는다', () => {
    const p = posts.find((x) => x.comments.length > 5)!;
    expect(commentsBy(p, p.time).length).toBe(0);
    expect(commentsBy(p, p.time + 3 * DAY).length).toBe(p.comments.length);
    expect(likesBy(p, p.time)).toBe(0);
    expect(likesBy(p, p.time + DAY)).toBe(p.up);
  });
});

describe('뉴스', () => {
  it('본문은 그 기사에 적힌 말뿐이고, 되풀이면 헤드라인만 남는다', () => {
    for (const n of world.news) {
      if (n.ipo) continue;
      const a = newsArticle(n);
      expect(a.quote).toBeUndefined();
      for (const p of a.paragraphs) expect(p).toBe(n.body.trim());
    }
    const n = world.news.find((x) => x.category === 'company')!;
    expect(newsArticle({ ...n, body: n.headline }).paragraphs).toEqual([]);
  });
  it('이슈가 될 기사는 어떤 사안인지 알 수 있다', () => {
    const issues = world.news.filter((n) => n.category !== 'system' && n.category !== 'market');
    const unknown = issues.filter((n) => !topicOf(n)).map((n) => n.headline);
    expect(unknown.length / issues.length, unknown.join('\n')).toBeLessThan(0.03);
  });
  it('당국 발표·사고는 소문으로 나오지 않고, 기관 소식은 그 기관이 출처다', () => {
    const rng = new Rng(1);
    expect(labelFor('NSEC, 스타크 회계 처리 조사 착수', '뉴욕', '루머', rng)).toEqual({ certainty: '공식', source: 'NSEC' });
    expect(labelFor('쿠앗 궤도 조선구 화재… 일부 시설 가동 중단', '쿠앗 궤도 조선구', '루머', rng).certainty).toBe('보도');
    expect(labelFor('탈론, 헬릭스 기자 시설 기습', '기자', '공식', rng).certainty).toBe('보도');
    expect(labelFor('스타크, 자사주 3억 NUD 매입 검토 보도', '뉴욕', '루머', rng).certainty).toBe('루머');
    // 회사 발언이 본문에 실렸으면 소문이 아니다
    expect(labelFor('발람, 레드건 부대와 9억 NUD 규모 장기 계약 체결', '루비콘 3', '루머', rng, '회사 대변인은 "실적 가시성이 높아졌다"고 밝혔다.').certainty).toBe('보도');
  });
});
