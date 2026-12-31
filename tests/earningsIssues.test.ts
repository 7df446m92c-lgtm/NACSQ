import { describe, expect, it } from 'vitest';
import { agmScript, agmVotes } from '../src/engine/agm';
import { barOf, DAY } from '../src/engine/calendar';
import { ISSUE_TALK, KIND_TOPIC } from '../src/engine/data/issueTalk';
import { earningsPlan } from '../src/engine/earningsCall';
import { buildReport } from '../src/engine/earningsReport';
import { earningsCallScript } from '../src/engine/earningsScript';
import { eventsBetween, type CalEvent } from '../src/engine/events';
import { issueQA } from '../src/engine/ledger';
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import type { Issue, NewsItem } from '../src/engine/types';

// 그동안 보도된 일이 실적 숫자·어닝콜·주주총회에 이어지는지 (공용 세계 첫 다섯 달)
const kst = (s: string) => Date.parse(s + '+09:00');
const ctx = buildCtx();
const SEED = 20261215;
const START = kst('2026-12-15T06:00:00');

const state = createInitialState(SEED, START, ctx);
const news: NewsItem[] = [];
for (let b = state.bar, end = barOf(kst('2027-05-20T12:00:00')); b < end; b++) news.push(...simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null }).news);
const events = new Map(eventsBetween(START, kst('2027-05-21T00:00:00')).map((e): [string, CalEvent] => [e.id, e]));
const reports = news.filter((n) => n.report && n.eventPhase === 'result');
const agms = news.filter((n) => n.agm);
const BAD = /undefined|NaN|null|\{|\}|""|··/;

describe('이슈와 실적', () => {
  it('첫 시즌 대부분의 회사가 실제로 보도된 이슈를 다룬다', () => {
    expect(reports.length).toBeGreaterThan(60);
    const ids = new Set(news.map((n) => n.id));
    const own = reports.flatMap((n) => n.report!.issues!).filter((x) => !x.cm);
    expect(reports.filter((n) => n.report!.issues!.length > 0).length / reports.length).toBeGreaterThan(0.9);
    for (const x of own) expect(ids.has(x.nid!), x.h).toBe(true);
    // 발표보다 나중 일은 다루지 않는다
    for (const n of reports) for (const x of n.report!.issues!) expect(x.last).toBeLessThanOrEqual(n.time);
  });

  it('좋은 일이 많았던 회사는 숫자가 더 좋고, 나쁜 일이 많았던 회사는 더 나쁘다', () => {
    const ev = [...events.values()].find((e) => e.kind === 'earnings' && e.tickers[0] === 'ARSK')!;
    const surprise = (A: number) => {
      const s = createInitialState(SEED, START, ctx);
      const one: Issue = { id: 'x', nid: 'x', t0: ev.time - 20 * DAY, last: ev.time - 20 * DAY, h: '아라사카, 시험 소식', k: A > 0 ? 'deal' : 'accident', s0: A > 0 ? 1 : -1, s: A > 0 ? 1 : -1, A, n: 1 };
      s.ledger = { by: { ARSK: [one] }, cm0: [s.vib.display, s.uno.display], cm: {} };
      const r = buildReport(s, ev);
      return { eps: r.cur.eps / r.cons.eps, A: earningsPlan(SEED, ev, r.tilt).zNum };
    };
    const [good, bad] = [surprise(10), surprise(-10)];
    expect(good.eps).toBeGreaterThan(bad.eps);
    expect(good.A).toBeGreaterThan(bad.A);
  });

  it('뉴스가 발표 시각과 콜 일정을 바꾸지 않는다', () => {
    const ev = [...events.values()].find((e) => e.kind === 'earnings')!;
    const [a, b] = [earningsPlan(SEED, ev), earningsPlan(SEED, ev, [0.5, -0.5])];
    expect([b.callStart, b.guideAt, b.qaAt, b.callEnd]).toEqual([a.callStart, a.guideAt, a.qaAt, a.callEnd]);
  });

  it('어닝콜에서 그 이슈를 묻고 답하며, 대본에 빈칸이 없고 질문과 답이 섞이지 않는다', () => {
    for (const n of reports) {
      const ev = events.get(n.eventId!)!;
      const lines = earningsCallScript(SEED, ev, n.report!);
      for (const l of lines) expect(`${l.who} ${l.role} ${l.text}`, n.headline).not.toMatch(BAD);
      if (n.report!.issues!.length >= 2) expect(lines.some((l) => l.kind === 'analyst' && /보도가 있었습니다|지난 발표 뒤/.test(l.text)), n.headline).toBe(true);
      const qa = lines.filter((l) => l.part === 'qa' && l.kind !== 'op');
      qa.slice(0, -1).forEach((l, k) => expect(l.kind === 'analyst', `${n.headline} ${k} ${l.text}`).toBe(k % 2 === 0));
    }
    for (const n of news) if (n.eventId?.startsWith('earn-') || n.agm) expect(`${n.headline} ${n.body}`).not.toMatch(BAD);
  });

  it('주주총회 표결은 기사 제목과 맞고, 보도된 일에 답한다', () => {
    expect(agms.length).toBeGreaterThan(20);
    for (const n of agms) {
      const ev = events.get(n.eventId!)!;
      const votes = agmVotes(SEED, ev, n.agm!);
      for (const v of votes) {
        expect(v.pass).toBe(v.yes > 50);
        expect(v.yes).toBeLessThan(100);
      }
      const no = votes.filter((v) => !v.pass).length;
      expect(no, n.headline).toBe(/부결|표 대결/.test(n.headline) ? 1 : 0);
      const lines = agmScript(SEED, ev, n.agm!, state.earnLast?.[n.agm!.t]);
      for (const l of lines) expect(`${l.who} ${l.text}`, n.headline).not.toMatch(BAD);
      for (const x of n.agm!.issues) {
        const { q, a } = issueQA(x, n.agm!.t, ev.id, ev.time, n.agm!.band === 'good' ? 0.6 : n.agm!.band === 'bad' ? -0.6 : 0);
        const k = lines.findIndex((l) => l.text === q);
        expect(lines[k + 1]?.text).toBe(a);
      }
    }
  });

  it('기사 사안마다 물을 주제가 있다', () => {
    for (const [k, topic] of Object.entries(KIND_TOPIC)) expect(ISSUE_TALK[topic as string], k).toBeTruthy();
    for (const [k, t] of Object.entries(ISSUE_TALK)) for (const list of [t.q, t.up, t.open, t.guarded, t.down]) expect(list.length, k).toBeGreaterThan(0);
  });
});
