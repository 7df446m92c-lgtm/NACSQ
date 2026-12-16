// 일정 사건 처리: 실적 발표, 경제 지표, 금리 결정, 기업 행사, 업종 박람회.
// 발표 전에는 예고 기사(거래량이 미리 몰리기 시작), 발표 때는 결과 기사와 가격 충격.
// 충격 크기는 예상과의 차이(서프라이즈)에 비례하고, 꼬리가 두꺼워서 가끔 20~30% 급등락이 나온다.

import { shortName } from './data/nicknames';
import { COMPANIES, N, TICKER_INDEX } from './data/companies';
import { HOUR, DAY } from './calendar';
import { MACRO, PREVIEW_LEAD, epsConsensus, eventRng, eventsBetween, macroConsensus, revenueConsensus, type CalEvent } from './events';
import { addHeat, emit, type NewsContext } from './news';
import type { RegimeKind } from './types';

const MAX_LEAD = 21 * HOUR;

export function processScheduled(ctx: NewsContext, t0: number, t1: number): void {
  const evs = eventsBetween(t0, t1 + MAX_LEAD);
  for (const ev of evs) {
    const lead = ev.kind === 'earnings' ? PREVIEW_LEAD.earnings : ev.kind === 'rate' ? PREVIEW_LEAD.rate : ev.kind === 'macro' && ev.importance >= 2 ? PREVIEW_LEAD.macro : 0;
    const pt = ev.time - lead;
    if (lead && pt >= t0 && pt < t1) preview(ctx, ev, pt);
    if (ev.time >= t0 && ev.time < t1) result(ctx, ev);
  }
}

const fmtNum = (v: number, d = 2) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtMacro = (v: number, unit: string) => `${fmtNum(v, unit === '' ? 1 : 1)}${unit === '%' ? '%' : unit ? unit : ''}`;
const signed = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;

function preview(ctx: NewsContext, ev: CalEvent, time: number) {
  const { state } = ctx;
  if (ev.kind === 'earnings') {
    const t = ev.tickers[0];
    const i = TICKER_INDEX[t];
    const c = COMPANIES[i];
    const px = state.stocks[i].prevClose || state.stocks[i].display;
    const eps = epsConsensus(t, px);
    const rev = revenueConsensus(t, px);
    emit(ctx, {
      time,
      category: 'company',
      source: 'NACSQ 실적 캘린더',
      headline: `${shortName(t, c.name)}(${t}) ${ev.quarter} 실적 ${ev.timing === 'BMO' ? '내일 장 시작 전' : '오늘 장 마감 뒤'} 발표… 예상 EPS ${fmtNum(eps)} NUD`,
      body: `시장 예상 매출 ${rev.toLocaleString('en-US')}억 NUD, 주당순이익 ${fmtNum(eps)} NUD. 옵션 시장은 발표 뒤 큰 폭의 움직임을 반영하고 있다.`,
      certainty: '공식',
      importance: 1,
      heat: { [t]: 0.6 },
      eventId: ev.id,
      eventPhase: 'preview',
    });
    return;
  }
  if (ev.kind === 'macro') {
    const info = MACRO[ev.code!];
    const cons = macroConsensus(state.seed, ev);
    emit(ctx, {
      time,
      category: 'macro',
      source: '연합 경제 캘린더',
      headline: `내일 ${info.name} 발표… 예상 ${fmtMacro(cons, info.unit)}`,
      body: `${info.src} 발표 예정. 예상과 다르게 나오면 시장 전체가 흔들릴 수 있다.`,
      certainty: '공식',
      importance: 1,
      eventId: ev.id,
      eventPhase: 'preview',
    });
    return;
  }
  if (ev.kind === 'rate') {
    const P: Record<RegimeKind, number[]> = { crisis: [0.75, 0.25, 0], correction: [0.35, 0.6, 0.05], normal: [0.15, 0.72, 0.13], bull: [0.05, 0.7, 0.25] };
    const r = eventRng(state.seed, ev.id, 2);
    const rate = state.schedule.policyRate ?? 4.25;
    let move = r.weighted([-0.25, 0, 0.25], P[state.regime.kind]);
    if (state.regime.kind === 'crisis' && r.chance(0.3)) move = -0.5;
    if (rate + move < 0.25) move = 0;
    state.schedule.rateConsensus = { id: ev.id, move };
    const word = move < 0 ? `${Math.abs(move * 100)}bp 인하` : move > 0 ? `${move * 100}bp 인상` : '동결';
    emit(ctx, {
      time,
      category: 'macro',
      source: '연합 경제 캘린더',
      headline: `내일 연합준비은행 금리 결정… 시장은 ${word} 예상`,
      body: `현재 기준금리 ${rate.toFixed(2)}%. 금리 선물 시장은 ${word} 가능성을 가장 높게 본다.`,
      certainty: '공식',
      importance: 2,
      eventId: ev.id,
      eventPhase: 'preview',
    });
  }
}

/** 실적 반응 크기 (종목 변동성에 맞춰) */
function earnSigma(i: number): number {
  return 0.07 * Math.pow(COMPANIES[i].idio / 0.25, 0.7);
}

function earningsResult(ctx: NewsContext, ev: CalEvent) {
  const { state } = ctx;
  const t = ev.tickers[0];
  const i = TICKER_INDEX[t];
  const c = COMPANIES[i];
  const r = eventRng(state.seed, ev.id);
  let z = r.t4();
  // 가끔 시장이 전혀 예상 못한 수치 (어닝 서프라이즈·쇼크)
  if (r.chance(0.05)) z *= 1.8;
  // 로그 충격의 볼록성 보정 (충격이 커져도 장기 평균 수익률은 그대로)
  const sig = earnSigma(i);
  const A = Math.max(-0.42, Math.min(0.48, z * sig)) - 0.5 * sig * sig * 1.11;
  const px = state.stocks[i].prevClose || state.stocks[i].display;
  const eps = epsConsensus(t, px);
  const rev = revenueConsensus(t, px);
  // 현실처럼 EPS는 대개 예상을 넘는다. 주가는 '얼마나' 넘었는지와 가이던스에 반응한다
  const epsSurp = 3 + z * 9 + r.normal() * 2;
  const revSurp = 0.8 + z * 2.4 + r.normal() * 0.6;
  const epsAct = Math.round(eps * (1 + epsSurp / 100) * 100) / 100;
  const revAct = Math.round(rev * (1 + revSurp / 100));
  const label = z > 2.2 ? '어닝 서프라이즈' : z > 0.6 ? '예상 상회' : z > -0.6 ? '예상 부합' : z > -2.2 ? '예상 하회' : '어닝 쇼크';
  const guide = z > 1.3 ? '연간 가이던스 상향' : z < -1.3 ? '연간 가이던스 하향' : z > 0.3 ? '가이던스 유지, 수주 잔고 증가' : z < -0.3 ? '가이던스 유지, 마진 압박 언급' : '가이던스 유지';
  const move = ev.timing === 'AMC' ? '시간외' : '장 전';
  const direct: Record<string, number> = { [t]: A };
  // 같은 업종도 함께 움직인다 (현실의 '실적 동조화')
  for (let j = 0; j < N; j++) {
    if (j === i) continue;
    const o = COMPANIES[j];
    if (o.sector === c.sector || o.sector2 === c.sector) direct[o.ticker] = A * 0.16 * r.range(0.5, 1.4);
  }
  const heat: Record<string, number> = { [t]: Math.min(8, 2 + 30 * Math.abs(A)) };
  for (const k of Object.keys(direct)) if (k !== t) heat[k] = Math.min(1.5, 6 * Math.abs(direct[k]));
  emit(ctx, {
    time: ev.time,
    category: 'company',
    source: 'NACSQ 공시',
    headline: `${shortName(t, c.name)}(${t}) ${ev.quarter} ${label}… EPS ${fmtNum(epsAct)} NUD (예상 ${fmtNum(eps)})`,
    body: `매출 ${revAct.toLocaleString('en-US')}억 NUD (예상 ${rev.toLocaleString('en-US')}억, ${signed(revSurp)}%). EPS 예상 대비 ${signed(epsSurp)}%. ${guide}. 발표 직후 ${move} 거래에서 주가가 ${A >= 0 ? '뛰었다' : '밀렸다'}.`,
    certainty: '공식',
    importance: Math.abs(A) > 0.08 || c.capT >= 5 ? 3 : 2,
    direct,
    fundamental: { [t]: A * 0.85 },
    heat,
    kernel: { J: 0.75, tau: 4 * HOUR, R: 0, tauR: DAY },
    eventId: ev.id,
    eventPhase: 'result',
  });
}

function macroResult(ctx: NewsContext, ev: CalEvent) {
  const { state } = ctx;
  const info = MACRO[ev.code!];
  const r = eventRng(state.seed, ev.id);
  const cons = macroConsensus(state.seed, ev);
  const z = r.t4();
  const actual = Math.round((cons + info.sd * z) * 10) / 10;
  const diff = actual - cons;
  const good = info.good * z;
  const base = (good * info.sens) / 100;
  const direct: Record<string, number> = {};
  for (const c of COMPANIES) {
    // 물가 지표는 성장주가 더 민감하다
    const rateSens = ev.code === 'cpi' || ev.code === 'ppi' ? 1 + (c.growth - 0.06) * 8 : 1;
    direct[c.ticker] = base * c.beta * rateSens * r.range(0.8, 1.2);
  }
  const heat: Record<string, number> = {};
  const h = info.importance === 3 ? 0.5 + 0.35 * Math.min(3, Math.abs(z)) : info.importance === 2 ? 0.25 + 0.2 * Math.min(3, Math.abs(z)) : 0.05;
  for (const c of COMPANIES) heat[c.ticker] = h;
  const tone = Math.abs(z) < 0.5 ? '예상 수준' : good > 0 ? (Math.abs(z) > 1.8 ? '예상 크게 웃돌아' : '예상보다 양호') : Math.abs(z) > 1.8 ? '예상 크게 빗나가' : '예상보다 부진';
  emit(ctx, {
    time: ev.time,
    category: 'macro',
    source: info.src,
    headline: `${info.name} ${fmtMacro(actual, info.unit)}… ${tone} (예상 ${fmtMacro(cons, info.unit)})`,
    body: `예상과의 차이 ${signed(diff)}${info.unit === '%' ? '%p' : info.unit}. ${good > 0.5 ? '금리 부담이 줄고 위험자산 선호가 살아났다.' : good < -0.5 ? '금리 인하 기대가 줄며 주식이 흔들렸다.' : '시장 반응은 제한적이다.'}`,
    certainty: '공식',
    importance: Math.abs(z) > 1.5 && info.importance >= 2 ? 3 : info.importance >= 2 ? 2 : 1,
    direct: Math.abs(base) > 0.0003 ? direct : undefined,
    heat,
    kernel: { J: 0.7, tau: 2 * HOUR, R: 0.3, tauR: 3 * DAY },
    eventId: ev.id,
    eventPhase: 'result',
  });
}

function rateResult(ctx: NewsContext, ev: CalEvent) {
  const { state } = ctx;
  const sch = state.schedule;
  const r = eventRng(state.seed, ev.id);
  const rate = sch.policyRate ?? 4.25;
  const cons = sch.rateConsensus?.id === ev.id ? sch.rateConsensus.move : 0;
  let move = cons;
  if (r.chance(0.12)) move = cons + r.pick([-0.25, 0.25]);
  if (rate + move < 0.25) move = 0;
  const next = Math.round((rate + move) * 100) / 100;
  sch.policyRate = next;
  sch.rateConsensus = null;
  const surprise = move - cons;
  const tone = r.t4();
  // 예상 밖 결정은 크게, 예상대로면 성명 문구(매파·비둘기파)만큼만
  const mkt = (-surprise / 0.25) * 0.022 + -tone * 0.004;
  const direct: Record<string, number> = {};
  for (const c of COMPANIES) direct[c.ticker] = mkt * c.beta * (1 + (c.growth - 0.06) * 6) * r.range(0.85, 1.15);
  const heat: Record<string, number> = {};
  for (const c of COMPANIES) heat[c.ticker] = 0.6 + Math.min(2.5, Math.abs(surprise / 0.25) * 1.5);
  const word = move < 0 ? `${Math.abs(move * 100)}bp 인하` : move > 0 ? `${move * 100}bp 인상` : '동결';
  const consWord = cons < 0 ? `${Math.abs(cons * 100)}bp 인하` : cons > 0 ? `${cons * 100}bp 인상` : '동결';
  const hawk = tone > 0.8 ? '의장은 "물가가 아직 높다"며 매파적 태도를 보였다.' : tone < -0.8 ? '의장은 "추가 완화 여지가 있다"며 비둘기파적 신호를 줬다.' : '의장은 "지표를 보며 판단하겠다"고 말했다.';
  emit(ctx, {
    time: ev.time,
    category: 'macro',
    source: '연합준비은행',
    headline: `연합준비은행 기준금리 ${word}… ${next.toFixed(2)}%${surprise !== 0 ? ' (예상 밖)' : ''}`,
    body: `시장 예상은 ${consWord}였다. ${hawk}`,
    certainty: '공식',
    importance: 3,
    direct,
    heat,
    kernel: { J: 0.75, tau: 3 * HOUR, R: 0.2, tauR: 5 * DAY },
    eventId: ev.id,
    eventPhase: 'result',
  });
}

function minutesResult(ctx: NewsContext, ev: CalEvent) {
  const r = eventRng(ctx.state.seed, ev.id);
  const tone = r.t4();
  const direct: Record<string, number> = {};
  for (const c of COMPANIES) direct[c.ticker] = -tone * 0.003 * c.beta;
  emit(ctx, {
    time: ev.time,
    category: 'macro',
    source: '연합준비은행',
    headline: `연합준비은행 회의록 "${tone > 0.6 ? '다수 위원이 추가 긴축 가능성 언급' : tone < -0.6 ? '다수 위원이 완화 필요성에 공감' : '위원들 의견 엇갈려'}"`,
    body: '3주 전 회의의 논의 내용이 공개됐다.',
    certainty: '공식',
    importance: Math.abs(tone) > 0.6 ? 2 : 1,
    direct,
    eventId: ev.id,
    eventPhase: 'result',
  });
}

function companyEventResult(ctx: NewsContext, ev: CalEvent) {
  const t = ev.tickers[0];
  const i = TICKER_INDEX[t];
  const c = COMPANIES[i];
  const r = eventRng(ctx.state.seed, ev.id);
  const z = r.t4();
  const sig = 0.03 * Math.pow(c.idio / 0.25, 0.7);
  const A = Math.max(-0.2, Math.min(0.22, z * sig)) - 0.5 * sig * sig;
  const reaction = z > 1.5 ? '시장 기대 뛰어넘어… 호평 쏟아져' : z > 0.4 ? '무난한 호평' : z > -0.4 ? '새로운 내용 없어 반응 미지근' : z > -1.5 ? '기대에 못 미쳐 실망 매물' : '"알맹이 없다" 혹평';
  emit(ctx, {
    time: ev.time,
    category: 'company',
    source: 'NACSQ 공시',
    headline: `${ev.title} 개최… ${reaction}`,
    body: `${ev.detail}.`,
    certainty: '공식',
    importance: Math.abs(A) > 0.06 ? 3 : 2,
    direct: { [t]: A },
    fundamental: { [t]: A * 0.5 },
    heat: { [t]: 1.2 + 15 * Math.abs(A) },
    eventId: ev.id,
    eventPhase: 'result',
  });
}

function conferenceResult(ctx: NewsContext, ev: CalEvent) {
  const r = eventRng(ctx.state.seed, ev.id);
  const common = r.t4() * 0.015;
  const direct: Record<string, number> = {};
  for (const t of ev.tickers) direct[t] = common + r.normal() * 0.012;
  const best = Object.entries(direct).sort((a, b) => b[1] - a[1])[0];
  emit(ctx, {
    time: ev.time,
    category: 'sector',
    source: '브리지스 카이랄 속보',
    headline: `${ev.title} 개막… 업종 분위기 ${common > 0.008 ? '후끈' : common < -0.008 ? '싸늘' : '관망'}`,
    body: `${ev.detail}. 가장 주목받은 곳은 ${shortName(best[0], COMPANIES[TICKER_INDEX[best[0]]].name)}.`,
    certainty: '공식',
    importance: 2,
    direct,
    eventId: ev.id,
    eventPhase: 'result',
  });
}

function result(ctx: NewsContext, ev: CalEvent) {
  switch (ev.kind) {
    case 'earnings':
      return earningsResult(ctx, ev);
    case 'macro':
      return macroResult(ctx, ev);
    case 'rate':
      return rateResult(ctx, ev);
    case 'minutes':
      return minutesResult(ctx, ev);
    case 'company':
      return companyEventResult(ctx, ev);
    case 'conference':
      return conferenceResult(ctx, ev);
    default:
      // 원자재 일정은 news.ts가 처리한다
      return;
  }
}

export { addHeat };
