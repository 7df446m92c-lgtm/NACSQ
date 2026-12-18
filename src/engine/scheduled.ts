// 일정 사건 처리: 실적 발표, 경제 지표, 금리 결정, 기업 행사, 업종 박람회.
// 발표 전에는 예고 기사(거래량이 미리 몰리기 시작), 발표 때는 결과 기사와 가격 충격.
// 충격 크기는 예상과의 차이(서프라이즈)에 비례하고, 꼬리가 두꺼워서 가끔 20~30% 급등락이 나온다.

import { shortName } from './data/nicknames';
import { COMPANIES, N, TICKER_INDEX } from './data/companies';
import { HOUR, DAY } from './calendar';
import { MACRO, PREVIEW_LEAD, epsConsensus, eventRng, eventsBetween, macroConsensus, revenueConsensus, type CalEvent } from './events';
import { addHeat, emit, type NewsContext } from './news';
import { SCENARIO_LABEL, earningsPlan, guideWord, headLabel, signedPct } from './earningsCall';
import type { RegimeKind } from './types';

const MAX_LEAD = 21 * HOUR;
/** 실적 발표 뒤 어닝콜이 끝날 때까지 걸리는 최대 시간 */
const MAX_TAIL = 3 * HOUR;

export function processScheduled(ctx: NewsContext, t0: number, t1: number): void {
  const evs = eventsBetween(t0 - MAX_TAIL, t1 + MAX_LEAD);
  for (const ev of evs) {
    if (ev.kind === 'earnings') {
      const p = earningsPlan(ctx.state.seed, ev);
      if (p.guideAt >= t0 && p.guideAt < t1) earningsCallPart(ctx, ev, 'guide');
      if (p.qaAt >= t0 && p.qaAt < t1) earningsCallPart(ctx, ev, 'qa');
    }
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

/** 같은 업종 동조 (현실의 '실적 동조화') */
function sympathy(r: { range(a: number, b: number): number }, i: number, A: number, k = 0.16): Record<string, number> {
  const c = COMPANIES[i];
  const out: Record<string, number> = {};
  for (let j = 0; j < N; j++) {
    if (j === i) continue;
    const o = COMPANIES[j];
    if (o.sector === c.sector || o.sector2 === c.sector) out[o.ticker] = A * k * r.range(0.5, 1.4);
  }
  return out;
}

const kstHm = (t: number) => {
  const d = new Date(t + 9 * HOUR);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

/** 1단계: 숫자 발표. 시간외·장전 거래는 헤드라인 숫자에만 먼저 반응한다. 가이던스는 콜에서 나온다 */
function earningsResult(ctx: NewsContext, ev: CalEvent) {
  const { state } = ctx;
  const t = ev.tickers[0];
  const i = TICKER_INDEX[t];
  const c = COMPANIES[i];
  const p = earningsPlan(state.seed, ev);
  const r = eventRng(state.seed, ev.id, 11);
  const A = p.A1;
  const px = state.stocks[i].prevClose || state.stocks[i].display;
  const eps = epsConsensus(t, px);
  const rev = revenueConsensus(t, px);
  // 현실처럼 EPS는 대개 예상을 넘는다. 주가는 '얼마나' 넘었는지에 먼저 반응한다
  const z = p.zHead;
  const epsSurp = 3 + z * 9 + r.normal() * 2;
  const revSurp = 0.8 + z * 2.4 + r.normal() * 0.6;
  const epsAct = Math.round(eps * (1 + epsSurp / 100) * 100) / 100;
  const revAct = Math.round(rev * (1 + revSurp / 100));
  const label = headLabel(z);
  const move = ev.timing === 'AMC' ? '시간외' : '장 전';
  const direct: Record<string, number> = { [t]: A, ...sympathy(r, i, A) };
  const heat: Record<string, number> = { [t]: Math.min(8, 2 + 30 * Math.abs(A)) };
  for (const k of Object.keys(direct)) if (k !== t) heat[k] = Math.min(1.5, 6 * Math.abs(direct[k]));
  emit(ctx, {
    time: ev.time,
    category: 'company',
    source: 'NACSQ 공시',
    headline: `${shortName(t, c.name)}(${t}) ${ev.quarter} ${label}… EPS ${fmtNum(epsAct)} NUD (예상 ${fmtNum(eps)})`,
    body: `매출 ${revAct.toLocaleString('en-US')}억 NUD (예상 ${rev.toLocaleString('en-US')}억, ${signed(revSurp)}%). EPS 예상 대비 ${signed(epsSurp)}%. 발표 직후 ${move} 거래에서 주가가 ${A >= 0 ? '뛰었다' : '밀렸다'}. 다음 분기 가이던스는 한국 시각 ${kstHm(p.callStart)} 어닝콜에서 나온다.`,
    certainty: '공식',
    importance: Math.abs(A) > 0.08 || c.capT >= 5 ? 3 : 2,
    direct,
    fundamental: { [t]: A * 0.85 },
    heat,
    kernel: { J: 0.8, tau: 25 * 60_000, R: 0, tauR: DAY },
    eventId: ev.id,
    eventPhase: 'result',
  });
}

/** 2·3단계: 어닝콜. CFO 가이던스 뒤 한 번, 질의응답 톤에 한 번 더 반응한다 */
function earningsCallPart(ctx: NewsContext, ev: CalEvent, part: 'guide' | 'qa') {
  const { state } = ctx;
  const t = ev.tickers[0];
  const i = TICKER_INDEX[t];
  const c = COMPANIES[i];
  const p = earningsPlan(state.seed, ev);
  const r = eventRng(state.seed, ev.id, part === 'guide' ? 12 : 13);
  const nm = shortName(t, c.name);
  const A = part === 'guide' ? p.A2g : p.A2q;
  const first = signedPct(p.A1);
  const sess = ev.timing === 'AMC' ? '시간외' : '장 전';
  const dirAfter = p.A1 + (part === 'guide' ? p.A2g : p.A2g + p.A2q);
  let headline: string;
  let body: string;
  if (part === 'guide') {
    const annual = p.annual > 0 ? '연간 전망 상향' : p.annual < 0 ? '연간 전망 하향' : '연간 전망 유지';
    const turn = Math.sign(dirAfter) !== Math.sign(p.A1) && Math.abs(dirAfter) > 0.005;
    const tail = turn ? (p.A1 >= 0 ? '상승분 반납하고 하락 전환' : '낙폭 만회하고 상승 전환') : Math.abs(dirAfter) > Math.abs(p.A1) * 1.08 ? (p.A1 >= 0 ? '오름폭 확대' : '낙폭 확대') : Math.abs(dirAfter) < Math.abs(p.A1) * 0.85 ? (p.A1 >= 0 ? '오름폭 일부 반납' : '낙폭 일부 만회') : '첫 반응 유지';
    headline = `[어닝콜] ${nm}(${t}) ${guideWord(p)}·${annual}… ${sess} ${tail}`;
    body = `${ev.quarter} 어닝콜에서 CFO가 다음 분기 매출 가이던스 중간값을 시장 예상 대비 ${p.guidePct >= 0 ? '+' : ''}${p.guidePct.toFixed(1)}% 수준으로 제시했다. 숫자 발표 직후 ${first} 움직였던 주가는 가이던스가 나오자 다시 ${A >= 0 ? '매수세가 붙었다' : '매도세가 나왔다'}. 콜은 질의응답으로 이어지고 있다.`;
  } else {
    const tone = p.tone > 0.35 ? '자신감' : p.tone < -0.35 ? '말 아껴' : '무난';
    headline = `[어닝콜] ${nm}(${t}) 질의응답 ${tone}… ${SCENARIO_LABEL[p.scenario]}`;
    body =
      p.tone > 0.35
        ? `애널리스트 질문에 경영진이 확정 계약과 수주 잔고를 들며 구체적으로 답했다. 발표 직후 ${first}였던 첫 반응이 콜을 거치며 ${signedPct(p.A)} 안팎으로 정리되는 분위기다.`
        : p.tone < -0.35
          ? `경영진이 마진과 수요 질문에 "지금은 구체적으로 말하기 어렵다"며 답을 피했다. 발표 직후 ${first}였던 첫 반응이 콜을 거치며 ${signedPct(p.A)} 안팎으로 정리되는 분위기다.`
          : `질의응답은 큰 이변 없이 끝났다. 발표 직후 ${first}였던 첫 반응이 콜을 거치며 ${signedPct(p.A)} 안팎으로 정리되는 분위기다.`;
  }
  const direct: Record<string, number> = { [t]: A, ...sympathy(r, i, A) };
  const heat: Record<string, number> = { [t]: Math.min(6, 1 + 25 * Math.abs(A)) };
  emit(ctx, {
    time: part === 'guide' ? p.guideAt : p.qaAt,
    category: 'company',
    source: 'NACSQ 어닝콜 속보',
    headline,
    body,
    certainty: '공식',
    importance: Math.abs(A) > 0.05 || (part === 'guide' && c.capT >= 5) ? 3 : 2,
    direct,
    fundamental: { [t]: A * 0.85 },
    heat,
    kernel: { J: 0.75, tau: 30 * 60_000, R: 0, tauR: DAY },
    eventId: ev.id,
    eventPhase: 'call',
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
  // 주식 직접 충격은 조금 줄이고, 나머지는 국채 금리를 거쳐 들어간다
  const base = (0.8 * good * info.sens) / 100;
  // 국채: 지표가 뜨거우면(물가·고용·소비가 예상보다 강하면) 금리가 오른다. 물가는 2년물, 성장은 10년물에 더 크게
  const hotSign = ev.code === 'claims' ? -1 : 1;
  const Y: Record<string, [number, number]> = { cpi: [0.11, 0.07], ppi: [0.04, 0.03], jobs: [0.08, 0.07], retail: [0.04, 0.035], gdp: [0.04, 0.045], claims: [0.025, 0.02], sentiment: [0.01, 0.01] };
  const [k2, k10] = Y[ev.code!] ?? [0, 0];
  const hot = hotSign * z;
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
    y2: hot * k2,
    y10: hot * k10,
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
  if (state.futures) {
    state.futures.rateHist.push([ev.time, next]);
    // 기준금리가 바뀐 만큼 2년물 기대분을 덜어낸다 (예상된 몫은 이미 금리에 들어 있었다)
    state.futures.s2 -= next - rate;
  }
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
    // 국채: 2년물은 예상 밖 결정과 의장 말투를 그대로, 10년물은 절반쯤
    y2: surprise * 0.85 + tone * 0.04,
    y10: surprise * 0.4 + tone * 0.025,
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
