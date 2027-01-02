import { describe, expect, it } from 'vitest';
import { barOf, DAY, HOUR } from '../src/engine/calendar';
import { ALL_COMPANIES, COMPANIES } from '../src/engine/data/companies';
import { DARK_SCRIPTS } from '../src/engine/dark';
import { KIND_TOPIC } from '../src/engine/data/issueTalk';
import { COMPANY_SPECIFIC, GENERIC_COMPANY } from '../src/engine/data/newsTemplates';
import { shortName } from '../src/engine/data/nicknames';
import { Engine } from '../src/engine/engine';
import { buildCtx, createInitialState } from '../src/engine/model';
import { MemoryKV } from '../src/engine/persist';
import { ANY_DAY, COMPANY_OWN, OWN_FROM, OWN_SCRIPTS } from '../src/engine/own';
import { SHARED, sharedFor } from '../src/engine/own/situation';
import { simulateBar } from '../src/engine/sim';
import { scriptFor } from '../src/engine/stories';
import type { Beat } from '../src/engine/stories/dsl';
import { KINDS } from '../src/engine/talk';
import type { Issue, NewsItem } from '../src/engine/types';

const walk = (list: Beat[], f: (b: Beat) => void): void => list.forEach((b) => (f(b), walk(b.next, f)));
const MARKET_TALK = /(?<![발수])주가|증시|수혜|강세|약세|호재|악재|매수세|매도세|투자 심리|투자자들|목표가|반등|급등세|급락세/;

describe('회사별 고유 기사', () => {
  it('모든 상장사와 상장 예정사에 좋은 기사와 나쁜 기사가 둘 이상 있고, 쉬는 날 쓸 기사도 있다', () => {
    for (const c of ALL_COMPANIES) {
      const own = COMPANY_OWN[c.ticker] ?? [];
      for (const s of [1, -1]) expect(own.filter((t) => t.sign === s).length, `${c.ticker} ${s}`).toBeGreaterThanOrEqual(2);
      const rest = [...own.filter((t) => ANY_DAY.has(t.kind)), ...(COMPANY_SPECIFIC[c.ticker] ?? [])];
      for (const s of [1, -1]) expect(rest.some((t) => t.sign === s), `${c.ticker} 쉬는 날 ${s}`).toBe(true);
    }
    for (const t of Object.keys(COMPANY_OWN)) expect(ALL_COMPANIES.some((c) => c.ticker === t), t).toBe(true);
  });

  it('제목에 회사 이름이 있고, 사안·자리표·문구가 규칙에 맞고, 줄거리가 저마다 이어진다', () => {
    const heads = new Set<string>();
    for (const [t, list] of Object.entries(COMPANY_OWN)) {
      for (const x of list) {
        expect(x.h, t).toContain(shortName(t, ''));
        expect(heads.has(x.h), x.h).toBe(false);
        heads.add(x.h);
        const script = scriptFor('company', x.h)!;
        expect(OWN_SCRIPTS, x.h).toContain(script);
        expect(script.key).toBe(x.h);
        expect(script.next.length, x.h).toBeGreaterThan(0);
        const lines: [string, string, string | undefined][] = [[x.h, x.b, x.kind]];
        walk(script.next, (b) => lines.push([b.h, b.b, b.kind]));
        for (const [h, b, k] of lines) {
          expect(`${h} ${b}`, h).not.toMatch(MARKET_TALK);
          for (const [, v] of `${h} ${b}`.matchAll(/\{([^}]*)\}/g)) expect(['n', 'k', 'p', 'd', 'd0'], h).toContain(v);
          // 백분율은 {p}, {k}만 쓴다
          expect(`${h} ${b}`, h).not.toMatch(/\{n\}0*%/);
          if (k) expect(KINDS[k] && KIND_TOPIC[k], `${h}: ${k}`).toBeTruthy();
        }
      }
    }
  });
});

describe('공용 기사를 쓸 상황', () => {
  const ctx = buildCtx();
  const now = OWN_FROM + 3 * DAY;
  const pick = (issues: Partial<Issue>[], run = 0) => {
    const state = createInitialState(5, now, ctx);
    const i = COMPANIES.findIndex((c) => c.ticker === 'STRK');
    state.stocks[i].lnAvg = state.stocks[i].lnP - run;
    state.ledger = { by: { STRK: issues.map((x, k) => ({ id: `${k}`, nid: '', t0: now - DAY, last: now - DAY, h: '', k: 'bad', s0: -1, s: -1, A: -3, n: 1, ...x }) as Issue) }, cm0: [1, 1], cm: {} };
    return [1, -1].flatMap((s) => sharedFor(state, i, s as 1 | -1, now).map((t) => t.h)).join('\n');
  };
  it('아무 일도 없던 회사에는 사임·강등·청문회·조사·자사주 기사가 나오지 않는다', () => {
    expect(pick([])).not.toMatch(/사임|강등|청문회|NSEC|자사주|공매도|유상증자|고담/);
  });
  it('까닭이 생기면 그에 맞는 기사만 나온다', () => {
    expect(pick([{ k: 'scandal' }])).toMatch(/NSEC[\s\S]*청문회|청문회[\s\S]*NSEC/);
    expect(pick([{}, {}], -0.05)).toMatch(/자사주[\s\S]*사임/);
    expect(pick([], 0.08)).toMatch(/공매도 보고서/);
    expect(SHARED.length).toBe(9);
  });
});

describe('실제로 나오는 기사', () => {
  it('회사 기사 대부분이 고유 기사이고, 리콜 같은 공용 기사는 나오지 않는다', () => {
    const ctx = buildCtx();
    const start = OWN_FROM;
    const state = createInitialState(21, start, ctx);
    const keys = new Set(GENERIC_COMPANY.map((t) => scriptFor('company', t.h)!.key));
    const shared = new Set(SHARED.map((t) => scriptFor('company', t.h)!.key));
    const first: [NewsItem, string][] = [];
    for (let b = state.bar; b < barOf(start + 45 * DAY); b++) {
      const { news } = simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null });
      for (const n of news) {
        expect(`${n.headline} ${n.body}`).not.toMatch(/[{}]|undefined|null/);
        if (n.category === 'company' && n.story?.n === 0) {
          const s = state.stories?.find((x) => x.id === n.story!.id);
          if (s) first.push([n, s.key]);
        }
      }
    }
    const generic = first.filter(([, k]) => keys.has(k) && !k.includes('청문회'));
    const own = first.filter(([, k]) => [...OWN_SCRIPTS, ...DARK_SCRIPTS].some((s) => s.key === k));
    for (const [n, k] of generic) expect(shared.has(k), n.headline).toBe(true);
    expect(own.length).toBeGreaterThan(40);
    expect(generic.length / first.length).toBeLessThan(0.25);
  }, 120_000);
});

describe('앞으로 나올 기사부터 적용', () => {
  it('예전 규칙으로 받아 둔 기기는 적용 시각 뒤만 다시 계산하고, 그 전 기사와 시세는 그대로다', async () => {
    const now = OWN_FROM + 3 * DAY + 12 * HOUR;
    const kv = new MemoryKV();
    const a = await Engine.open(kv, { now });
    const before = (e: Engine) => JSON.stringify([e.bars5.index.filter((b) => b.t < OWN_FROM), e.bars5.stocks.map((x) => x.filter((b) => b.t < OWN_FROM)), e.news.filter((n) => n.time < OWN_FROM)]);
    const want = before(a);
    const after = JSON.stringify(a.news.filter((n) => n.time >= OWN_FROM));
    a.meta.own = undefined;
    for (const n of a.news) if (n.time >= OWN_FROM) n.body = '예전 기사';
    await a.save();
    await kv.set('meta', a.meta);
    const b = await Engine.open(kv, { now });
    expect(b.meta.own).toBe(true);
    expect(before(b)).toBe(want);
    expect(JSON.stringify(b.news.filter((n) => n.time >= OWN_FROM))).toBe(after);
  }, 120_000);
});
