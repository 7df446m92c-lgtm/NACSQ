import { describe, expect, it } from 'vitest';
import { fits, traitsOf, TRAITS } from '../src/engine/data/companyTraits';
import { GENERIC_COMPANY } from '../src/engine/data/newsTemplates';
import { RECALL_BASE, RECALL_WORDS, wordFor } from '../src/engine/data/recallWords';
import { labelFor } from '../src/engine/news';
import { Rng } from '../src/engine/rng';
import { scriptFor } from '../src/engine/stories';
import type { Beat } from '../src/engine/stories/dsl';
import { KINDS } from '../src/engine/talk';
import { fillLine } from '../src/engine/talk/dsl';
import { companySlots, kindOf } from '../src/engine/talk/kinds';
import { Engine } from '../src/engine/engine';
import { MemoryKV } from '../src/engine/persist';
import type { NewsItem } from '../src/engine/types';

/** 아직 상장하지 않은 회사도 있어 성격표에서 바로 채운다 */
const vars = (t: string) => ({ name: companySlots(t).co!, item: traitsOf(t).item, unit: traitsOf(t).unit, n: '6', k: '3', d0: '28일' });
const first = GENERIC_COMPANY.find((t) => t.h.includes('리콜'))!;
const lines: string[] = [first.h, first.b];
const walk = (list: Beat[]): void => list.forEach((b) => (lines.push(b.h, b.b), walk(b.next)));
walk(scriptFor('company', first.h)!.next);

describe('리콜 기사의 회사별 낱말', () => {
  it('공용 틀의 문장과 어긋나지 않고, 실제로 리콜 기사가 나오는 회사만 있다', () => {
    for (const x of RECALL_BASE) expect(lines).toContain(x);
    for (const t of Object.keys(RECALL_WORDS)) {
      expect(TRAITS[t], t).toBeDefined();
      expect(fits(t, first.need, first.avoid), t).toBe(true);
    }
  });

  it('기계가 아닌 제품에는 부품 얘기가 없고, 자리표가 다 채워진다', () => {
    const rng = Rng.of(1, 2);
    for (const t of Object.keys(RECALL_WORDS)) {
      for (const x of lines) {
        const out = fillLine(wordFor(t, x), vars(t), rng);
        expect(out, `${t}: ${x}`).not.toBeNull();
        expect(out).not.toMatch(/부품|[{}]/);
      }
      for (const l of [...KINDS.recall.says, ...KINDS.recall.posts.flatMap((p) => [p, ...p.replies])]) expect(fillLine(l.text, companySlots(t), rng) ?? '').not.toContain('부품');
    }
    expect(wordFor('STRK', first.b)).toBe(first.b);
  });

  it('첫 기사는 바꿔 써도 결함·리콜 사안이고 소문·출처 판정이 그대로다', () => {
    for (const t of Object.keys(RECALL_WORDS)) {
      const fill = (x: string) => fillLine(x, vars(t), Rng.of(1, 2))!;
      const [h, b] = [fill(wordFor(t, first.h)), fill(wordFor(t, first.b))];
      expect(kindOf({ headline: h, body: b, category: 'company', tickers: [t], impact: { [t]: -3 } } as unknown as NewsItem), h).toBe('recall');
      for (const c of ['공식', '보도', '루머'] as const) expect(labelFor(h, '뉴욕', c, Rng.of(3, 4), b)).toEqual(labelFor(fill(first.h), '뉴욕', c, Rng.of(3, 4), fill(first.b)));
    }
  });

  it('예전 문장을 받아 둔 기기는 열 때 기사만 고쳐지고 시세는 그대로다', async () => {
    const now = Date.parse('2026-12-18T12:00:00Z');
    const kv = new MemoryKV();
    const a = await Engine.open(kv, { now });
    const bars = JSON.stringify(a.bars5);
    const old = a.news.find((n) => n.tickers[0] === 'CYDY' && n.headline.includes('리콜'))!;
    expect(old.body).toContain('칩');
    old.body = '결함 부품이 확인됐다.';
    a.meta.words = undefined;
    await a.save();
    await kv.set('meta', a.meta);
    const b = await Engine.open(kv, { now });
    expect(b.meta.words).toBe(true);
    expect(b.news.find((n) => n.id === old.id)!.body).toContain('회로가 불량인 칩');
    expect(JSON.stringify(b.bars5)).toBe(bars);
  }, 60_000);
});
