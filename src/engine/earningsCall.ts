// 실적 발표 → 첫 반응 → 컨퍼런스콜(어닝콜) → 두 번째 반응.
//
// 현실 순서 (미국 상장사 기준):
//  1) 보도자료로 숫자(매출·EPS)를 먼저 낸다. 장 마감 뒤(AMC)는 16:05 무렵, 장 시작 전(BMO)은 07:00 무렵(뉴욕).
//  2) 시간외·장전 거래가 헤드라인 숫자에 먼저 반응한다.
//  3) 30~90분 뒤 컨퍼런스콜. 운영자 안내 → IR 면책 문구 → CEO 발표 → CFO 숫자·가이던스(15~20분) → 애널리스트 질의응답(30~40분).
//  4) 주가는 콜에서 다시 움직인다. 다음 분기 가이던스가 헤드라인보다 무겁고, 질의응답에서 경영진이 얼버무리거나
//     자신 있게 답하는 말투(톤)도 그 뒤 주가를 설명한다는 연구가 많다(Price 외 2012, Matsumoto 외 2011, Zeckhauser 외 2015).
//     그래서 숫자는 좋았는데 가이던스가 약해 시간외 상승분을 다 토해 내거나(반전), 숫자는 아쉬웠는데 콜에서 반등하는 일이 흔하다.
//
// 이 파일은 (시드, 일정)만으로 정해지는 순수 함수다. 엔진은 같은 계획으로 가격을 움직이고, 화면은 같은 계획으로 콜 원문을 다시 그린다.
// 세 번의 가격 충격(발표·가이던스·질의응답)을 더하면 이전과 같은 실적 충격 하나가 되도록 나눠서, 장기 보정(연 수익률·변동성)은 그대로다.

import { COMPANIES, TICKER_INDEX } from './data/companies';
import { CEOS } from './data/communityTalk';
import { shortName } from './data/nicknames';
import { eventRng, type CalEvent } from './events';
import { Rng, strKey } from './rng';

const MIN = 60_000;

/** 콜이 주가를 어떻게 바꾸나 */
export type CallScenario = 'extend' | 'hold' | 'fade' | 'reverse';
export const SCENARIO_LABEL: Record<CallScenario, string> = {
  extend: '콜에서 폭 확대',
  hold: '첫 반응 유지',
  fade: '콜에서 일부 반납',
  reverse: '콜에서 방향 반전',
};

export interface EarnPlan {
  /** 총 로그 충격 (발표 + 가이던스 + 질의응답) */
  A: number;
  /** 숫자 발표 직후 반응 */
  A1: number;
  /** CFO 가이던스 */
  A2g: number;
  /** 질의응답 톤 */
  A2q: number;
  scenario: CallScenario;
  /** 헤드라인 숫자 서프라이즈 (z 단위, 발표 반응 기준) */
  zHead: number;
  /** 다음 분기 매출 가이던스 중간값의 컨센서스 대비 % */
  guidePct: number;
  /** 연간 가이던스: 1 상향, 0 유지, -1 하향 */
  annual: 1 | 0 | -1;
  /** 질의응답 톤 -1(방어적) ~ 1(자신감) */
  tone: number;
  callStart: number;
  guideAt: number;
  qaAt: number;
  callEnd: number;
  sig: number;
}

/** 실적 반응 크기 (종목 변동성에 맞춰) */
export function earnSigma(i: number): number {
  return 0.07 * Math.pow(COMPANIES[i].idio / 0.25, 0.7);
}

const clampA = (a: number) => Math.max(-0.42, Math.min(0.48, a));

export function earningsPlan(seed: number, ev: CalEvent): EarnPlan {
  const i = TICKER_INDEX[ev.tickers[0]];
  const r = eventRng(seed, ev.id);
  let z = r.t4();
  // 가끔 시장이 전혀 예상 못한 수치 (어닝 서프라이즈·쇼크)
  if (r.chance(0.05)) z *= 1.8;
  const sig = earnSigma(i);
  // 로그 충격의 볼록성 보정 (충격이 커져도 장기 평균 수익률은 그대로)
  const A = clampA(z * sig) - 0.5 * sig * sig * 1.11;
  // 콜 시나리오. 현실에서 시간외 첫 방향이 콜 뒤에 뒤집히는 일은 다섯 번에 한 번꼴
  const scenario = r.weighted<CallScenario>(['extend', 'hold', 'fade', 'reverse'], [0.3, 0.26, 0.26, 0.18]);
  let A1: number;
  if (scenario === 'extend') A1 = A * r.range(0.45, 0.7);
  else if (scenario === 'hold') A1 = A * r.range(0.85, 1.1);
  else if (scenario === 'fade') A1 = A * r.range(1.35, 1.9);
  else A1 = -Math.sign(A || 1) * Math.max(Math.abs(A) * r.range(0.4, 0.9), sig * r.range(0.35, 0.8));
  A1 = clampA(A1);
  const A2 = A - A1;
  // 가이던스가 콜 반응의 대부분, 나머지는 질의응답
  const gShare = r.range(0.55, 0.75);
  const A2g = A2 * gShare;
  const A2q = A2 - A2g;
  const zHead = A1 / sig;
  const zCall = A2 / sig;
  const guidePct = Math.round(Math.max(-14, Math.min(14, zCall * 3.2 + r.normal() * 0.6)) * 10) / 10;
  const annual: 1 | 0 | -1 = zCall + 0.4 * zHead > 1.1 ? 1 : zCall + 0.4 * zHead < -1.1 ? -1 : 0;
  const tone = Math.max(-1, Math.min(1, (A2q / sig) * 2.2 + r.normal() * 0.15));
  const callStart = ev.callTime ?? ev.time + (ev.timing === 'BMO' ? 90 : 55) * MIN;
  const guideAt = callStart + r.int(12, 17) * MIN;
  const qaAt = callStart + r.int(27, 36) * MIN;
  const callEnd = callStart + r.int(52, 64) * MIN;
  return { A, A1, A2g, A2q, scenario, zHead, guidePct, annual, tone, callStart, guideAt, qaAt, callEnd, sig };
}

/** 헤드라인 숫자 라벨 */
export function headLabel(z: number): string {
  return z > 2.2 ? '어닝 서프라이즈' : z > 0.6 ? '예상 상회' : z > -0.6 ? '예상 부합' : z > -2.2 ? '예상 하회' : '어닝 쇼크';
}

export function guideWord(p: EarnPlan): string {
  const g = p.guidePct;
  return g >= 2.5 ? '가이던스 예상 웃돌아' : g <= -2.5 ? '가이던스 예상 밑돌아' : g >= 0.8 ? '가이던스 소폭 상회' : g <= -0.8 ? '가이던스 소폭 하회' : '가이던스 예상 부합';
}

const pctOf = (a: number) => (Math.exp(a) - 1) * 100;
export const signedPct = (a: number, d = 1) => {
  const v = pctOf(a);
  return `${v >= 0 ? '+' : ''}${v.toFixed(d)}%`;
};

// ── 콜 원문 ──

export interface CallLine {
  at: number;
  who: string;
  /** 소속·직함 */
  role: string;
  kind: 'op' | 'ir' | 'ceo' | 'cfo' | 'analyst';
  text: string;
}

const FIRMS = ['고담 캐피털 리서치', '나이트시티 증권', '쿠앗 파이낸셜', '미드가르 투자증권', '뉴욕 연합은행 리서치', '하이포트 자산운용', '실리콘 하이랜드 증권', '아라사카 캐피털 마켓'];
const SURN = ['김', '이', '박', '최', '정', '한', '윤', '로웰', '카터', '나카무라', '오코예', '레예스', '모로', '하퍼'];
const GIVEN = ['서연', '민준', '도윤', '하은', '지호', '유나', '마커스', '에밀리', '켄지', '아마라', '다니엘', '소피아', '이안', '레아'];

function nameFrom(r: Rng): string {
  const s = r.pick(SURN);
  const g = r.pick(GIVEN);
  // 한국식 성은 붙여 쓰고, 서양식 성은 이름 뒤에
  return s.length === 1 ? `${s}${g}` : `${g} ${s}`;
}

/** 회사마다 고정된 경영진 이름 (CEO는 세계관에 있으면 그 사람) */
function execs(ticker: string): { ceo: string; cfo: string; ir: string } {
  const r = Rng.of(strKey('exec'), strKey(ticker));
  const known = CEOS.find((c) => c.t === ticker)?.ceo;
  const ceo = known ?? nameFrom(r);
  let cfo = nameFrom(r);
  if (cfo === ceo) cfo = nameFrom(r);
  return { ceo, cfo, ir: nameFrom(r) };
}

function products(ticker: string): string[] {
  const c = COMPANIES[TICKER_INDEX[ticker]];
  return c.role
    .split('.')[0]
    .split(/,\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function costLine(ticker: string): string {
  const c = COMPANIES[TICKER_INDEX[ticker]];
  if (c.vib === '높음' || c.vib === '생산') return '비브라늄 조달 단가';
  if (c.uno === '높음' || c.uno === '생산') return '언옵테늄 공급';
  return '인건비와 물류비';
}

const hm = (t: number) => {
  const d = new Date(t + 9 * 3600_000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

/** 콜 원문 전체. 화면은 지금 시각까지의 줄만 보여 줘서 실시간으로 진행되는 것처럼 보인다 */
export function earningsCallScript(seed: number, ev: CalEvent): CallLine[] {
  const t = ev.tickers[0];
  const c = COMPANIES[TICKER_INDEX[t]];
  const p = earningsPlan(seed, ev);
  const r = Rng.of(seed, strKey('earn-call'), strKey(ev.id));
  const nm = shortName(t, c.name);
  const ex = execs(t);
  const prod = products(t);
  const main = prod[0] ?? '주력 사업';
  const sub = prod[1] ?? prod[0] ?? '신규 사업';
  const cost = costLine(t);
  const head = p.zHead;
  const L: CallLine[] = [];
  const s = p.callStart;
  const add = (min: number, kind: CallLine['kind'], who: string, role: string, text: string) => L.push({ at: s + Math.round(min * MIN), kind, who, role, text });
  const ceoRole = `${nm} 최고경영자(CEO)`;
  const cfoRole = `${nm} 최고재무책임자(CFO)`;

  add(0, 'op', '운영자', '컨퍼런스콜 진행', `안녕하세요, ${c.name} ${ev.quarter} 실적 컨퍼런스콜에 오신 것을 환영합니다. 지금은 모든 참가자가 듣기 전용입니다. 발표가 끝나면 질의응답이 이어집니다. 이 통화는 녹음되고 있습니다.`);
  add(1, 'ir', ex.ir, `${nm} IR 담당 부사장`, `감사합니다. 오늘 통화에는 ${ex.ceo} CEO와 ${ex.cfo} CFO가 함께합니다. 오늘 말씀드리는 내용에는 미래 전망이 포함돼 있고, 실제 결과는 다를 수 있다는 점 양해 부탁드립니다. 그럼 ${ex.ceo} CEO께 넘기겠습니다.`);

  // CEO 발표: 헤드라인 숫자에 맞춘 말 + 콜 전체 방향을 살짝 미리 보여 주는 말
  const ceoOpen =
    head > 1.2
      ? `분기 매출과 이익 모두 역대 최고를 다시 썼습니다. 특히 ${main} 쪽 수요가 저희 예상보다도 강했습니다.`
      : head > 0.3
        ? `${main} 중심으로 계획했던 숫자를 넘겼습니다. 한 분기 동안 팀이 정말 잘해 줬습니다.`
        : head > -0.5
          ? `대체로 계획에 맞는 분기였습니다. ${main}은 견조했고, ${sub}은 조금 더 시간이 필요합니다.`
          : `솔직히 말씀드리면 이번 분기는 저희 기준에 못 미쳤습니다. ${cost} 부담이 예상보다 컸습니다.`;
  const ceoTurn =
    p.scenario === 'reverse'
      ? head >= 0
        ? `다만 다음 분기는 보수적으로 보고 있습니다. 일부 대형 고객이 발주 시점을 늦추고 있고, ${sub} 투자를 앞당기기로 했습니다.`
        : `그럼에도 저는 지금이 저희 역사상 가장 좋은 위치라고 생각합니다. 분기 말부터 ${main} 신규 계약이 빠르게 늘고 있고, 그 숫자는 곧 CFO가 말씀드리겠습니다.`
      : p.scenario === 'extend'
        ? head >= 0
          ? `그리고 이건 시작에 불과합니다. 수주 잔고가 사상 최대이고, ${sub}도 다음 분기부터 본격적으로 매출에 잡힙니다.`
          : `게다가 단기적으로 ${sub} 정상화에 시간이 더 걸릴 것 같습니다. 이 부분은 숨기지 않고 말씀드리겠습니다.`
        : p.scenario === 'fade'
          ? head >= 0
            ? `일회성 요인도 일부 있었다는 점은 말씀드려야겠습니다. 이 부분은 CFO가 자세히 설명드리겠습니다.`
            : `다만 바닥은 지났다고 봅니다. 분기 후반부터는 주문이 다시 늘고 있습니다.`
          : `전략에는 변함이 없습니다. ${main}에 집중하고, 비용은 계속 엄격하게 관리하겠습니다.`;
  add(r.range(3, 4.5), 'ceo', ex.ceo, ceoRole, `감사합니다. ${ceoOpen}`);
  add(r.range(6, 9), 'ceo', ex.ceo, ceoRole, ceoTurn);

  // CFO: 마진, 다음 분기 가이던스 (이 줄에서 두 번째 가격 반응이 나온다)
  const margin = head > 0.5 ? `영업이익률은 전년보다 ${r.range(0.8, 2.6).toFixed(1)}%p 올랐습니다.` : head < -0.5 ? `영업이익률은 ${cost} 영향으로 ${r.range(0.6, 2.2).toFixed(1)}%p 낮아졌습니다.` : '영업이익률은 전년과 비슷했습니다.';
  add(r.range(10, 11.5), 'cfo', ex.cfo, cfoRole, `감사합니다. 숫자부터 보겠습니다. ${margin} 현금흐름은 ${head > -0.5 ? '견조했고' : '다소 약했지만'}, 이번 분기에도 배당은 계획대로 유지합니다.`);
  const g = p.guidePct;
  const gTxt =
    g >= 2.5
      ? `다음 분기 매출 가이던스 중간값은 시장 예상보다 약 ${g.toFixed(1)}% 높게 잡았습니다.`
      : g <= -2.5
        ? `다음 분기 매출 가이던스 중간값은 시장 예상보다 약 ${Math.abs(g).toFixed(1)}% 낮게 제시합니다.`
        : g >= 0
          ? `다음 분기 매출 가이던스는 시장 예상과 비슷하거나 조금 위입니다.`
          : `다음 분기 매출 가이던스는 시장 예상과 비슷하거나 조금 아래입니다.`;
  const aTxt = p.annual > 0 ? ' 연간 가이던스는 상향합니다.' : p.annual < 0 ? ' 연간 가이던스는 하향 조정합니다.' : ' 연간 가이던스는 유지합니다.';
  add((p.guideAt - s) / MIN, 'cfo', ex.cfo, cfoRole, `이제 전망입니다. ${gTxt}${aTxt}`);

  add((p.qaAt - s) / MIN - r.range(4, 6), 'op', '운영자', '컨퍼런스콜 진행', '이제 질의응답을 시작하겠습니다. 질문은 한 분당 하나씩 부탁드립니다.');

  // 질의응답: 톤이 말투로 드러난다
  const tone = p.tone;
  const qa: { q: string; a: string; by: 'ceo' | 'cfo' }[] = [];
  qa.push({
    q:
      g < -0.8
        ? `가이던스가 생각보다 낮은데요, 이게 수요 문제인지 아니면 보수적으로 잡으신 건지 궁금합니다.`
        : head < -0.5
          ? `이번 분기 부진이 일시적인 건지, 아니면 구조적인 문제인지 궁금합니다.`
          : `${main} 수요가 이렇게 강한 게 다음 해에도 이어질 수 있는 구조인지 궁금합니다.`,
    a:
      tone > 0.35
        ? `좋은 질문입니다. 저희는 이걸 일시적인 현상이라고 보지 않습니다. 이미 확정된 계약만으로도 다음 두 분기는 상당 부분 채워져 있습니다.`
        : tone < -0.35
          ? `음… 지금 시점에서 구체적인 숫자를 말씀드리긴 어렵습니다. 고객사들과 논의가 진행 중이라 다음 분기에 더 분명하게 말씀드리겠습니다.`
          : `양쪽 요인이 다 있습니다. 일부는 보수적으로 잡았고, 일부는 실제로 주문 시점이 밀린 부분입니다.`,
    by: 'ceo',
  });
  qa.push({
    q: `${cost} 얘기를 더 듣고 싶습니다. 마진에 얼마나 영향이 있을까요?`,
    a:
      tone > 0.35
        ? `장기 계약으로 대부분 묶어 뒀습니다. 오히려 가격 협상력이 올라와서 하반기 마진은 개선될 걸로 봅니다.`
        : tone < -0.35
          ? `영향이 없다고 말씀드리긴 어렵습니다. 판가에 전가하는 데 시간이 좀 걸릴 것 같고, 그 사이 마진은 압박을 받을 수 있습니다.`
          : `관리 가능한 수준입니다. 분기별로 조금씩 출렁일 수는 있습니다.`,
    by: 'cfo',
  });
  qa.push({
    q: `자사주 매입이나 자본 배분 계획에 변화가 있을까요?`,
    a:
      tone > 0.2
        ? `현금이 넉넉해서 자사주 매입을 계속 이어 갈 생각이고, 필요하면 규모를 늘릴 수도 있습니다.`
        : tone < -0.2
          ? `당분간은 ${sub} 투자에 우선순위를 두겠습니다. 자사주 매입 속도는 조절할 수 있습니다.`
          : `기존 계획대로 갑니다. 투자와 주주환원 균형을 유지하겠습니다.`,
    by: 'cfo',
  });
  if (r.chance(0.6))
    qa.splice(1, 0, {
      q: `연합 정부 조달이나 NUCA 정책 변화가 실적에 어떤 영향을 주고 있나요?`,
      a: tone >= 0 ? `스트랜드 대통령 정부 들어 발주 절차가 빨라진 건 분명히 도움이 되고 있습니다.` : `정책 방향은 긍정적이지만, 실제 발주로 이어지는 속도는 저희 기대보다 느립니다.`,
      by: 'ceo',
    });
  const qaSpan = (p.callEnd - p.qaAt) / MIN - 4;
  qa.forEach((x, k) => {
    const q0 = (p.qaAt - s) / MIN - 2 + (k * qaSpan) / qa.length;
    const firm = r.pick(FIRMS);
    add(q0, 'analyst', nameFrom(r), `${firm} 애널리스트`, x.q);
    add(q0 + r.range(0.8, 1.6), x.by, x.by === 'ceo' ? ex.ceo : ex.cfo, x.by === 'ceo' ? ceoRole : cfoRole, x.a);
  });

  add((p.callEnd - s) / MIN - 1, 'ceo', ex.ceo, ceoRole, tone >= 0 ? '오늘 참여해 주셔서 감사합니다. 다음 분기에도 좋은 숫자로 찾아뵙겠습니다.' : '어려운 질문들 감사합니다. 다음 분기에는 더 분명한 답을 드리겠습니다.');
  add((p.callEnd - s) / MIN, 'op', '운영자', '컨퍼런스콜 진행', `오늘 컨퍼런스콜은 여기까지입니다. 참여해 주셔서 감사합니다. (${hm(p.callEnd)} 종료)`);
  return L.sort((a, b) => a.at - b.at);
}
