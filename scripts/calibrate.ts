// 장기 보정 스크립트: npm run calibrate -- [년수] [시드 수]
// 가벼운 모드(5분 바 종가만)로 여러 해를 돌려 지수 수익률·변동성·낙폭·레짐 비율을 본다.
import { buildCtx, createInitialState } from '../src/engine/model';
import { simulateBar } from '../src/engine/sim';
import { barOf, DAY } from '../src/engine/calendar';
import { ALL_COMPANIES, COMPANIES } from '../src/engine/data/companies';
import { generateHistory } from '../src/engine/history';
import { isRecordNews, joinCloses } from '../src/engine/records';
import type { DailyBar } from '../src/engine/types';

const YEARS = Number(process.argv[2] ?? 10);
const SEEDS = Number(process.argv[3] ?? 3);
/** 시작 시드 번호 (여러 프로세스로 나눠 돌릴 때) */
const FROM = Number(process.argv[4] ?? 0);
const kst = (s: string) => Date.parse(s + '+09:00');

function run(seed: number, years: number) {
  const ctx = buildCtx();
  const start = kst('2026-12-05T06:00:00');
  const state = createInitialState(seed, start, ctx);
  const end = barOf(start + years * 365.25 * DAY);
  const closes: number[] = [];
  const stockStart = COMPANIES.map((c) => c.price);
  const regimeBars: Record<string, number> = {};
  const history = generateHistory(seed, { y: 2026, m: 12, d: 4 });
  const live: DailyBar[][] = ALL_COMPANIES.map(() => []);
  const past = (i: number) => joinCloses(history.days, history.stocks[i], live[i]);
  const rec: Record<string, number> = {};
  const pres = { posts: 0, big: 0 };
  const totalBars = end - state.bar;
  const t = performance.now();
  for (let b = state.bar; b < end; b++) {
    const r = simulateBar(state, ctx, b, { light: true, community: false, recentNews: [], tenYearReturn: () => null, past: process.env.NO_RECORDS ? undefined : past });
    if (r.dailyClose) {
      closes.push(r.dailyClose.index.c);
      r.dailyClose.stocks.forEach((b, i) => live[i].push(b));
    }
    for (const n of r.news) if (isRecordNews(n)) rec[n.story!.kind!] = (rec[n.story!.kind!] ?? 0) + 1;
    for (const n of r.news) if (n.category === 'politics') {
      pres.posts++;
      if (n.importance >= 2) pres.big++;
    }
    regimeBars[state.regime.kind] = (regimeBars[state.regime.kind] ?? 0) + 1;
  }
  const ms = performance.now() - t;
  const rets = closes.slice(1).map((c, i) => Math.log(c / closes[i]));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length);
  let peak = closes[0];
  let mdd = 0;
  let corrections = 0;
  let bears = 0;
  let inCorr = false;
  let inBear = false;
  for (const c of closes) {
    if (c > peak) {
      peak = c;
      inCorr = false;
      inBear = false;
    }
    const dd = c / peak - 1;
    mdd = Math.min(mdd, dd);
    if (dd < -0.1 && !inCorr) {
      corrections++;
      inCorr = true;
    }
    if (dd < -0.3 && !inBear) {
      bears++;
      inBear = true;
    }
  }
  const yrs = closes.length / 252;
  const cagr = (closes[closes.length - 1] / closes[0]) ** (1 / yrs) - 1;
  const stockCagr = state.stocks.map((s, i) => (Math.exp(s.lnP) / stockStart[i]) ** (1 / yrs) - 1);
  const vib = state.vib.display;
  const uno = state.uno.display;
  const order = stockCagr.map((g, i) => [g, i] as const).sort((a, b) => a[0] - b[0]);
  const extremes = [...order.slice(0, 3), ...order.slice(-3)].map(([g, i]) => `${COMPANIES[i].ticker} ${(g * 100).toFixed(0)}% (gap ${(state.stocks[i].lnP - state.stocks[i].lnV).toFixed(2)})`).join(', ');
  const unoParts = `UNO ref ${Math.exp(state.uno.lnRef).toFixed(0)} D-S ${(state.uno.lnD - state.uno.lnS).toFixed(3)} x ${state.uno.x.toFixed(2)}`;
  const arc = `${state.pandora.stage}${state.pandora.branch ? ' ' + state.pandora.branch : ''}`;
  return { rec, pres, extremes, unoParts, arc, seed, ms, bars: totalBars, days: closes.length, cagr, vol: sd * Math.sqrt(252), mdd, corrections, bears, regimeBars, stockCagr, vib, uno, last: closes[closes.length - 1] };
}


const rows: { cagr: number; vol: number; mdd: number; corrections: number; bears: number }[] = [];
for (let s = FROM; s < FROM + SEEDS; s++) {
  const r = run(1000 + s * 17, YEARS);
  rows.push(r);
  const regs = Object.entries(r.regimeBars).map(([k, v]) => `${k} ${((v / r.bars) * 100).toFixed(0)}%`).join(' ');
  const sc = [...r.stockCagr].sort((a, b) => a - b);
  console.log(
    `  신고가 기사 ${Object.entries(r.rec).map(([k, v]) => `${k} ${(v / YEARS).toFixed(0)}`).join(' · ')} (건/년)\n  대통령 글 ${(r.pres.posts / YEARS).toFixed(0)}개/년 (시장 움직인 글 ${(r.pres.big / YEARS).toFixed(0)}개/년)\n  ${r.extremes}\n  ${r.unoParts} | 판도라 ${r.arc}\n` + `seed ${r.seed}: ${r.days}일 ${(r.ms / 1000).toFixed(1)}초 | 지수 ${r.last.toFixed(0)} 연 ${(r.cagr * 100).toFixed(1)}% 변동성 ${(r.vol * 100).toFixed(1)}% MDD ${(r.mdd * 100).toFixed(0)}% 조정 ${r.corrections}회 약세장 ${r.bears}회 | ${regs} | 종목 연수익 최저 ${(sc[0] * 100).toFixed(0)}% 중앙 ${(sc[15] * 100).toFixed(0)}% 최고 ${(sc[29] * 100).toFixed(0)}% | VIB ${r.vib.toFixed(0)} UNO ${r.uno.toFixed(0)}`,
  );
}
const avg = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0) / rows.length;
console.log(
  `평균: 연 ${(avg((r) => r.cagr) * 100).toFixed(1)}% 변동성 ${(avg((r) => r.vol) * 100).toFixed(1)}% MDD ${(avg((r) => r.mdd) * 100).toFixed(0)}% 조정 ${(avg((r) => r.corrections) / YEARS).toFixed(2)}회/년 약세장 ${((avg((r) => r.bears) / YEARS) * 10).toFixed(2)}회/10년`,
);
