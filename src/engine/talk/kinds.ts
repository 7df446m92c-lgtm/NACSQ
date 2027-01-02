// 기사 → 사안 분류. 기사가 무슨 일을 다루는지 정해야 그 일에 맞는 글과 댓글을 고를 수 있다.
import { ALL_COMPANIES, ALL_INDEX, COMPANIES, TICKER_INDEX } from '../data/companies';
import { SPOKES, traitsOf } from '../data/companyTraits';
import { RECALL_WORDS } from '../data/recallWords';
import { shortName } from '../data/nicknames';
import { listingOf } from '../listings';
import type { NewsItem } from '../types';
import type { Slots, Stance } from './dsl';
import { KINDS } from './index';

/** 기사에서 가장 큰 기대 충격 (%) */
export function strongestImpact(n: NewsItem): number {
  return Object.values(n.impact).reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
}

/** 기사의 방향: 1 호재, -1 악재, 0 애매 */
export function newsSign(n: NewsItem): Stance {
  // 해석 시황은 보는 쪽마다 방향이 다르다
  if (n.category === 'market' && n.read) return 0;
  // 후속기사는 줄거리에 적힌 방향을 따른다 (예상된 결말은 충격이 0이라 숫자로는 알 수 없다)
  if (n.story?.s !== undefined) return n.story.s;
  // 나쁜 소식에 주가가 오를 수도 있으므로 소식 자체의 방향을 따른다
  if (n.read) return n.read.s;
  // 상장 절차 기사는 방향이 없다 (종목 자체에 충격이 있을 때만)
  if (n.ipo && !n.impact[n.ipo]) return 0;
  // 종목 충격을 먼저 본다 (원자재 값이 오르는 뉴스가 종목엔 악재인 경우가 많다)
  const main = n.tickers.find((t) => t in TICKER_INDEX && n.impact[t] !== undefined);
  const stocks = Object.entries(n.impact).filter(([t]) => t in TICKER_INDEX);
  const s = main ? n.impact[main] : stocks.length ? stocks.reduce((m, [, v]) => (Math.abs(v) > Math.abs(m) ? v : m), 0) : strongestImpact(n);
  return s > 0.3 ? 1 : s < -0.3 ? -1 : 0;
}

/** 기업 사안. 위에서부터 처음 맞는 것. 방향이 적힌 것은 기사 방향이 같을 때만 */
const COMPANY: [RegExp, string, Stance?][] = [
  [/보도 부인$/, 'deny'],
  [/보도 사실 확인$/, 'confirm'],
  [/공매도 보고서/, 'short'],
  [/자사주/, 'buyback', 1],
  [/배당/, 'dividend', 1],
  [/유상증자/, 'dilute'],
  [/신용등급 강등/, 'ratingdown'],
  [/신용등급 전망/, 'ratingup', 1],
  [/공무원연금/, 'fund', 1],
  [/분할 상장/, 'split', 1],
  [/지배구조 개편/, 'reform'],
  [/이사회|주주총회 표 대결/, 'feud'],
  [/사임/, 'resign'],
  [/소송.*승소/, 'suitwin', 1],
  [/소송/, 'lawsuit', -1],
  [/청문회/, 'hearing'],
  [/임상.*중단/, 'pharmafail', -1],
  [/임상|3상/, 'pharma', 1],
  [/탈락|보류|반려|보완 요구/, 'reject', -1],
  [/리콜|회수(?!율)|결함/, 'recall', -1],
  [/오인 공격|조사 착수|조사$|재조사|감사|특검|영장|허점|부실|지적/, 'probe', -1],
  [/격추|습격|기습|점거|원주민 공격|위협|침입/, 'attack', -1],
  [/출입 통제|미확인|목격담|이상 신호|공명|야간 반입|문건|연락 두절/, 'mystery', -1],
  [/이상 동작|통제권|자리 이탈/, 'ai', -1],
  [/탈출|탈주|거미/, 'escape', -1],
  [/폭로|증언|강행|방치|과잉|의혹 청문/, 'scandal', -1],
  [/유출|침해|도난|보안 사고|경비 공백/, 'leak', -1],
  [/경쟁 심화|비용|출력 저하|경비 인력 두|병해|예산 동결|원료 공급 차질/, 'cost', -1],
  [/화재|폭발|사고|정전|누출|고장|균열|운석|냉각 계통/, 'accident', -1],
  [/장애/, 'outage', -1],
  [/시위|봉쇄 시위|집회|청원/, 'protest', -1],
  [/파업/, 'strike', -1],
  [/이탈|해지|무산|재입찰/, 'churn', -1],
  [/이직/, 'brain', -1],
  [/규제|봉쇄|단속|이전 요구/, 'pressure', -1],
  [/지연|연기|중단|차질|실패|화산|폭풍/, 'delay', -1],
  [/구조조정|인력 감축/, 'layoff'],
  [/인수/, 'merge', 1],
  [/매장량|매장층|코랄 반응/, 'discover', 1],
  [/가동률/, 'busy', 1],
  [/재단|기부|협약|장학|표준 제정/, 'csr', 1],
  [/연구 조교|성공|통과(?=$)|논문|신공정|특허|수율|시운전|시험 탑승|시연$|절반으로|원료 확보/, 'science', 1],
  [/승인|허가|인증|면허|안전 등급|조기 해제/, 'approve', 1],
  [/급증|두 배$|두 배|돌파|최대$|월간 최대|첫 1조|경신|공급 확대/, 'growth', 1],
  [/공개|출시|판매 시작|임대 시작/, 'launch', 1],
  [/계약|수주|발주|납품|주문|구독|채택|선정|공급|고객사|협상|추가 획득/, 'deal', 1],
  [/완공|가동|개통|착공|개설|연결|확장|추가 배치|배치/, 'expand', 1],
];

/** 이 기사에 맞는 대본 이름. 맞는 것이 없으면 undefined (커뮤니티에서 다루지 않는다) */
export function kindOf(n: NewsItem): string | undefined {
  const h = n.headline.replace(/^\[루머\] /, '');
  const sign = newsSign(n);
  const id = n.eventId ?? '';
  if (n.rest) return n.rest;
  if (n.category === 'market' && n.read) return n.read.kind;
  if (n.story?.kind) return n.story.kind;
  if (n.ipo) {
    const st = id.split('-').pop() ?? '';
    if (listingOf(n.ipo)?.transfer) return st === 'cross' ? 'movelist' : 'movepre';
    return ['quote', 'cross'].includes(st) ? 'ipolist' : ['close', 'green', 'quiet', 'unlock'].includes(st) ? 'ipoafter' : 'ipopre';
  }
  if (id.startsWith('venue-')) return 'venue';
  if (id.startsWith('earn-')) {
    if (n.eventPhase === 'preview') return 'earnpre';
    const a = n.tickers[0] ? (n.impact[n.tickers[0]] ?? 0) : 0;
    if (n.eventPhase === 'result') return a > 2 ? 'earnbeat' : a < -2 ? 'earnmiss' : 'earnmid';
    if (n.eventPhase === 'transcript') return 'transcript';
    if (n.eventPhase === 'call') return /전망 유지|무난/.test(h) || Math.abs(a) < 0.8 ? 'call0' : a > 0 ? 'callup' : 'calldown';
    return undefined;
  }
  // 나쁜 소문이 사실로 확인되면 확인 자체보다 그 사안을 얘기한다
  if (sign < 0 && /보도 사실 확인$/.test(h)) {
    const what = kindOf({ ...n, story: n.story && { ...n.story, s: -1 }, headline: h.replace(/" 보도 사실 확인$/, '').replace('"', '') });
    if (what) return what;
  }
  if (id.startsWith('agm-') || id.startsWith('egm-')) return 'agm';
  if (id.startsWith('hear-')) return 'hearing';
  if (id.startsWith('rev-')) return n.eventPhase === 'preview' ? 'review' : /보류|반려|불허|거부|연기|부결/.test(h) ? 'reject' : 'approve';
  if (id.startsWith('co-') && n.eventPhase === 'preview') return /엑스포|박람회|전시/.test(h) ? 'fair' : undefined;
  if (id.startsWith('co-') && n.eventPhase === 'result') {
    if (/박람회|엑스포|전시회|개최/.test(h)) return 'fair';
    if (/점검|실사|감사|평가|인증 갱신/.test(h)) return sign < 0 ? 'probe' : 'approve';
    if (/계획대로|예정대로/.test(h)) return 'ops0';
    return sign > 0 ? 'opsup' : sign < 0 ? 'opsdown' : 'ops0';
  }
  switch (n.category) {
    case 'company':
      return COMPANY.find(([re, , s]) => re.test(h) && (s === undefined || s === sign || sign === 0))?.[1] ?? (sign < 0 ? 'bad' : 'good');
    case 'sector':
      if (/발사 창/.test(h)) return 'mars';
      if (/개막/.test(h)) return 'fair';
      return sign < 0 ? 'secbad' : sign > 0 ? 'secgood' : 'routine';
    case 'market':
      if (/만기|단일가/.test(h) && !/콜옵션|풋옵션/.test(h)) return 'expiry';
      if (/콜옵션|풋옵션/.test(h)) return 'option';
      if (/전 종목 거래 정지|정규장 거래 종료/.test(h)) return 'circuit';
      if (/^정규장 마감/.test(h)) return /\(-/.test(h) ? 'daydown' : 'dayup';
      if (/(급등|급락)$/.test(h)) return `${h.endsWith('급등') ? 'up' : 'down'}${/^앞서 "[\s\S]*(소식이 나왔다|소문이 돌았다)\.$/.test(n.body) ? 'news' : 'none'}`;
      return undefined;
    case 'macro':
      return macroKind(n, h, sign);
    case 'commodity':
      return commodityKind(n, h);
    case 'politics':
      return politicsKind(n, h, sign);
    case 'arc':
      if (n.talk) return n.talk;
      if (/와칸다|음바쿠|슈리|왕위|자바리|도라 밀라제|비브라늄|수출청|탈로칸|전사 폭포/.test(h)) return 'throne';
      if (n.arc === 'pandora' || /판도라|RDA|나비족|홈트리|UNO|UN 선물|아바타|헬스 게이트|쿼리치|오마티카야|영혼의 나무/.test(h)) return 'pandora';
      return 'clone';
    default:
      return undefined;
  }
}

function macroKind(n: NewsItem, h: string, sign: Stance): string | undefined {
  if (/금리 결정/.test(h)) return 'ratepre';
  if (/기준금리/.test(h)) return /인하/.test(h) ? 'ratecut' : /인상/.test(h) ? 'ratehike' : 'ratehold';
  if (n.eventPhase === 'preview') return 'datapre';
  if (/예상 수준|엇갈려|무난한/.test(h)) return 'datamid';
  if (/소비자물가|생산자물가|개인소비지출 물가/.test(h)) return /둔화|양호|웃돌아/.test(h) ? 'cpicool' : /높아|부진|빗나가/.test(h) ? 'cpihot' : undefined;
  if (/고용|실업수당/.test(h) && !/노동시장/.test(h)) return /하회|부진|빗나가/.test(h) ? 'jobsdown' : 'jobsup';
  if (/노동시장 식고|유동성|완화 필요/.test(h)) return 'dove';
  if (/서두르지|서두를|긴축/.test(h)) return 'hawk';
  if (/의회 반기 증언|회의록/.test(h)) return sign > 0 ? 'dove' : 'hawk';
  if (/입찰|국채 매입/.test(h)) return /호조|탄탄|매입/.test(h) ? 'yielddown' : /부진/.test(h) ? 'yieldup' : undefined;
  if (/돌파/.test(h) && /국채/.test(h)) return 'yieldup';
  if (/아래로|금리 하락/.test(h)) return 'yielddown';
  if (/스트레스 테스트/.test(h)) return sign < 0 ? 'secbad' : 'routine';
  if (/예산|국채 발행|국가 신용등급|재정/.test(h)) return 'fiscal';
  if (/NUD 강세/.test(h)) return 'fx';
  if (/정기변경/.test(h)) return 'index';
  if (/긴장도|궤도 물동량|위협 등급/.test(h)) return 'space';
  if (/소매판매|구매관리자|소비자심리|GDP|성장률|경기/.test(h)) return /부진|빗나가|둔화/.test(h) ? 'growthdown' : 'growthup';
  return undefined;
}

function commodityKind(n: NewsItem, h: string): string {
  if (n.story?.s && n.impact.VIB === undefined && n.impact.UNO === undefined && !n.impact.CL) return `${/비브라늄|장갑|항만/.test(h) ? 'vib' : 'uno'}${n.story.s > 0 ? 'up' : 'down'}`;
  if (/화물선/.test(h)) return 'cargo';
  if (/가이던스/.test(h)) return /-\d/.test(h) ? 'opsdown' : 'opsup';
  if (/수출청|쿼터|왕실|국부펀드|슈리 여왕|부족 갈등/.test(h) || n.eventId?.startsWith('wakanda')) return 'wakanda';
  if (/원유/.test(h)) {
    const v = n.impact.CL ?? (/감소|감산|피격|차질|폭발|정지/.test(h) ? 1 : -1);
    return v > 0 ? 'oilup' : 'oildown';
  }
  if (n.impact.UNO !== undefined) return n.impact.UNO > 0 ? 'unoup' : 'unodown';
  if (n.impact.VIB !== undefined) return n.impact.VIB > 0 ? 'vibup' : 'vibdown';
  return /언옵테늄|UNO/.test(h) ? 'unoup' : 'vibup';
}

function politicsKind(n: NewsItem, h: string, sign: Stance): string {
  if (/호모 데멘스|테러/.test(h)) return 'terror';
  if (/일정 취소|건강|검진|불참/.test(h)) return 'health';
  if (/^\[/.test(h) && /회담|서밋|G20|G7|APEC|원로원|방위조약|협정/.test(h) && n.eventId?.startsWith('summit')) {
    if (/개막|시작/.test(h)) return 'summitopen';
    return /결렬|무산|없어/.test(h) ? 'summitbad' : 'summitgood';
  }
  if (/감사 종결|위반 없어/.test(h)) return 'auditok';
  if (/감사/.test(h) && /특허장/.test(h)) return 'audit';
  if (/부결|축소 통과/.test(h)) return 'lawfail';
  if (/의회 통과/.test(h)) return 'lawpass';
  if (/카이랄망 연결/.test(h)) return 'chiral';
  if (/연합 계약/.test(h)) return 'deal';
  if (/통화$/.test(h)) return 'call';
  if (/추진|확대|발표|제출|의무화|강화|두 배로|재심사|비축/.test(h)) return sign < 0 ? 'presbad' : 'presgood';
  return 'prestalk';
}

/** 회사 대표 이름 (사람이 알려진 회사만) */
export function ceoName(ticker: string | undefined): string | undefined {
  const s = ticker ? SPOKES[ticker] : undefined;
  if (!s || s === '회사 대변인' || ticker === 'OMNC') return undefined;
  return s.replace(/ (CEO|회장|부사장|연구 책임자|국장|박사)$/, '');
}

export function companySlots(ticker: string): Slots {
  const c = ALL_COMPANIES[ALL_INDEX[ticker]];
  const tr = traitsOf(ticker);
  return {
    t: ticker,
    co: shortName(ticker, c.name),
    ceo: ceoName(ticker),
    rival: tr.rival,
    item: tr.item,
    part: ticker in RECALL_WORDS || tr.biz.includes('pharma') ? undefined : '부품',
    site: tr.site,
    client: tr.client,
    city: ticker === 'RDA' ? undefined : c.home.split(/[,·]/)[0].replace(/ (계보|이사회|본사)$/, ''),
  };
}

export interface Topic {
  kind: string;
  sign: Stance;
  /** 기사의 주인공 회사 */
  ticker?: string;
  slots: Slots;
  rumor: boolean;
  /** 앞선 기사에 이어지는 후속기사 */
  sequel?: boolean;
  /** 경쟁사까지 움직이는 소식이면 그 해석을 두고 하는 말도 섞는다 (대본 이름) */
  read?: string;
}

/** 기사에서 글·댓글에 쓸 사안과 자리표 값을 뽑는다 */
export function topicOf(n: NewsItem): Topic | undefined {
  const kind = kindOf(n);
  if (!kind) return undefined;
  const wide = n.tickers.length > 4;
  // 원자재·거시 기사는 주인공 회사가 없다. 주인공이 기사에 직접 나온 회사일 때만 쓴다
  // ETF 출시 기사는 제목에 회사 이름이 있어도 그 회사 이야기가 아니다
  const own = kind.startsWith('etf') ? false : n.category === 'company' || n.category === 'market' || !!KINDS[kind]?.subj.includes('{co}');
  const ticker = n.ipo ?? (own ? (wide ? undefined : n.tickers.find((t) => t in ALL_INDEX)) ?? named(n.headline) : undefined);
  const slots: Slots = ticker ? { ...companySlots(ticker) } : {};
  const h = n.headline;
  if (kind === 'deal' && n.category !== 'politics') {
    // 기사에 나온 상대방이 대표 고객과 다르면 {client}·{rival} 문장을 쓰지 않는다
    if (!h.includes(slots.client ?? '\0')) slots.client = undefined;
    if (!`${h} ${n.body}`.includes(slots.rival ?? '\0')) slots.rival = undefined;
  } else if (kind === 'deal') {
    slots.client = '연합 정부';
    slots.rival = undefined;
  }
  // '{item}' 신제품 얘기는 그 제품이 기사에 나왔을 때만
  if (['launch', 'recall', 'merge'].includes(kind) && slots.item && !h.includes(slots.item)) slots.item = undefined;
  if (kind === 'busy' && slots.site && !h.includes(slots.site)) slots.site = undefined;
  if (kind === 'suitwin' && slots.rival && !n.body.includes(slots.rival)) slots.rival = undefined;
  slots.won = h.match(/([\d,]+억 NUD)/)?.[1] ?? n.body.match(/([\d,]+억 NUD)/)?.[1];
  if (n.category === 'market') {
    const move = h.match(/([+-][\d.]+%)/)?.[1];
    if (move) slots[move[0] === '-' ? 'dn' : 'up'] = move;
  }
  Object.assign(slots, n.story?.v);
  if (n.read?.rivals?.length) {
    slots.rv = shortName(n.read.rivals[0], '');
    slots.field = n.read.field;
  }
  if (n.category === 'market' && n.read) {
    slots.what = n.read.what;
    slots.rival = slots.rv;
  }
  slots.subj = subject(kind, slots);
  return { kind, sign: newsSign(n), ticker, slots, rumor: n.certainty === '루머', sequel: (n.story?.n ?? 0) > 0 && n.category !== 'market', read: n.category !== 'market' && slots.rv && n.tickers.length === 1 ? (n.read!.k === 'shift' ? (n.read!.s < 0 ? 'readwin' : 'readlose') : n.read!.s < 0 ? 'readcontag' : 'readtide') : undefined };
}

function named(h: string): string | undefined {
  return COMPANIES.find((c) => h.includes(shortName(c.ticker, c.name)))?.ticker;
}

export function subject(kind: string, slots: Slots): string | undefined {
  const s = KINDS[kind]?.subj;
  if (!s) return undefined;
  if (s.includes('{co}') && !slots.co) return undefined;
  if (s.includes('{inst}') && !slots.inst) return undefined;
  return s.replace('{co}', slots.co ?? '').replace('{inst}', slots.inst ?? '');
}
