// 옵션 시장 보정: npx vite-node scripts/optionStats.ts [거래일 수] [시드]
// 딜러 감마 크기, 하루 쏠림 수, 콜·풋 비율, 쏠림 뒤 주가, 시간대별 거래 비중을 잰다.
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';

import { N } from '../src/engine/data/companies';
import { G_SCALE, dailyContracts } from '../src/engine/options';

const DAYS = Number(process.argv[2] ?? 60);
const seed = Number(process.argv[3] ?? 20261215);
const ctx = buildCtx();
const start = Date.parse('2026-12-15T06:00:00+09:00');
const state = createInitialState(seed, start, ctx);
const gs: number[] = [];
const vols: number[] = [];
const pcr: number[] = [];
const oi: number[] = [];
let days = 0;
let news = 0;
let first30 = 0;
let last30 = 0;
let all = 0;
interface Ev { i: number; call: boolean; inf: boolean; from: number; until: number; p0: number; m: number }
const evs: Ev[] = [];
const path: Float64Array[] = [];
const bar0 = state.bar;
for (let b = state.bar; days < DAYS; b++) {
  const pre = state.stocks.map((s) => s.lnP);
  const r = simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null });
  path.push(Float64Array.from(state.stocks, (s) => s.lnP));
  news += r.news.filter((n) => n.source === 'NACSQ 파생 데스크' && n.tickers.length === 1).length;
  if (r.session === 'regular')
    for (let i = 0; i < N; i++) {
      const o = state.options!.s[i];
      if (b % 13 === 0) gs.push(o.g / G_SCALE);
      const x = o.burst;
      if (x && x.from === b) evs.push({ i, call: x.call, inf: x.inf, from: b, until: x.until, p0: pre[i], m: x.mult });
    }
  if (r.dailyClose) {
    days++;
    for (let i = 0; i < N; i++) {
      const t = state.options!.s[i].tape;
      const c = t.cv.reduce((a, v) => a + v, 0);
      const p = t.pv.reduce((a, v) => a + v, 0);
      vols.push((c + p) / dailyContracts(ctx, i));
      pcr.push(p / c);
      oi.push(state.options!.s[i].chains.reduce((a, h) => a + [...h.co, ...h.po].reduce((q, v) => q + v, 0), 0) / dailyContracts(ctx, i));
      const s = (k0: number, k1: number) => t.cv.slice(k0, k1).reduce((a, v) => a + v, 0) + t.pv.slice(k0, k1).reduce((a, v) => a + v, 0);
      first30 += s(0, 6);
      last30 += s(-6, 999);
      all += c + p;
    }
  }
}
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a: number[]) => Math.sqrt(mean(a.map((x) => (x - mean(a)) ** 2)));
const f = (x: number) => x.toFixed(2);
console.log(`딜러 감마 z: 평균 ${f(mean(gs))} 표준편차 ${f(sd(gs))} 10% ${f(q(gs, 0.1))} 90% ${f(q(gs, 0.9))}`);
console.log(`거래량/기준 중앙 ${f(q(vols, 0.5))} 95% ${f(q(vols, 0.95))} | 풋콜 중앙 ${f(q(pcr, 0.5))} | 미결제/하루 기준 거래 처음 ${f(mean(oi.slice(0, N)))} 끝 ${f(mean(oi.slice(-N)))}`);
console.log(`첫 30분 ${f((first30 / all) * 100)}% 마지막 30분 ${f((last30 / all) * 100)}% | 쏠림 하루 ${f(evs.length / days)}건, 기사 ${f(news / days)}건`);
for (const [name, sel] of [['콜', (e: Ev) => e.call], ['콜(큰 쏠림)', (e: Ev) => e.call && e.m >= 9], ['풋', (e: Ev) => !e.call], ['콜·정보', (e: Ev) => e.call && e.inf], ['콜·정보 없음', (e: Ev) => e.call && !e.inf]] as const) {
  const list = evs.filter(sel).filter((e) => e.until - bar0 + 288 * 5 < path.length);
  const at = (n: (e: Ev) => number) => mean(list.map((e) => (path[Math.min(path.length - 1, n(e) - bar0)][e.i] - e.p0) * 100));
  console.log(`${name} ${list.length}건: 쏠림 끝+30분 ${f(at((e) => e.until + 6))}% / 다음 날 ${f(at((e) => e.from + 288))}% / 5일 뒤 ${f(at((e) => e.from + 288 * 5))}%`);
}
