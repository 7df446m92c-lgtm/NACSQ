// 새로 상장하는 회사와 시세가 있는 원자재가 화면마다 빠지지 않는지 본다.
import { afterEach, describe, expect, it } from 'vitest';
import { CHAIN, MATERIALS, OUTSIDE, TIERS } from '../src/engine/data/chiral';
import { ALL_COMPANIES, BASE_N, setListedCount } from '../src/engine/data/companies';
import { LISTINGS, upcomingListings } from '../src/engine/listings';
import { ipoTimes } from '../src/engine/listings/schedule';
import { graphOnce } from '../src/ui/chiral/ChiralGraph';
import { relationsOf } from '../src/ui/chiral/relations';
import { COMMODITIES, findCommodities } from '../src/ui/commodity';
import { tickerFromQuery } from '../src/ui/hud/NewsPage';

afterEach(() => setListedCount(BASE_N));

describe('카이랄 네트워크', () => {
  it('시세가 있는 원자재가 모두 있고 쓰는 회사와 이어진다', () => {
    for (const c of COMMODITIES) {
      expect(MATERIALS.find((m) => m.id === c.key)?.quoted, c.key).toBe(c.key);
      expect(CHAIN.some((l) => l.from === c.key && l.to in TIERS), c.key).toBe(true);
    }
  });
  it('연결의 양 끝이 모두 있는 노드다', () => {
    const ids = new Set([...ALL_COMPANIES.map((c) => c.ticker), ...MATERIALS.map((m) => m.id), ...OUTSIDE.map((o) => o.id)]);
    for (const l of CHAIN) expect(ids.has(l.from) && ids.has(l.to), `${l.from}>${l.to}`).toBe(true);
  });
  it('한 회사 중심으로 볼 때 연결이 하나도 빠지지 않고 방향이 맞는다', () => {
    const g = graphOnce(ipoTimes(LISTINGS[0]).draft - 1);
    const seen = g.nodes.flatMap((n) => Object.values(relationsOf(g, n.id)).flat()).reduce((s, r) => s + r.labels.length, 0);
    expect(seen).toBe(g.edges.filter((e) => e.type !== 'sector').length * 2);
    const kuat = relationsOf(g, 'KUAT');
    expect(kuat.in.map((r) => r.node.id)).toContain('UNO');
    expect(kuat.out.map((r) => r.node.id)).toContain('X:NUCA');
    expect(relationsOf(g, 'ARSK').rival.map((r) => r.node.id)).toContain('MLTC');
    for (const l of [kuat.in, kuat.out]) expect(l.map((r) => r.w)).toEqual([...l.map((r) => r.w)].sort((a, b) => b - a));
  });
  it('상장 소식 전에는 없고, 알려지면 상장 예정, 첫 거래 뒤에는 상장 종목이다', () => {
    LISTINGS.forEach((l, k) => {
      const t = ipoTimes(l);
      const id = l.company.ticker;
      setListedCount(BASE_N + k);
      expect(graphOnce(t.draft - 1).idx.has(id)).toBe(false);
      const g = graphOnce(t.draft);
      expect(g.nodes[g.idx.get(id)!].soon).toBe(true);
      expect(g.edges.filter((e) => e.type !== 'sector' && (e.a === g.idx.get(id) || e.b === g.idx.get(id))).length).toBeGreaterThan(2);
      setListedCount(BASE_N + k + 1);
      const after = graphOnce(t.cross);
      expect(after.nodes[after.idx.get(id)!].soon).toBeUndefined();
      expect(upcomingListings(t.cross)).not.toContain(l);
    });
  });
});

describe('검색', () => {
  it('원자재를 이름·기호·별명으로 찾는다', () => {
    expect(findCommodities('유가').map((c) => c.key)).toEqual(['CL']);
    expect(findCommodities('비브').map((c) => c.key)).toEqual(['VIB']);
    expect(findCommodities('원자재')).toHaveLength(COMMODITIES.length);
    expect(findCommodities('')).toHaveLength(0);
  });
  it('뉴스 검색이 원자재와 상장 예정 회사를 알아본다', () => {
    const l = LISTINGS[0];
    const t = ipoTimes(l);
    expect(tickerFromQuery('원유', t.draft)).toBe('CL');
    expect(tickerFromQuery('uno', t.draft)).toBe('UNO');
    expect(tickerFromQuery(l.company.name, t.draft)).toBe(l.company.ticker);
    expect(tickerFromQuery(l.company.name, t.draft - 1)).toBeNull();
    expect(tickerFromQuery('웨인', t.draft)).toBe('WAYN');
  });
});
