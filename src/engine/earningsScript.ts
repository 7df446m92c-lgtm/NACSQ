// 어닝콜 원문. 실제 상장사 콜의 순서를 따른다:
// 운영자 → IR 면책 문구 → CEO(실적 요약, 수요, 사업 소식, 부문별 이야기) → CFO(매출·부문·마진·비용·현금·연간 전망·주주환원) → CEO 마무리 → 애널리스트 질의응답.
// 숫자는 전부 발표한 실적(EarnReport)에서 가져와 기사와 어긋나지 않는다. (시드, 일정, 발표 숫자)로 정해지는 순수 함수.

import { listingTable } from './listings';
import { CEOS } from './data/ceos';
import { ALL_COMPANIES, ALL_INDEX } from './data/companies';
import { EARN_INFO } from './data/earningsData';
import { EARN_STYLE, type GrowthReturn } from './data/earningsStyle';
import { shortName } from './data/nicknames';
import { earningsPlan, type EarnPlan } from './earningsCall';
import { amount, change, epsText, fcf, guideKind, guideKpi, guideOp, kpiText, opMargin, quarterKo } from './earningsReport';
import type { CalEvent } from './events';
import { issueQA, shortHead, whenWord } from './ledger';
import { Rng, strKey } from './rng';
import type { EarnReport, EarnSeg } from './types';

const MIN = 60_000;

export interface CallLine {
  at: number;
  who: string;
  /** 소속·직함 */
  role: string;
  kind: 'op' | 'ir' | 'ceo' | 'cfo' | 'analyst';
  /** 발표 / 질의응답 */
  part: 'talk' | 'qa';
  text: string;
}

const FIRMS = ['고담 캐피털 리서치', '나이트시티 증권', '쿠앗 파이낸셜', '미드가르 투자증권', '뉴욕 연합은행 리서치', '하이포트 자산운용', '실리콘 하이랜드 증권', '연합 공무원연금 운용', '엣지 노트 증권', '오르비탈 자산운용', '카이랄 리서치', '메트로폴리스 증권', '하이드로 캐피털', '아라사카 캐피털 마켓'];
const SURN = ['김', '이', '박', '최', '정', '한', '윤', '로웰', '카터', '나카무라', '오코예', '레예스', '모로', '하퍼'];
const GIVEN = ['서연', '민준', '도윤', '하은', '지호', '유나', '마커스', '에밀리', '켄지', '아마라', '다니엘', '소피아', '이안', '레아'];
/** 세계관에 이름이 나온 대표 (data/profiles.ts). CEOS에 없는 곳만 */
const HEADS: Record<string, [string, string]> = { BRGS: ['다이하드맨', '국장'], OSCP: ['노먼 오스본', '대표'], APTS: ['케이브 존슨', '창업자'], INGT: ['존 해먼드', '회장'], TYRL: ['엘든 타이렐', '회장'], SHRA: ['루퍼스 신라', '부사장'], BLKM: ['일라이 밴스', '박사'], ...listingTable((l) => l.head) };

export function nameFrom(r: Rng): string {
  const s = r.pick(SURN);
  const g = r.pick(GIVEN);
  // 한국식 성은 붙여 쓰고, 서양식 성은 이름 뒤에
  return s.length === 1 ? `${s}${g}` : `${g} ${s}`;
}

/** 회사마다 고정된 경영진 이름 (CEO는 세계관에 있으면 그 사람) */
export function execs(ticker: string): { ceo: string; title: string; cfo: string; ir: string } {
  const r = Rng.of(strKey('exec'), strKey(ticker));
  const ceo = CEOS.find((c) => c.t === ticker)?.ceo ?? HEADS[ticker]?.[0] ?? nameFrom(r);
  const used = [ceo];
  const next = () => {
    let n = nameFrom(r);
    while (used.includes(n)) n = nameFrom(r);
    used.push(n);
    return n;
  };
  return { ceo, title: HEADS[ticker]?.[1] ?? 'CEO', cfo: next(), ir: next() };
}

/** 받침에 맞는 조사. 영문 약자(AI·AC·RDA)는 모음으로 끝나는 소리로 읽는다 */
function j(word: string, pair: '이/가' | '은/는' | '을/를'): string {
  const ch = word.charCodeAt(word.length - 1);
  const has = ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 !== 0;
  return word + pair.split('/')[has ? 0 : 1];
}

function costOf(ticker: string): string {
  const c = ALL_COMPANIES[ALL_INDEX[ticker]];
  if (c.vib === '높음') return '비브라늄 조달 단가';
  if (c.uno === '높음') return '언옵테늄 조달 단가';
  return '인건비와 물류비';
}

const hm = (t: number) => {
  const d = new Date(t + 9 * 3600_000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

const abs1 = (v: number) => `${Math.abs(v).toFixed(1)}%`;
/** "전년 동기보다 12.3% 늘었" / "전년 동기와 비슷했" */
const moved = (base: '전년 동기' | '직전 분기', a: number, b: number) => {
  const d = change(a, b);
  return Math.abs(d) < 0.5 ? `${base}와 비슷했` : `${base}보다 ${abs1(d)} ${d > 0 ? '늘었' : '줄었'}`;
};
const versus = (a: number, b: number) => {
  const d = change(a, b);
  return d > 0.5 ? '시장 예상을 웃돌았습니다' : d < -0.5 ? '시장 예상에는 못 미쳤습니다' : '시장 예상과 비슷했습니다';
};

/** 예상과 가장 크게 벌어진 부문 [가장 좋은 곳, 가장 아쉬운 곳] */
export function segEnds(rep: EarnReport): [EarnSeg, EarnSeg] {
  const s = [...rep.segs].sort((a, b) => change(b.rev, b.cons) - change(a.rev, a.cons));
  return [s[0], s[s.length - 1]];
}

/** 콜에서 새로 나온 연간 전망의 방향 */
export function outlookTone(p: EarnPlan): 1 | 0 | -1 {
  const g = p.A2g / p.sig;
  return p.annual || (g > 0.2 ? 1 : g < -0.2 ? -1 : 0);
}

export const ANNUAL_WORD = { 1: '연간 전망 상향', 0: '연간 전망 유지', '-1': '연간 전망 하향' } as const;

/** 콜 원문 전체. 화면은 지금 시각까지의 줄만 보여 줘서 실시간으로 진행되는 것처럼 보인다 */
export function earningsCallScript(seed: number, ev: CalEvent, rep: EarnReport): CallLine[] {
  const t = rep.t;
  const c = ALL_COMPANIES[ALL_INDEX[t]];
  const info = EARN_INFO[t];
  const st = EARN_STYLE[t];
  const brief = st.voice === 'brief';
  const loss = st.stage === 'loss';
  const p = earningsPlan(seed, ev, rep.tilt);
  const r = Rng.of(seed, strKey('earn-script'), strKey(ev.id));
  const nm = shortName(t, c.name);
  const ex = execs(t);
  const cost = costOf(t);
  const [best, worst] = segEnds(rep);
  const { cur, yoy, prev, cons, guide } = rep;
  const gk = guideKind(rep);
  const has = (i: (typeof st.items)[number]) => st.items.includes(i);
  const showSegs = st.blocks.includes('segs');
  const q = quarterKo(rep.q);
  const nq = quarterKo(guide.q);
  const out = outlookTone(p);
  const tone = p.tone;
  const good = cur.eps >= cons.eps;
  const s = p.callStart;
  const guideMin = (p.guideAt - s) / MIN;
  const qaMin = (p.qaAt - s) / MIN;
  const endMin = (p.callEnd - s) / MIN;

  const L: CallLine[] = [];
  let part: CallLine['part'] = 'talk';
  const ceoRole = `${nm} ${ex.title === 'CEO' ? '최고경영자(CEO)' : ex.title}`;
  const cfoRole = `${nm} 최고재무책임자(CFO)`;
  const add = (min: number, kind: CallLine['kind'], who: string, role: string, text: string) => L.push({ at: s + Math.round(min * MIN), kind, who, role, part, text });
  const op = (min: number, text: string) => add(min, 'op', '운영자', '컨퍼런스콜 진행', text);
  const ceo = (min: number, text: string) => add(min, 'ceo', ex.ceo, ceoRole, text);
  const cfo = (min: number, text: string) => add(min, 'cfo', ex.cfo, cfoRole, text);
  // 분기마다 다른 숫자가 들어가는 사업 소식
  const fill = (x: string) => x.replaceAll('{a}', String(r.int(8, 27))).replaceAll('{b}', String(r.int(2, 7)));

  // ── 운영자·IR ──
  op(0, `안녕하세요. ${c.name} ${q} 실적 컨퍼런스콜에 오신 것을 환영합니다. 지금은 모든 참가자가 듣기 전용이고, 발표가 끝나면 질의응답을 진행합니다. 이 통화는 녹음되고 있습니다. 먼저 IR 담당 ${ex.ir} 부사장께 넘기겠습니다.`);
  add(0.7, 'ir', ex.ir, `${nm} IR 담당 부사장`, `감사합니다. 오늘 ${ex.ceo} ${ex.title}, ${ex.cfo} CFO와 함께합니다. 실적 자료는 조금 전 NACSQ 공시로 나갔습니다. 오늘 말씀에는 미래 전망이 들어 있고 실제 결과는 다를 수 있습니다. 따로 말씀드리지 않으면 숫자는 일회성 항목을 뺀 조정 기준입니다. ${st.guide === 'none' && gk === 'none' ? '저희는 분기 가이던스를 내지 않습니다. ' : ''}${t === 'OMNC' ? '감독신탁 관리인도 이 통화를 듣고 있습니다. ' : ''}그럼 ${ex.ceo} ${ex.title}께 넘기겠습니다.`);

  // ── CEO ──
  const epsLine =
    cur.eps >= 0
      ? `${yoy.eps < 0 ? '주당순이익은 흑자로 돌아서 ' : '주당순이익은 '}${epsText(cur.eps)}입니다. `
      : `아직 적자입니다. 주당순손실은 ${epsText(-cur.eps)}로, ${yoy.eps < cur.eps ? `1년 전 ${epsText(-yoy.eps)}보다 줄었습니다` : `1년 전 ${epsText(-Math.min(0, yoy.eps))}보다 늘었습니다`}. `;
  const cs = (guideMin - 5 - 1.8) / 5;
  const top = p.zNum > 1.2 && cur.rev > Math.max(yoy.rev, prev.rev);
  ceo(
    1.8,
    `감사합니다. ${st.open ?? '안녕하세요, 여러분.'} ${q} 매출은 ${amount(cur.rev)}로 ${moved('전년 동기', cur.rev, yoy.rev)}고, ${versus(cur.rev, cons.rev)}. ${epsLine}${
      brief ? '' : top && !loss ? '매출과 이익 모두 저희 계획을 넘긴 아주 강한 분기였습니다.' : good ? '팀이 계획한 일을 잘 해낸 분기였습니다.' : '솔직히 말씀드리면 저희 기준에는 못 미친 분기였습니다.'
    }`,
  );
  // 지난 발표 뒤 보도된 일부터 짚는다. 자세한 답은 질의응답에서 나온다
  const issues = rep.issues ?? [];
  const told = issues.filter((x) => !x.cm).slice(0, brief ? 1 : 2);
  if (told.length) ceo(1.8 + cs * 0.5, `${told.map((x, k) => `${k ? '' : '지난 발표 뒤 많이 물어보신 일부터 말씀드리겠습니다. '}${whenWord(x.t0, s)} 보도된 "${shortHead(x.h, t)}" 건은 ${{ up: k ? '순조롭게 진행되고 있습니다.' : '좋은 방향으로 가고 있습니다.', open: '아직 진행 중입니다.', down: '기대한 결과를 내지 못했습니다.' }[x.s]}`).join(' ')} 자세한 내용은 질의응답에서 답하겠습니다.`);
  ceo(1.8 + cs, `${told.length ? '다음은' : '먼저'} 수요입니다. ${info.demand}${good || brief ? '' : ` 다만 이번 분기에는 ${cost} 부담이 예상보다 컸고, 그 부분이 이익에 그대로 나타났습니다.`}`);
  const qi = Number(rep.q.replace(/\D/g, ''));
  ceo(1.8 + cs * 2, `사업 소식을 말씀드리겠습니다. ${fill(info.ups[qi % 3])}${brief ? '' : ` ${fill(info.ups[(qi + 1) % 3])}`}`);
  const kpi = st.kpis[0];
  const kpiLine = kpi ? `저희가 가장 중요하게 보는 ${j(kpi.name, '은/는')} ${kpiText(kpi, cur.k[0])}입니다. ${kpiText(kpi, cur.k[0]) === kpiText(kpi, yoy.k[0]) ? '1년 전과 같은 수준입니다.' : `1년 전에는 ${kpiText(kpi, yoy.k[0])}였습니다.`}` : '';
  if (kpiLine) ceo(1.8 + cs * 2.6, kpiLine);
  if (!brief && showSegs) ceo(
    1.8 + cs * 3.2,
    `부문별로 보면 ${j(best.name, '이/가')} ${change(best.rev, best.cons) > -0.5 && change(best.rev, best.yoy) > -0.5 ? '가장 좋았습니다' : '상대적으로 잘 버텼습니다'}. 매출 ${amount(best.rev)}로 ${moved('전년 동기', best.rev, best.yoy)}습니다. ${
      change(worst.rev, worst.cons) < -0.5 ? `반면 ${j(worst.name, '은/는')} ${amount(worst.rev)}로 기대보다 약했습니다. 일부 고객의 주문 시점이 다음 분기로 넘어간 영향이 있습니다.` : `${worst.name}도 ${amount(worst.rev)}로 계획한 수준을 지켰습니다.`
    }`,
  );
  ceo(
    1.8 + cs * 4,
    out > 0
      ? good
        ? `앞을 보면 자신감이 더 커졌습니다. 확정된 주문이 지난 분기보다 늘었고, 고객들이 더 긴 계약을 원하고 있습니다. 연간 전망은 ${ex.cfo} CFO가 자세히 말씀드리겠습니다.`
        : `그래도 분기 후반에는 분위기가 달라졌습니다. 미뤄졌던 주문이 다시 들어오고 있고, 새 계약도 늘었습니다. 연간 전망은 ${ex.cfo} CFO가 말씀드리겠습니다.`
      : out < 0
        ? good
          ? `다만 하반기는 조심스럽게 보고 있습니다. 일부 대형 고객이 발주 시점을 늦추고 있고, ${loss || rep.capexPlan ? '비용도 다시 살펴보고 있습니다' : '저희도 투자를 앞당기기로 했습니다'}. 자세한 내용은 ${ex.cfo} CFO가 말씀드리겠습니다.`
          : `회복에는 시간이 조금 더 걸릴 것 같습니다. 숨기지 않고 말씀드리는 게 맞다고 생각합니다. ${ex.cfo} CFO가 숫자로 설명드리겠습니다.`
        : `전략에는 변함이 없습니다. 잘하는 사업에 집중하고 비용은 계속 엄격하게 관리하겠습니다. 이제 ${ex.cfo} CFO에게 넘기겠습니다.`,
  );

  // ── CFO ──
  const f0 = guideMin - 5;
  cfo(f0, `감사합니다. 숫자를 자세히 보겠습니다. ${q} 매출은 ${amount(cur.rev)}로 ${moved('직전 분기', cur.rev, prev.rev)}고, ${moved('전년 동기', cur.rev, yoy.rev)}습니다.`);
  if (showSegs) cfo(f0 + 1, `부문별 매출은 ${rep.segs.map((x) => `${x.name} ${amount(x.rev)}`).join(', ')}입니다. ${best.name} 비중이 전체의 ${Math.round((best.rev / cur.rev) * 100)}%였습니다.`);
  const gmD = cur.gm - yoy.gm;
  cfo(
    f0 + 2,
    `${has('gm') ? `매출총이익률은 ${cur.gm.toFixed(1)}%로 ${Math.abs(gmD) < 0.2 ? '전년 동기와 거의 같았습니다' : `전년 동기보다 ${Math.abs(gmD).toFixed(1)}%p ${gmD > 0 ? '높아졌습니다' : '낮아졌습니다'}`}. ` : ''}${has('opex') ? `영업비용은 ${amount(cur.opex)}입니다. ` : ''}${
      cur.op < 0 ? `영업손실은 ${amount(-cur.op)}입니다.` : `영업이익은 ${amount(cur.op)}, 영업이익률은 ${opMargin(cur).toFixed(1)}%입니다.`
    }`,
  );
  const money: string[] = [];
  if (rep.cash) {
    money.push(`잉여현금흐름은 ${amount(fcf(cur))}입니다.`);
    if (rep.cash.raised) money.push(`이번 분기에 장기 차입으로 ${amount(rep.cash.raised)}를 마련했습니다.`);
    money.push(`분기 말 현금은 ${amount(rep.cash.have)}입니다.${rep.cash.months ? ` 지금 속도로 약 ${rep.cash.months}개월을 운영할 수 있습니다.` : ''}`);
  } else {
    if (has('ocf')) money.push(`영업현금흐름은 ${amount(cur.ocf)}였습니다.`);
    if (has('fcf')) money.push(`잉여현금흐름은 ${amount(fcf(cur))}였습니다.`);
    if (st.stage === 'growth' || has('capex')) money.push(`설비투자에는 ${amount(cur.capex)}를 썼습니다.`);
  }
  if (rep.half === 'skip') money.push('배당은 반기마다 정하기 때문에 이번 발표에는 없습니다.');
  else if (rep.div === 'stop') money.push(`이사회는 ${rep.half ? '반기' : '분기'} 배당을 중단하기로 했습니다.`);
  else if (rep.div === 'off') money.push('배당은 아직 재개하지 않습니다.');
  else if (rep.div === 'cut') money.push(`${rep.half ? '반기' : '분기'} 배당은 주당 ${epsText(rep.dps![0])}로 줄입니다.`);
  else if (rep.div === 'resume') money.push(`배당을 다시 시작합니다. 주당 ${epsText(rep.dps![0])}입니다.`);
  else if (rep.dps) money.push(`${rep.half ? '반기' : '분기'} 배당은 주당 ${epsText(rep.dps[0])}로 ${rep.dps[0] > rep.dps[1] ? '올립니다' : '유지합니다'}.`);
  if (rep.special) money.push(`이사회는 주당 ${epsText(rep.special)}의 특별배당을 승인했습니다. 올해에 한한 결정입니다.`);
  if (rep.bought) money.push(`자사주는 ${amount(rep.bought)}를 매입했습니다.`);
  else if (rep.program !== 'on') void 0;
  else if (st.ret === 'flex') money.push('설비투자가 계획보다 많았던 분기라 자사주는 사지 않았습니다.');
  else if (st.ret === 'lumpy') money.push('이번 분기에는 자사주를 사지 않았습니다.');
  if (rep.program === 'new') money.push(`이사회는 첫 자사주 매입 프로그램을 승인했습니다. 한도는 ${amount(rep.buyback)}입니다.`);
  else if (rep.buyback) money.push(`이사회는 매입 한도를 ${amount(rep.buyback)} 더 늘리기로 했습니다.`);
  cfo(f0 + 3, `${cur.eps < 0 ? '조정 주당순손실은' : '조정 주당순이익은'} ${epsText(Math.abs(cur.eps))}로 ${cur.eps < 0 ? (good ? '시장 예상보다 적었습니다' : '시장 예상보다 컸습니다') : versus(cur.eps, cons.eps)}. ${money.join(' ')}`.trim());
  const costs = issues.filter((x) => x.eff === 'cost');
  const moved2 = issues.filter((x) => (x.eff === 'gain' || x.eff === 'loss') && x.amt);
  const extraNote = [
    ...costs.map((x) => `"${shortHead(x.h, t, 26)}" 건으로 일회성 비용 ${amount(x.amt!)}를 잡았고, 조정 실적에서는 뺐습니다.`),
    ...moved2.map((x) => `"${shortHead(x.h, t, 26)}" 건은 이번 분기 매출을 ${amount(x.amt!)}가량 ${x.eff === 'gain' ? '늘렸습니다' : '줄였습니다'}.`),
  ];
  if (extraNote.length) cfo(f0 + 3.5, `최근 있었던 일이 숫자에 남긴 몫도 말씀드리겠습니다. ${extraNote.join(' ')}`);
  const midRev = (guide.rev[0] + guide.rev[1]) / 2;
  const revGuide = `${nq} 매출은 ${amount(midRev)}, 위아래 ${amount((guide.rev[1] - guide.rev[0]) / 2)} 범위로 봅니다.`;
  if (rep.guideMode === 'withdraw') cfo(f0 + 4, `${nq} 가이던스는 이번에 제시하지 않겠습니다. 지금은 수요와 원가를 책임 있게 예측하기 어렵습니다. 앞이 보이면 다시 드리겠습니다.`);
  else if (gk === 'none') cfo(f0 + 4, '분기 가이던스는 드리지 않습니다. 대신 연간으로 어떻게 보고 있는지 말씀드리겠습니다.');
  else {
    const op = guideOp(rep);
    const extra =
      gk === 'full'
        ? ` 매출총이익률은 약 ${guide.gm.toFixed(1)}%, 주당순이익은 ${epsText(guide.eps[0])}에서 ${epsText(guide.eps[1])} 사이를 예상합니다.`
        : gk === 'op'
          ? op[1] < 0
            ? ` 영업손실은 ${amount(-op[1])}에서 ${amount(-op[0])} 사이를 예상합니다.`
            : ` 영업이익은 ${amount(op[0])}에서 ${amount(op[1])} 사이를 예상합니다.`
          : gk === 'kpi'
            ? ` ${j(st.kpis[0].name, '은/는')} ${guideKpi(rep).map((v) => kpiText(st.kpis[0], v)).join('에서 ')} 사이로 계획하고 있습니다.`
            : '';
    cfo(f0 + 4, `다음은 전망입니다. ${rep.guideMode === 'first' ? '이번에는 분기 가이던스도 드리겠습니다. 그만큼 앞이 잘 보입니다. ' : rep.guideMode === 'wide' ? '변수가 많아 범위를 평소보다 넓게 잡았습니다. ' : rep.guideMode === 'tight' ? '계약으로 확정된 물량이 많아 범위를 평소보다 좁혔습니다. ' : ''}${revGuide}${extra}`);
  }
  // 이 줄에서 두 번째 가격 반응이 나온다
  cfo(
    guideMin,
    p.annual > 0
      ? `연간으로 보면 매출 전망을 기존보다 ${p.annualPct}% 상향합니다. 확정 수주가 계획보다 빠르게 쌓이고 있고, 하반기 물량도 상당 부분 계약으로 확보했습니다.`
      : p.annual < 0
        ? `연간 매출 전망은 기존보다 ${-p.annualPct}% 하향 조정합니다. 일부 고객의 발주가 다음 해로 넘어갔고, ${loss ? '흑자로 돌아서는 시점도 연초 계획보다 늦어질 수 있습니다' : rep.capexPlan ? '원가 부담도 이어지고 있습니다' : '설비 투자비도 연초 계획보다 늘어납니다'}.`
        : out > 0
          ? `연간 전망은 유지합니다. 다만 지금 흐름이면 제시한 범위의 위쪽에 가까울 것으로 봅니다.`
          : out < 0
            ? `연간 전망은 유지합니다. 다만 비용이 늘고 있어 제시한 범위의 아래쪽도 염두에 두고 있습니다.`
            : `연간 전망은 유지합니다. 매출과 비용 모두 연초에 말씀드린 계획 안에서 움직이고 있습니다.`,
  );
  const later = issues.filter((x) => x.eff === 'next' || (x.open && x.s === 'open'));
  if (later.length) cfo(guideMin + 0.8, `${later.map((x) => `"${shortHead(x.h, t, 26)}"`).join(', ')} 건은 이번 분기 숫자에 다 들어 있지 않습니다. 지금까지 확인된 영향은 연간 전망에 넣었습니다.`);
  const plan: Record<typeof st.stage, [string, string]> = {
    steady: ['설비 투자는 연초 계획대로 집행하고 있습니다. 투자하고 남는 현금은 주주환원에 쓰는 원칙을 지키겠습니다.', '설비 투자는 꼭 필요한 곳부터 순서대로 집행하겠습니다. 재무 구조는 안정적이고 현금도 충분합니다.'],
    income: ['배당은 저희가 가장 먼저 지키는 약속입니다. 설비 투자도 배당을 지킬 수 있는 범위에서 합니다.', '비용이 늘어도 배당은 지키겠습니다. 급하지 않은 설비 투자부터 뒤로 미루겠습니다.'],
    growth: ['배당이나 자사주 매입 계획은 없습니다. 지금은 번 돈을 전부 사업에 다시 넣을 때라고 봅니다.', '배당이나 자사주 매입 계획은 없습니다. 투자도 수요가 확인된 곳부터 순서대로 하겠습니다.'],
    loss: ['주주환원을 말씀드릴 단계는 아닙니다. 흑자로 돌아설 때까지 현금을 아껴 쓰는 것이 먼저입니다.', '비용 계획을 다시 짜고 있습니다. 새 사업보다 현금을 지키는 쪽에 무게를 두겠습니다.'],
    public: ['자본 배분 방침에는 변화가 없습니다. 바뀌는 것이 있으면 공시로 알려 드리겠습니다.', '지출은 분기마다 다시 점검하겠습니다. 바뀌는 것이 있으면 공시로 알려 드리겠습니다.'],
  };
  // 흑자 성장주는 환원 방식마다 설명이 다르다
  const growPlan: Record<GrowthReturn, [string, string]> = {
    token: ['번 돈은 먼저 연구개발과 생산 능력에 씁니다. 그러고 남는 현금은 자사주로 돌려드리고, 배당은 작게 유지하겠습니다.', '투자가 먼저라는 순서는 그대로입니다. 배당은 작게 유지하고, 자사주는 현금흐름을 보면서 사겠습니다.'],
    flex: ['배당은 꾸준히 드리고, 자사주는 투자 규모에 맞춰 조절합니다. 투자가 몰리는 분기에는 쉬어 갈 수 있습니다.', '배당은 유지합니다. 자사주는 투자 부담이 줄어들 때까지 천천히 사겠습니다.'],
    lumpy: ['정기 배당은 계획하고 있지 않습니다. 현금이 투자에 필요한 양을 넘으면 자사주를 삽니다. 분기마다 같은 금액을 사지는 않습니다.', '정기 배당은 계획하고 있지 않습니다. 자사주도 현금을 충분히 남겨 둔 다음에 결정하겠습니다.'],
    offset: ['배당은 없습니다. 자사주는 직원 보상으로 늘어난 주식만큼만 삽니다. 나머지는 사업에 씁니다.', '배당은 없습니다. 자사주는 주식 수가 늘지 않을 만큼만 삽니다.'],
    semi: ['배당은 크지 않지만 반기마다 꾸준히 드립니다. 나머지 이익은 개발과 인수에 다시 넣겠습니다.', '배당은 그대로 지키겠습니다. 금액이 크지 않아 투자 계획에 부담을 주지 않습니다.'],
    special: ['정기 배당은 두지 않습니다. 현금이 필요한 만큼을 넘게 쌓인 해에만 특별배당을 검토합니다.', '정기 배당은 두지 않습니다. 특별배당도 현금이 남는 해에만 검토합니다.'],
  };
  // 이번 결과로 바뀐 결정이 있으면 평소 원칙 대신 그 이유를 설명한다
  const moves: string[] = [];
  if (rep.div === 'stop') moves.push('배당을 멈추는 것은 가볍게 내린 결정이 아닙니다. 현금흐름이 회복되면 가장 먼저 다시 검토하겠습니다.');
  if (rep.div === 'cut') moves.push('배당은 지금 이익으로 감당할 수 있는 수준까지 낮췄습니다. 이익이 돌아오면 다시 올리겠습니다.');
  if (rep.div === 'off') moves.push('배당 재개는 현금흐름이 두 분기 이상 안정된 다음에 정하겠습니다.');
  if (rep.program === 'stop') moves.push('자사주 매입 프로그램은 중단합니다. 지금은 현금을 사업에 남겨 두는 편이 맞습니다.');
  if (rep.program === 'off') moves.push('자사주 매입은 아직 다시 시작하지 않습니다.');
  if (rep.program === 'resume') moves.push('멈췄던 자사주 매입을 다시 시작했습니다.');
  if (rep.program === 'new') moves.push('투자를 다 하고도 현금이 남는 단계에 왔다고 판단했습니다. 자사주는 몇 분기에 나눠 사겠습니다.');
  if (rep.program === 'on' && !st.buyback) moves.push('자사주는 승인받은 한도 안에서 나눠 사겠습니다.');
  if (rep.restructure) moves.push(`전체 인력의 ${rep.restructure.cut}%를 줄입니다. 어려운 결정이었습니다. 연간 ${amount(rep.restructure.save)}를 아끼는 것이 목표입니다.`);
  if (rep.capexPlan) moves.push(rep.capexPlan > 0 ? `연간 설비투자 계획은 ${rep.capexPlan}% 늘립니다. 이미 받은 주문을 제때 내보내기 위한 투자입니다.` : `연간 설비투자 계획은 ${-rep.capexPlan}% 줄입니다. 급하지 않은 사업부터 뒤로 미룹니다.`);
  if (moves.length) cfo(guideMin + 1.6, moves.join(' '));
  else cfo(guideMin + 1.6, (st.ret ? growPlan[st.ret] : plan[st.stage])[out < 0 ? 1 : 0]);
  ceo(guideMin + 3, `감사합니다, ${ex.cfo}. ${good ? '좋은 분기를 만들어 준 직원들과 고객들께 감사드립니다.' : '어려운 분기에도 자리를 지켜 준 직원들께 감사드립니다.'} 이제 질문을 받겠습니다.`);

  // ── 질의응답: 톤이 말투로 드러난다 ──
  part = 'qa';
  const T = tone > 0.35 ? 1 : tone < -0.35 ? -1 : 0;
  const by3 = (hi: string, mid: string, lo: string) => (T > 0 ? hi : T < 0 ? lo : mid);
  op(qaMin - 3, '이제 질의응답을 시작하겠습니다. 질문은 한 분당 하나씩 부탁드립니다.');
  const qa: { q: string; a: string; by: 'ceo' | 'cfo'; more?: string; low?: boolean }[] = [];
  const gUp = gk === 'none' ? 0 : change(midRev, guide.consRev);
  qa.push({
    q:
      rep.guideMode === 'withdraw'
        ? `${nq} 가이던스를 내지 않으신 이유를 조금 더 설명해 주시겠어요?`
        : gUp < -0.8
        ? `${nq} 매출 가이던스가 예상보다 낮습니다. 수요 문제인가요, 아니면 보수적으로 잡으신 건가요?`
        : !good
          ? `이번 분기 부진이 일시적인 건가요, 아니면 구조적인 문제인가요?`
          : `${showSegs ? best.name : info.segs[0][0]} 수요가 다음 해에도 이어질 수 있다고 보시나요?`,
    a: rep.guideMode === 'withdraw' ? by3('주문 자체는 이어지고 있습니다. 다만 시점을 맞히기 어려워 숫자를 내지 않았습니다. 다음 분기에는 다시 드릴 수 있을 것으로 봅니다.', '고객들의 발주 시점이 계속 바뀌고 있습니다. 틀릴 가능성이 큰 숫자를 드리는 것보다 낫다고 판단했습니다.', '변수가 너무 많습니다. 언제 다시 드릴 수 있을지도 지금은 말씀드리기 어렵습니다.') : by3(
      `${gUp < -0.8 ? '수요 문제는 아닙니다' : !good ? '구조적인 문제로 보지 않습니다' : '한 번 지나가는 수요가 아니라고 봅니다'}. 이미 확정된 계약만으로도 다음 두 분기는 상당 부분 채워져 있습니다.`,
      gUp < -0.8 ? `두 가지가 다 있습니다. 일부는 보수적으로 잡았고, 일부는 실제로 주문 시점이 밀린 부분입니다.` : !good ? `대부분은 일시적인 부분입니다. 다만 비용은 저희가 고쳐야 할 문제라서 손보고 있습니다.` : `지금 보이는 주문은 탄탄합니다. 다만 한 분기씩 확인하면서 가겠습니다.`,
      `지금 시점에서 구체적인 숫자를 말씀드리기는 어렵습니다. 고객사들과 논의가 진행 중이라 다음 분기에 더 분명하게 말씀드리겠습니다.`,
    ),
    by: 'ceo',
  });
  qa.push({ q: info.q[0], a: T > 0 || (T === 0 && r.chance(0.5)) ? info.q[1] : info.q[2], by: 'ceo' });
  if (loss)
    qa.push({
      q: cur.eps < 0 ? `흑자로 돌아서는 시점을 언제로 보고 계신가요?` : `이번 흑자가 계속 이어질 수 있다고 보시나요?`,
      a: by3(
        `손실은 분기마다 줄고 있습니다. 매출이 지금 속도로 늘면 생각보다 머지않았다고 봅니다.`,
        `날짜를 약속드리지는 않겠습니다. 매출이 늘고 고정비가 그대로면 손실은 자연스럽게 줄어듭니다.`,
        `시점을 말씀드리기는 어렵습니다. 이번에 비용이 더 들어간 부분이 있어 계획을 다시 보고 있습니다.`,
      ),
      by: 'cfo',
    });
  else qa.push({
    q: gk === 'full' ? `매출총이익률 가이던스가 약 ${guide.gm.toFixed(1)}%인데요, ${cost} 영향을 얼마나 반영하신 건가요?` : `${j(cost, '이/가')} 다음 분기 이익에 얼마나 영향을 줄까요?`,
    a: by3(
      `장기 계약으로 대부분 묶어 뒀습니다. 가격 협상력도 좋아져서 추가로 나빠질 요인은 크지 않습니다.`,
      `현재 단가를 기준으로 반영했습니다. 분기마다 조금씩 출렁일 수는 있지만 관리할 수 있는 수준입니다.`,
      `영향이 없다고 말씀드리기는 어렵습니다. 판매 가격에 반영하는 데 시간이 걸려서 그 사이 마진은 압박을 받을 수 있습니다.`,
    ),
    by: 'cfo',
  });
  if (showSegs && change(worst.rev, worst.cons) < -0.5)
    qa.push({
      q: `${worst.name} 매출이 예상보다 약했습니다. 언제쯤 나아질 것으로 보시나요?`,
      a: by3(`밀렸던 주문이 이번 분기 들어 이미 들어왔습니다. 다음 분기 숫자에서 확인하실 수 있을 겁니다.`, `주문 시점의 문제가 컸습니다. 다음 분기에는 조금씩 정상으로 돌아올 것으로 봅니다.`, `고객들이 예산을 다시 보고 있습니다. 회복 시점을 못 박기는 어렵습니다.`),
      by: 'ceo',
    });
  else
    qa.push({
      low: !rep.capexPlan,
      q: rep.capexPlan ? `설비투자 계획을 ${Math.abs(rep.capexPlan)}% ${rep.capexPlan > 0 ? '늘리신' : '줄이신'} 이유가 무엇인가요?` : `설비 투자 계획을 더 앞당길 가능성이 있나요?`,
      a: rep.capexPlan ? (rep.capexPlan > 0 ? '지금 시설로는 받은 주문을 다 처리하기 어렵습니다. 계약이 확정된 만큼만 늘립니다.' : '수요가 확인될 때까지 기다리려고 합니다. 이미 시작한 공사는 계획대로 마칩니다.') : by3(`수요가 확인된 곳은 앞당길 수 있습니다. 계약이 먼저고 투자가 그다음이라는 원칙은 지키겠습니다.`, `지금은 연초 계획을 그대로 따르고 있습니다. 바뀌면 바로 말씀드리겠습니다.`, `당장은 속도를 조절하려고 합니다. 수요를 더 확인한 뒤에 결정하겠습니다.`),
      by: 'cfo',
    });
  // 질의응답에서 처음 나온 소식
  if (p.reveal) {
    const news: Record<NonNullable<typeof p.reveal>, [string, string, 'ceo' | 'cfo']> = {
      contract: ['새로 논의 중인 대형 계약이 있다고 들었습니다. 진행 상황을 말씀해 주실 수 있나요?', '네, 지난주에 여러 해에 걸친 계약에 서명했습니다. 고객 이름은 아직 밝힐 수 없지만, 저희 역사에서 손꼽히는 규모입니다.', 'ceo'],
      early: ['준비 중인 새 시설은 언제부터 가동하나요?', '계획보다 한 분기 앞당겨 가동합니다. 시험 운영은 이미 끝났습니다.', 'ceo'],
      price: ['판매 단가를 올릴 여지가 있나요?', '이미 올렸습니다. 주요 고객과 새 단가로 계약을 마쳤고, 다음 분기부터 매출에 잡힙니다.', 'cfo'],
      customer: ['큰 고객 한 곳이 거래를 줄인다는 이야기가 있는데, 사실인가요?', '네, 주요 고객 한 곳이 계약을 갱신하지 않기로 했습니다. 빈자리를 채우는 데 몇 분기가 걸릴 수 있습니다.', 'ceo'],
      delay: ['준비 중인 새 시설은 일정대로 가고 있나요?', '한 분기 이상 늦어질 것 같습니다. 핵심 설비를 다시 점검해야 하는 문제가 나왔습니다.', 'ceo'],
      probe: ['감독 당국이 자료를 요청했다는 이야기가 있습니다. 확인해 주실 수 있나요?', '자료 제출 요구를 받은 것은 맞습니다. 협조하고 있고, 결과가 나오면 바로 공시하겠습니다.', 'cfo'],
    };
    const [x, a, by] = news[p.reveal];
    qa.splice(1, 0, { q: x, a, by });
  }
  const back = rep.div === 'stop' || rep.div === 'cut' || rep.div === 'off' || rep.program === 'stop' || rep.program === 'off';
  if (rep.restructure)
    qa.push({
      q: '인력을 줄이면 앞으로의 성장에 문제가 생기지 않을까요?',
      a: by3('연구와 생산 인력은 그대로 둡니다. 겹치는 관리 조직을 정리하는 것입니다.', '영향이 없다고는 말씀드리지 않겠습니다. 우선순위가 낮은 사업부터 줄이겠습니다.', '비용을 줄이는 것이 먼저입니다. 추가 조치가 필요한지도 계속 보고 있습니다.'),
      by: 'cfo',
    });
  if (back)
    qa.push({
      q: '주주환원은 언제 예전 수준으로 돌아갈 수 있을까요?',
      a: by3('현금흐름이 다음 분기부터 나아질 것으로 봅니다. 그러면 이사회에 다시 올리겠습니다.', '날짜를 정해 두지는 않았습니다. 분기마다 이사회에서 다시 판단합니다.', '지금은 약속드리기 어렵습니다. 재무 구조를 지키는 것이 먼저입니다.'),
      by: 'cfo',
    });
  else if (rep.program === 'new')
    qa.push({
      q: '자사주 매입을 처음 시작하시는데, 투자할 곳이 줄었다는 뜻인가요?',
      a: by3('아닙니다. 투자도 늘리고 있습니다. 둘 다 할 만큼 현금이 들어오고 있습니다.', '투자 계획은 그대로입니다. 남는 현금을 돌려드리는 것입니다.', '투자를 줄이는 것은 아닙니다. 다만 매입은 천천히 진행하겠습니다.'),
      by: 'cfo',
    });
  else if (rep.cash)
    qa.push({
      q: rep.cash.raised ? `이번에 차입을 하셨는데, 추가로 자금을 조달할 계획이 있나요?` : `현금이 충분하다고 보시나요? 증자 가능성도 있나요?`,
      a: by3(`지금 현금으로 계획한 일을 할 수 있습니다. 주주 지분이 희석되는 방법은 생각하지 않고 있습니다.`, `당장 필요한 자금은 확보돼 있습니다. 조건이 좋으면 차입 한도를 미리 늘려 둘 수는 있습니다.`, `여러 방법을 열어 두고 있습니다. 결정되면 바로 공시하겠습니다.`),
      by: 'cfo',
    });
  else if (st.ret) {
    const ask: Record<GrowthReturn, [string, string, string, string]> = {
      token: ['배당이 이익에 비해 아주 작습니다. 더 늘릴 생각은 없으신가요?', '이익이 늘면 배당도 함께 볼 수 있습니다. 다만 주주환원의 중심은 자사주입니다.', '지금은 자사주가 더 알맞은 방법이라고 봅니다. 배당은 해마다 한 번 이사회에서 정합니다.', '당장은 늘릴 계획이 없습니다. 투자에 필요한 현금을 먼저 챙기겠습니다.'],
      flex: rep.bought
        ? ['투자가 더 늘어나면 자사주 매입을 멈출 수도 있나요?', '지금 현금흐름이면 둘 다 할 수 있습니다. 배당은 어떤 경우에도 이어 가겠습니다.', '그럴 수 있습니다. 투자가 먼저고, 자사주는 그다음입니다.', '가능성을 열어 두고 있습니다. 투자 계획을 다시 보고 있어서 매입 속도도 함께 정하겠습니다.']
        : ['이번 분기에 자사주를 사지 않으셨는데, 언제 다시 시작하시나요?', '투자가 계획대로 돌아오면 바로 다시 시작할 수 있습니다. 매입 한도는 그대로 있습니다.', '투자 일정에 달려 있습니다. 분기마다 다시 판단하겠습니다.', '아직 날짜를 말씀드리기는 어렵습니다. 당분간은 투자가 먼저입니다.'],
      lumpy: ['자사주를 사는 분기와 쉬는 분기가 있는데, 기준이 무엇인가요?', '현금이 투자에 필요한 양을 넘으면 삽니다. 지금은 여유가 있습니다.', '정해진 일정은 없습니다. 현금과 투자 계획을 함께 보고 정합니다.', '지금은 현금을 넉넉히 두는 쪽입니다. 규제 일정이 분명해지면 다시 보겠습니다.'],
      offset: ['주식 보상으로 늘어나는 주식은 자사주로 모두 상쇄되나요?', '네, 지금 규모면 충분합니다. 주식 수는 조금씩 줄어들 수도 있습니다.', '대체로 그렇습니다. 분기마다 조금씩 차이는 있습니다.', '전부는 아닙니다. 보상 규모부터 조절하겠습니다.'],
      semi: ['성장 투자를 하면서 배당까지 하는 이유가 있나요?', '꾸준히 돈을 벌고 있다는 약속입니다. 금액이 작아서 투자를 줄일 필요도 없습니다.', '금액이 크지 않습니다. 오래 함께하는 주주께 드리는 약속으로 봐 주시면 됩니다.', '부담되는 금액은 아닙니다. 다만 올리는 속도는 조절할 수 있습니다.'],
      special: rep.special
        ? ['특별배당을 앞으로 해마다 기대해도 될까요?', '해마다 드린다고 약속하지는 않겠습니다. 현금이 다시 쌓이면 그때 검토하겠습니다.', '이번 한 번으로 봐 주십시오. 정기 배당으로 바꿀 계획은 없습니다.', '아닙니다. 다음 해에는 현금을 더 남겨 둘 생각입니다.']
        : ['정기 배당을 시작할 계획은 없으신가요?', '없습니다. 다만 현금이 많이 쌓이면 연말에 특별배당을 검토할 수 있습니다.', '없습니다. 특별배당은 한 해 실적을 다 보고 정합니다.', '없습니다. 지금은 현금을 남겨 두는 편이 맞습니다.'],
    };
    const [x, hi, mid, lo] = ask[st.ret];
    qa.push({ q: x, a: by3(hi, mid, lo), by: 'cfo' });
  } else if (st.buyback)
    qa.push({
      q: rep.buyback ? `자사주 매입 한도를 ${amount(rep.buyback)} 늘리셨는데, 집행 속도는 어떻게 되나요?` : `자사주 매입과 투자 가운데 어디에 우선순위를 두고 계신가요?`,
      a: rep.buyback
        ? by3(`시장 상황을 보면서 적극적으로 집행할 생각입니다. 현금흐름이 충분히 받쳐 줍니다.`, `몇 분기에 나눠 집행할 계획입니다. 분기마다 매입한 금액을 공개하겠습니다.`, `한도를 늘린 것이지 일정을 정한 것은 아닙니다. 투자에 필요한 현금을 먼저 챙기겠습니다.`)
        : by3(`두 가지를 모두 할 만큼 현금이 있습니다. 성장 투자를 하면서 매입도 이어 가겠습니다.`, `기존 계획대로 갑니다. 투자와 주주환원의 균형을 유지하겠습니다.`, `당분간은 투자가 먼저입니다. 자사주 매입 속도는 조절할 수 있습니다.`),
      by: 'cfo',
    });
  else if (rep.dps)
    qa.push({
      q: `배당을 앞으로도 지금 수준 이상으로 유지할 수 있을까요?`,
      a: by3(`이익이 배당을 충분히 덮고 있습니다. 꾸준히 늘려 가는 것이 목표입니다.`, `지금 이익이면 유지하는 데 문제가 없습니다. 인상은 해마다 한 번 이사회에서 정합니다.`, `배당은 지킬 생각입니다. 다만 인상 속도는 투자 부담을 보면서 정하겠습니다.`),
      by: 'cfo',
    });
  else if (st.stage === 'growth' && !brief)
    qa.push({
      q: `이익이 나고 있는데 배당이나 자사주 매입은 언제쯤 검토하실 건가요?`,
      a: by3(`투자할 곳이 더 많습니다. 지금은 사업에 넣는 편이 주주께도 낫다고 봅니다.`, `아직 계획이 없습니다. 투자 수요가 줄어드는 때가 오면 검토하겠습니다.`, `지금은 현금을 쌓아 두는 편이 맞습니다. 환원은 그다음에 말씀드리겠습니다.`),
      by: 'cfo',
    });
  if (!brief && r.chance(0.5))
    qa.push({
      low: true,
      q: `연합 정부 정책 변화가 사업에 어떤 영향을 주고 있나요?`,
      a: by3(`인허가와 발주 절차가 빨라진 것은 분명히 도움이 되고 있습니다.`, `큰 틀에서는 영향이 크지 않습니다. 세부 규정이 나오면 거기에 맞추겠습니다.`, `방향은 이해하지만 실제 집행 속도는 저희 기대보다 느립니다.`),
      by: 'ceo',
    });
  // 그동안 보도된 일에 관한 질문은 첫 질문 바로 뒤에 나온다. 질의응답에서 새로 나올 소식과 같은 주제는 그 질문에 맡긴다
  const same: Partial<Record<NonNullable<typeof p.reveal>, string>> = { customer: 'churn', delay: 'delay', probe: 'probe', contract: 'deal' };
  const asked = issues.filter((x) => !(p.reveal && same[p.reveal] === x.k)).slice(0, brief ? 2 : 4);
  qa.splice(1, 0, ...asked.map((x) => issueQA(x, t, ev.id, s, tone)));
  // 물어볼 일이 많은 분기에는 늘 나오는 질문을 줄인다
  if (asked.length >= 2) for (let k = qa.length - 1; k >= 0; k--) if (qa[k].low) qa.splice(k, 1);
  // 첫 질문 뒤 짧은 추가 질문
  if (!brief) qa[0].more = by3('확정 물량이 어느 정도인지 조금 더 말씀해 주실 수 있나요?|고객별 숫자는 공개하지 않습니다만, 지난 분기보다 늘었다는 점은 분명히 말씀드릴 수 있습니다.', `${good ? '그러면 다음 분기에도 이어진다고' : '그러면 다음 분기에는 나아진다고'} 봐도 될까요?|${gk === 'none' ? '연간 계획은 그렇게 보고 세웠습니다. 분기 숫자를 따로 드리지는 않겠습니다.' : '저희 가이던스 안에 그 가정이 들어 있습니다.'}`, '최소한 방향이라도 말씀해 주실 수 있나요?|이해합니다만, 확정된 내용만 말씀드리는 게 맞다고 생각합니다.');

  const span = endMin - 2 - (qaMin - 2);
  const firms = [...FIRMS].filter((x) => !(t === 'ARSK' && x.startsWith('아라사카')) && !(t === 'KUAT' && x.startsWith('쿠앗')));
  const askers = new Set([ex.ceo, ex.cfo, ex.ir]);
  qa.forEach((x, k) => {
    const step = span / qa.length;
    const at = qaMin - 2 + k * step;
    const firm = firms.splice(r.int(0, firms.length - 1), 1)[0];
    let who = nameFrom(r);
    while (askers.has(who)) who = nameFrom(r);
    askers.add(who);
    const answer = x.by === 'ceo' ? ceo : cfo;
    add(at, 'analyst', who, `${firm} 애널리스트`, x.q);
    answer(at + Math.min(0.9, step * 0.3), x.a);
    if (x.more) {
      const [mq, ma] = x.more.split('|');
      add(at + Math.min(2.2, step * 0.55), 'analyst', who, `${firm} 애널리스트`, mq);
      answer(at + Math.min(2.8, step * 0.75), ma);
    }
  });

  ceo(endMin - 0.8, T >= 0 ? '오늘 참여해 주셔서 감사합니다. 다음 분기에 다시 뵙겠습니다.' : '어려운 질문들 감사합니다. 다음 분기에는 더 분명한 답을 드리겠습니다.');
  op(endMin, `오늘 컨퍼런스콜은 여기까지입니다. 참여해 주셔서 감사합니다. (${hm(p.callEnd)} 종료)`);
  return L.sort((a, b) => a.at - b.at);
}
