// 일정 사건 처리: 실적 발표, 경제 지표, 금리 결정, 기업 행사, 업종 박람회.
// 발표 전에는 예고 기사(거래량이 미리 몰리기 시작), 발표 때는 결과 기사와 가격 충격.
// 충격 크기는 예상과의 차이(서프라이즈)에 비례하고, 꼬리가 두꺼워서 가끔 20~30% 급등락이 나온다.

import { shortName } from './data/nicknames';
import { COMPANIES, N, TICKER_INDEX } from './data/companies';
import { HOUR, DAY } from './calendar';
import { CIVIC, FLAVOR, REVIEWS } from './data/calendarData';
import { EARN_STYLE } from './data/earningsStyle';
import { josa } from './president';
import { MACRO, PREVIEW_LEAD, eventRng, eventsBetween, macroConsensus, type CalEvent } from './events';
import { addHeat, emit, type NewsContext } from './news';
import { REVEAL_LABEL, earningsPlan } from './earningsCall';
import { amount, buildReport, consensusFor, guideKind, quarterKo, recordReport, reportHeadline, reportSummary } from './earningsReport';
import { issueQA, pickIssues, shortHead, whenWord } from './ledger';
import { ANNUAL_WORD, execs, outlookTone, segEnds } from './earningsScript';
import { openStory, storyVars } from './stories';
import { readMacro, watchMacro } from './reading';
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
      if (p.callEnd >= t0 && p.callEnd < t1) callTranscript(ctx, ev);
    }
    const lead =
      ev.kind === 'earnings'
        ? PREVIEW_LEAD.earnings
        : ev.kind === 'rate'
          ? PREVIEW_LEAD.rate
          : ev.kind === 'macro' && ev.importance >= 2
            ? PREVIEW_LEAD.macro
            : ev.kind === 'hearing' || ev.kind === 'review' || (ev.kind === 'gov' && ev.importance >= 3) || (ev.kind === 'company' && ev.importance >= 3)
              ? PREVIEW_LEAD.event
              : 0;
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
    const { rev, eps } = consensusFor(state, t, ev.quarter!);
    (state.earnCons ??= {})[t] = { rev, eps };
    const top = pickIssues(state, t, time, state.earnLast?.[t]?.at ?? time - 100 * DAY, time, 1)[0];
    emit(ctx, {
      time,
      category: 'company',
      source: 'NACSQ 실적 캘린더',
      headline: `${shortName(t, c.name)}(${t}) ${ev.quarter} 실적 ${ev.timing === 'BMO' ? '내일 장 시작 전' : '오늘 장 마감 뒤'} 발표… 예상 EPS ${fmtNum(eps)} NUD`,
      body: `시장 예상 매출 ${amount(rev)}, 조정 EPS ${fmtNum(eps)} NUD. 어닝콜은 한국 시각 ${kstHm(earningsPlan(state.seed, ev).callStart)}에 시작한다.${top ? ` ${whenWord(top.t0, time)} 보도된 "${shortHead(top.h, t)}" 건도 경영진이 답할 것으로 예고했다.` : ''}`,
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
      body: `${josa(info.src, '이/가')} 정해진 시각에 발표한다.`,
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
    return;
  }
  if (ev.kind === 'hearing' || ev.kind === 'review' || ev.kind === 'company') {
    const t = ev.tickers[0];
    const c = COMPANIES[TICKER_INDEX[t]];
    const nm = shortName(t, c.name);
    const rv = REVIEWS[t];
    const headline = ev.kind === 'hearing' ? `내일 ${ev.title.replace(' · ', '… ')}` : ev.kind === 'review' && rv ? `${rv.body}, 내일 ${nm} ${rv.what} 결정` : `내일 ${ev.title}`;
    emit(ctx, {
      time,
      category: 'company',
      source: 'NACSQ 일정',
      headline,
      body: ev.kind === 'hearing' ? `쟁점은 ${ev.detail}. 위원회는 증인 출석과 자료 제출을 함께 요구했다.` : ev.kind === 'review' ? `${josa(nm, '이/가')} 신청한 건으로, 결정 내용은 당국 발표 직후 공개된다.` : `${ev.detail}.`,
      certainty: '공식',
      importance: 1,
      heat: { [t]: 0.6 },
      eventId: ev.id,
      eventPhase: 'preview',
    });
    return;
  }
  if (ev.kind === 'gov') {
    emit(ctx, { time, category: 'macro', source: '연합 정책 캘린더', headline: `내일 ${ev.title}`, body: `${ev.detail}.`, certainty: '공식', importance: 1, eventId: ev.id, eventPhase: 'preview' });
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

/** 실적 뒤 며칠은 평소보다 크게 출렁인다. 결과가 예상과 멀수록 더 크게 */
function stirUp(state: NewsContext['state'], i: number, A: number) {
  const s = state.stocks[i];
  s.earnVol = Math.min(2, (s.earnVol ?? 0) + 0.2 + 5 * Math.abs(A));
}

/** 1단계: 다음 분기 가이던스와 분기 실적 발표. 연간 전망은 콜에서 나온다 */
function earningsResult(ctx: NewsContext, ev: CalEvent) {
  const { state } = ctx;
  const t = ev.tickers[0];
  const i = TICKER_INDEX[t];
  const c = COMPANIES[i];
  const rep = buildReport(state, ev);
  const p = earningsPlan(state.seed, ev, rep.tilt);
  recordReport(state, rep);
  const r = eventRng(state.seed, ev.id, 15);
  const A = p.A1;
  stirUp(state, i, A);
  const direct: Record<string, number> = { [t]: A, ...sympathy(r, i, A) };
  const heat: Record<string, number> = { [t]: Math.min(10, 2 + 30 * Math.abs(A)) };
  for (const k of Object.keys(direct)) if (k !== t) heat[k] = Math.min(1.5, 6 * Math.abs(direct[k]));
  emit(ctx, {
    time: ev.time,
    category: 'company',
    source: 'NACSQ 공시',
    headline: reportHeadline(rep),
    body: reportSummary(rep, p.zNum),
    certainty: '공식',
    importance: Math.abs(A) > 0.08 || c.capT >= 5 ? 3 : 2,
    direct,
    fundamental: { [t]: A * 0.85 },
    heat,
    kernel: { J: 0.8, tau: 25 * 60_000, R: 0, tauR: DAY },
    report: rep,
    read: { ticker: t },
    eventId: ev.id,
    eventPhase: 'result',
  });
}

/** 발표한 숫자. 발표 뒤에 앱이 바뀌어 기록이 없으면 다시 만든다 */
function reportOf(state: NewsContext['state'], ev: CalEvent) {
  const last = state.earnLast?.[ev.tickers[0]];
  return last && last.q === ev.quarter ? last : buildReport(state, ev);
}

/** 2·3단계: 어닝콜. CFO 연간 전망 뒤 한 번, 질의응답 톤에 한 번 더 반응한다 */
function earningsCallPart(ctx: NewsContext, ev: CalEvent, part: 'guide' | 'qa') {
  const { state } = ctx;
  const t = ev.tickers[0];
  const i = TICKER_INDEX[t];
  const c = COMPANIES[i];
  const rep = reportOf(state, ev);
  const p = earningsPlan(state.seed, ev, rep.tilt);
  const r = eventRng(state.seed, ev.id, part === 'guide' ? 12 : 13);
  const nm = shortName(t, c.name);
  const A = part === 'guide' ? p.A2g : p.A2q;
  const dirAfter = p.A1 + (part === 'guide' ? p.A2g : p.A2g + p.A2q);
  let headline: string;
  let body: string;
  if (part === 'guide') {
    const out = outlookTone(p);
    const why = out > 0 ? '확정 수주 증가' : out < 0 ? '발주 지연' : '계획대로 진행';
    const by = p.annual ? `연간 전망 ${Math.abs(p.annualPct)}% ${p.annual > 0 ? '상향' : '하향'}` : ANNUAL_WORD[0];
    headline = `[어닝콜] ${nm}(${t}) ${by}… ${why}`;
    body = `${quarterKo(rep.q)} 어닝콜에서 CFO가 ${p.annual > 0 ? `연간 매출 전망을 기존보다 ${p.annualPct}% 올려 잡았다. 확정 수주가 계획보다 빠르게 쌓이고 있다고 설명했다.` : p.annual < 0 ? `연간 매출 전망을 기존보다 ${-p.annualPct}% 낮췄다. 일부 고객의 발주가 다음 해로 미뤄졌다고 설명했다.` : '연간 매출 전망을 그대로 유지했다.'} 예상과 비교하면 ${segEnds(rep)[0].name} 부문이 가장 나았다. 콜은 질의응답으로 이어진다.`;
  } else {
    const tone = p.tone > 0.35 ? '구체적 답변' : p.tone < -0.35 ? '말 아껴' : '무난';
    const focus = p.tone > 0.35 ? '질문마다 수치 제시' : p.tone < -0.35 ? '마진 질문에 "지켜봐 달라"' : '큰 이변 없어';
    headline = `[어닝콜] ${nm}(${t}) 질의응답 ${tone}… ${focus}`;
    body =
      p.tone > 0.35
        ? '애널리스트 질문에 경영진이 확정 계약과 수주 잔고를 들며 구체적으로 답했다. 다음 분기 생산 계획과 설비 투자 일정도 공개했다.'
        : p.tone < -0.35
          ? '경영진이 마진과 수요 질문에 "지금은 구체적으로 말하기 어렵다"며 답을 피했다. 원가 전망과 수주 일정은 다음 분기에 밝히겠다고 했다.'
          : '경영진은 질의응답에서 기존 가이던스와 투자 계획을 다시 확인했다.';
  }
  if (part === 'qa' && p.reveal) {
    const FACT: Record<typeof p.reveal, string> = {
      contract: '경영진은 질의응답에서 여러 해에 걸친 대형 계약에 서명했다고 밝혔다. 고객 이름은 공개하지 않았다.',
      early: '경영진은 준비 중인 새 시설을 계획보다 한 분기 앞당겨 가동한다고 밝혔다.',
      price: '경영진은 주요 고객과 새 판매 단가로 계약을 마쳤다고 밝혔다. 새 단가는 다음 분기부터 적용된다.',
      customer: '경영진은 주요 고객 한 곳이 계약을 갱신하지 않기로 했다고 밝혔다. 빈자리를 채우는 데 몇 분기가 걸릴 수 있다고 설명했다.',
      delay: '경영진은 준비 중인 새 시설의 가동이 한 분기 이상 늦어진다고 밝혔다. 핵심 설비를 다시 점검하고 있다.',
      probe: '경영진은 감독 당국에서 자료 제출 요구를 받았다고 확인했다. 결과가 나오면 공시하겠다고 했다.',
    };
    headline = `[어닝콜] ${nm}(${t}) ${REVEAL_LABEL[p.reveal]}… 질의응답서 확인`;
    body = FACT[p.reveal];
  }
  // 그동안 보도된 일을 물었으면 그 대답을 싣는다
  const hot = part === 'qa' ? rep.issues?.find((x) => !x.cm) : undefined;
  if (hot) {
    const qa = issueQA(hot, t, ev.id, p.callStart, p.tone);
    if (!p.reveal) headline = `[어닝콜] ${nm}(${t}) "${shortHead(hot.h, t, 26)}" 질문에 ${hot.s === 'up' ? '진행 상황 공개' : hot.s === 'down' ? '문제 인정' : p.tone < -0.35 ? '말 아껴' : '대책 설명'}`;
    const line = `애널리스트가 ${whenWord(hot.t0, p.callStart)} 보도된 "${shortHead(hot.h, t)}" 건을 묻자 ${josa(qa.by === 'ceo' ? execs(t).title : 'CFO', '은/는')} "${qa.first}"라고 답했다.`;
    body = p.reveal ? `${body} ${line}` : `${line} ${body}`;
  }
  stirUp(state, i, A);
  const direct: Record<string, number> = { [t]: A, ...sympathy(r, i, A) };
  const heat: Record<string, number> = { [t]: Math.min(8, 1 + 30 * Math.abs(A)) };
  const item = emit(ctx, {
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
    report: rep,
    read: { ticker: t },
    eventId: ev.id,
    eventPhase: 'call',
    flip: part === 'guide' && Math.sign(dirAfter) !== Math.sign(p.A1) && Math.abs(dirAfter) > 0.005 ? (dirAfter > 0 ? 1 : -1) : undefined,
  });
  if (part === 'qa' && p.reveal) openStory(state, item, { scope: 'event', head: `reveal:${p.reveal}`, ticker: t, size: 0.02, vars: storyVars(state, t, r), id: `e:${ev.id}` });
}

/** 4단계: 콜이 끝나면 전문 기사. 가격은 더 움직이지 않는다 */
function callTranscript(ctx: NewsContext, ev: CalEvent) {
  const { state } = ctx;
  const t = ev.tickers[0];
  const c = COMPANIES[TICKER_INDEX[t]];
  const rep = reportOf(state, ev);
  const p = earningsPlan(state.seed, ev, rep.tilt);
  const item = emit(ctx, {
    time: p.callEnd,
    category: 'company',
    source: 'NACSQ 어닝콜 속보',
    headline: `[어닝콜 전문] ${shortName(t, c.name)} ${quarterKo(rep.q)} 컨퍼런스콜`,
    body: `${quarterKo(rep.q)} 어닝콜이 끝났다. ${ANNUAL_WORD[p.annual]}, ${guideKind(rep) === 'none' ? '분기 가이던스는 내지 않았다' : `${quarterKo(rep.guide.q)} 매출 가이던스 중간값 ${amount((rep.guide.rev[0] + rep.guide.rev[1]) / 2)}`}. 경영진 발표와 질의응답 전문을 싣는다.`,
    certainty: '공식',
    importance: 1,
    eventId: ev.id,
    eventPhase: 'transcript',
    report: rep,
  });
  item.tickers = [t];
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
  const raw = (0.8 * good * info.sens) / 100;
  const { own, read } = readMacro(state, info.name, raw, ['jobs', 'retail', 'gdp', 'pmi', 'claims', 'sentiment'].includes(ev.code!), ev.time / 60_000);
  const base = raw * own;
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
  const item = emit(ctx, {
    time: ev.time,
    category: 'macro',
    source: info.src,
    headline: `${info.name} ${fmtMacro(actual, info.unit)}… ${tone} (예상 ${fmtMacro(cons, info.unit)})`,
    body: `예상과의 차이 ${signed(diff)}${info.unit === '%' ? '%p' : info.unit}. ${info.name} 세부 항목과 지난달 수정치도 함께 발표됐다.`,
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
  // 예상 수준의 지표는 해석할 것이 없다
  if (Math.abs(z) >= 0.5) watchMacro(state, item, read);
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
    body: `시장 예상은 ${consWord}이었다. ${hawk}`,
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

/** 결과 단계: z가 크면 좋은 결과, 작으면 나쁜 결과 */
function band(z: number): 'good' | 'mid' | 'bad' {
  return z > 0.45 ? 'good' : z < -0.45 ? 'bad' : 'mid';
}

/** 기업 행사·주주총회·청문회·심사 결과. 행사 성격(flavor)마다 결과 문구와 충격 크기가 다르다 */
function companyEventResult(ctx: NewsContext, ev: CalEvent) {
  const t = ev.tickers[0];
  const i = TICKER_INDEX[t];
  const c = COMPANIES[i];
  const r = eventRng(ctx.state.seed, ev.id);
  const f = FLAVOR[ev.flavor ?? 'expo'];
  // 주주총회 분위기는 그동안 있었던 일에 좌우된다
  const agm = ev.kind === 'agm' ? pickIssues(ctx.state, t, ev.time, ev.time - 130 * DAY, ev.time, 4) : undefined;
  const lean = agm ? 0.35 * Math.tanh(agm.reduce((a, x) => a + x.A, 0) / 8) : 0;
  const z = r.t4() * (agm ? 0.9 : 1) + f.bias + lean;
  const sig = 0.03 * f.sigma * Math.pow(c.idio / 0.25, 0.7);
  const A = Math.max(-0.2, Math.min(0.22, z * sig)) - 0.5 * sig * sig;
  const b = band(z);
  const phrases = b === 'good' ? (ev.good ?? f.good) : b === 'bad' ? (ev.bad ?? f.bad) : f.mid;
  // 크게 벗어날수록 센 문구 (목록 뒤쪽)
  const strong = Math.abs(z) > 1.6;
  const said = phrases[strong ? phrases.length - 1 : Math.floor(r.next() * Math.max(1, phrases.length - (phrases.length > 1 ? 1 : 0)))];
  // 배당이 없는 회사는 배당 안건도 없다
  const phrase = agm && !EARN_STYLE[t].dividend ? said.replace('·배당 확대', '') : said;
  const tail = r.pick(f.tail[b]);
  const nm = shortName(t, c.name);
  const rv = REVIEWS[t];
  const [hearWho, hearCom] = ev.kind === 'hearing' ? [ev.title.split(' · ')[1].replace(' 출석', ''), ev.title.split(' · ')[0]] : ['', ''];
  const opened = ev.flavor === 'expo' || ev.flavor === 'launch' || ev.flavor === 'investor' || ev.flavor === 'test';
  const head =
    ev.kind === 'hearing'
      ? `${hearWho}, ${hearCom}… ${phrase}`
      : ev.kind === 'review' && rv
        ? `${rv.body}, ${nm} ${rv.what} ${phrase}`
        : `${ev.title}${opened ? ' 개최' : ''}… ${phrase}`;
  const lead = ev.kind === 'hearing' ? `쟁점은 ${ev.detail}.` : ev.kind === 'review' ? `${josa(nm, '이/가')} 신청한 건이다.` : `${ev.detail}.`;
  const hot = agm?.[0];
  const hotQa = hot && issueQA(hot, t, ev.id, ev.time, b === 'good' ? 0.6 : b === 'bad' ? -0.6 : 0);
  const asked = hot ? ` 주주들은 ${whenWord(hot.t0, ev.time)} 보도된 "${shortHead(hot.h, t)}" 건을 가장 많이 물었다. ${josa(hotQa!.by === 'ceo' ? execs(t).title : 'CFO', '은/는')} "${hotQa!.first}"라고 답했다.` : '';
  const sym = ev.kind === 'review' || ev.kind === 'hearing' ? sympathy(r, i, A, 0.08) : {};
  const item = emit(ctx, {
    time: ev.time,
    category: 'company',
    source: ev.kind === 'hearing' ? '연합의회' : ev.kind === 'review' && rv ? rv.body : 'NACSQ 공시',
    headline: head,
    body: `${lead} ${tail}${asked}`.trim(),
    certainty: '공식',
    importance: Math.abs(A) > 0.06 || ev.importance >= 3 ? 3 : 2,
    direct: { [t]: A, ...sym },
    fundamental: { [t]: A * 0.5 },
    heat: { [t]: 1.2 + 15 * Math.abs(A) },
    read: { ticker: t },
    eventId: ev.id,
    eventPhase: 'result',
  });
  if (agm) item.agm = { t, band: b, phrase, issues: agm };
  // 청문회·심사·시험 결과는 여기서 끝나지 않고 보고서·재심사·재시험으로 이어진다
  const vars: Record<string, string> = { ...storyVars(ctx.state, t, r), title: ev.title, com: hearCom.replace(/^연합의회 | 청문회$/g, ''), topic: ev.detail, body: rv?.body ?? '', what: (rv?.what ?? '').replace(new RegExp(`^${nm} `), '') };
  if (hearWho && !/대변인$/.test(hearWho)) vars.boss = hearWho.replace(`${nm} `, '');
  openStory(ctx.state, item, { scope: 'event', head: `${ev.flavor ?? 'expo'}:${b}`, ticker: t, size: Math.min(0.045, Math.max(0.01, 0.5 * Math.abs(A))), vars, id: `e:${ev.id}` });
}

/** 정부·의회·연합준비은행·세계관 정례 일정 결과 */
function civicResult(ctx: NewsContext, ev: CalEvent) {
  const { state } = ctx;
  const r = eventRng(state.seed, ev.id);
  const key = ev.civic ?? '';
  if (key === 'beige') {
    const tone = r.t4();
    const direct: Record<string, number> = {};
    for (const c of COMPANIES) direct[c.ticker] = tone * 0.0015 * c.beta;
    emit(ctx, {
      time: ev.time,
      category: 'macro',
      source: '연합준비은행',
      headline: `연합준비은행 도시 경기 보고서 "${tone > 0.6 ? '대부분 노트 시티에서 경기 확장' : tone < -0.6 ? '여러 노트 시티에서 경기 둔화 조짐' : '지역마다 경기 엇갈려'}"`,
      body: '12개 지역 연합준비은행이 기업·가계 면담으로 모은 경기 동향이다. 다음 금리 결정 회의 자료로 쓰인다.',
      certainty: '공식',
      importance: 1,
      direct,
      eventId: ev.id,
      eventPhase: 'result',
    });
    return;
  }
  if (key.startsWith('mars-')) {
    const z = r.t4();
    const b = band(z);
    const open = key === 'mars-open';
    const line = open
      ? b === 'good' ? '첫 보급선 발사 성공… 이주선 예약 꽉 차' : b === 'bad' ? '첫 보급선 발사 연기… 기상 악화' : '보급선 첫 발사 예정대로'
      : b === 'good' ? '보급선 전부 발사 성공' : b === 'bad' ? '보급선 일부 다음 창으로 밀려' : '보급선 대부분 발사';
    const body = open
      ? '지구와 화성의 거리가 가까워지는 시기다. 이번 창은 약 8주 열린다.'
      : b === 'bad' ? '발사하지 못한 보급선은 약 26개월 뒤 다음 창을 기다린다. 화성 기지는 비축 물자로 버틴다.' : '이번 창에 뜬 보급선은 반년 뒤 화성에 닿는다.';
    const w: Record<string, number> = { LUCH: 1, BRAY: 0.4, WYLT: 0.3, ORCA: 0.4 };
    const direct: Record<string, number> = {};
    for (const [t, k] of Object.entries(w)) direct[t] = z * 0.012 * k * r.range(0.8, 1.2);
    emit(ctx, { time: ev.time, category: 'sector', source: '연합 우주청', headline: `화성 발사 창 ${open ? '열려' : '닫혀'}… ${line}`, body, certainty: '공식', importance: 2, direct, eventId: ev.id, eventPhase: 'result' });
    return;
  }
  const def = CIVIC.find((c) => c.key === key);
  if (!def) return;
  const f = FLAVOR[def.f];
  const z = r.t4() + f.bias;
  const b = band(z);
  const line = r.pick(def[b]);
  const s = 0.012 * f.sigma;
  const direct: Record<string, number> = {};
  for (const c of COMPANIES) {
    let k = 0;
    if (def.market) k += def.market * c.beta * 0.35;
    const sw = def.sectors?.[c.sector] ?? (c.sector2 ? def.sectors?.[c.sector2] : undefined);
    if (sw) k += sw;
    if (def.tickers?.[c.ticker]) k += def.tickers[c.ticker];
    if (k) direct[c.ticker] = z * s * k * r.range(0.8, 1.2);
  }
  const heat: Record<string, number> = {};
  for (const t of Object.keys(direct)) heat[t] = Math.min(2, 0.2 + 40 * Math.abs(direct[t]));
  // 국채: 좋은 결과(완화·수요 탄탄)일수록 금리가 내린다
  const y = def.yields ? -z * 0.03 * def.yields : undefined;
  emit(ctx, {
    time: ev.time,
    category: def.market && !def.sectors && !def.tickers ? 'macro' : def.kind === 'gov' ? 'macro' : 'sector',
    source: def.source,
    headline: `${def.title.replace(/ 발표$/, '')}… ${line}`,
    body: def.body[b],
    certainty: '공식',
    importance: def.importance >= 3 && b !== 'mid' ? 3 : def.importance >= 2 ? 2 : 1,
    direct: Object.keys(direct).length ? direct : undefined,
    heat,
    kernel: def.market ? { J: 0.7, tau: 2 * HOUR, R: 0.3, tauR: 3 * DAY } : undefined,
    y2: y !== undefined ? y * 0.8 : undefined,
    y10: y,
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
    headline: `${ev.title} 개막… ${common > 0.008 ? '신기술 발표 쏟아져' : common < -0.008 ? '참가 기업 줄어' : '주요 기업 총출동'}`,
    body: `${ev.detail}. 가장 큰 부스를 꾸린 곳은 ${shortName(best[0], COMPANIES[TICKER_INDEX[best[0]]].name)}.`,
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
    case 'agm':
    case 'hearing':
    case 'review':
      return companyEventResult(ctx, ev);
    case 'gov':
    case 'world':
      return civicResult(ctx, ev);
    case 'conference':
      return conferenceResult(ctx, ev);
    default:
      // 원자재 일정은 news.ts가 처리한다
      return;
  }
}

export { addHeat };
