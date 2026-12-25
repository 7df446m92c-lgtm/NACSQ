// 선물·원자재·옵션 만기 기사.
// - 옵션 만기: 만기 주 월요일 예고, 전날 저녁 점검, (분기) 아침 정산, 마감 10분 전 불균형 공시(충격), 마감 정리, 분기물 롤오버
// - 국채: 입찰·재정·준비은행 인사 발언 기사, 10년물 0.25%p 구간 돌파 기사
// - 원유 재고(매주 수요일 10:30 뉴욕), 원유 일상 기사
// 난수는 따로 떼어 두어 다른 기사 흐름을 건드리지 않는다.

import { COMPANIES, sharesOf } from './data/companies';
import { BAR_MS, DAY, HOUR, MIN, addDays, dow, etToUtc, etWall, isCommodityOpen, isTradingDay, regularCloseMin, ymdKey, type YMD } from './calendar';
import { FUT_DEFS, ensureOpexPlan, fmtShareT, frontContract, opexDayOf, type CmKey } from './futures';
import { emit, pickFresh, FRESH_OTHER, type NewsContext } from './news';
import { restDayAt } from './restDay';
import { Rng, strKey } from './rng';
import { processOilShocks } from './commodityShock';

const STREAM_FNEWS = strKey('futures-news');

function marketCap(ctx: NewsContext): number {
  let cap = 0;
  COMPANIES.forEach((c, i) => (cap += ctx.state.stocks[i].display * sharesOf(c)));
  return cap;
}

const inBar = (t: number, t0: number) => t >= t0 && t < t0 + BAR_MS;

/** 만기 주 첫 거래일 */
function weekFirstTradingDay(day: YMD): YMD {
  let d = addDays(day, 1 - dow(day));
  for (let k = 0; k < 5 && !isTradingDay(d); k++) d = addDays(d, 1);
  return d;
}

function prevTradingDay(day: YMD): YMD {
  let d = addDays(day, -1);
  for (let k = 0; k < 7 && !isTradingDay(d); k++) d = addDays(d, -1);
  return d;
}

const all = (f: (beta: number) => number): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const c of COMPANIES) out[c.ticker] = f(c.beta);
  return out;
};
const allHeat = (h: number): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const c of COMPANIES) out[c.ticker] = h;
  return out;
};

function opexNews(ctx: NewsContext, t0: number) {
  const et = etWall(t0);
  // 이번 달·다음 달 만기 (월말에 다음 달 롤오버가 걸릴 수 있다)
  for (const [y, m] of [
    [et.y, et.m],
    [et.m === 12 ? et.y + 1 : et.y, et.m === 12 ? 1 : et.m + 1],
  ]) {
    const day = opexDayOf(y, m);
    const quad = m % 3 === 0;
    const name = quad ? '선물·옵션 동시 만기' : '월간 옵션 만기';

    // 분기물 롤오버 (만기 8일 전 목요일)
    if (quad) {
      const rollT = etToUtc(addDays(day, -8), 8 * 60);
      if (inBar(rollT, t0)) {
        const next = frontContract(rollT + DAY);
        emit(ctx, {
          time: rollT,
          category: 'market',
          source: 'NACSQ 선물',
          headline: `NQ 선물 롤오버 시작… 근월물 ${next.label}(${next.code})로 이동`,
          body: `${m}월물 만기를 앞두고 거래가 다음 분기물로 넘어간다. 메인 화면의 NQ는 오늘부터 ${next.label} 가격이다. 원월물은 금리만큼 비싸게 거래된다.`,
          certainty: '공식',
          importance: 1,
        });
      }
    }

    // 여기부터는 만기 주: 계획은 그 주의 시장 상태로 정해진다
    const wk = weekFirstTradingDay(day);
    const prevT = etToUtc(wk, 7 * 60 + 30);
    const eveT = etToUtc(prevTradingDay(day), 18 * 60);
    const soqT = etToUtc(day, 9 * 60 + 30);
    const close = etToUtc(day, regularCloseMin(day));
    const imbT = close - 10 * MIN;
    const wrapT = close + 12 * MIN;
    if (![prevT, eveT, soqT, imbT, wrapT].some((x) => inBar(x, t0))) continue;
    const p = ensureOpexPlan(ctx.state, t0);
    if (!p || p.day !== ymdKey(day)) continue;
    const r = Rng.of(ctx.state.seed, STREAM_FNEWS, strKey(p.day));
    const gammaWord = p.gamma === 'short' ? `딜러 감마 '마이너스'(숏 감마)${p.g > 0.85 ? ', 근래 가장 깊은 수준' : ''}` : "딜러 감마 '플러스'(롱 감마)";
    const gammaBody =
      p.gamma === 'short'
        ? '숏 감마에서는 딜러가 오를 때 사고 내릴 때 팔아 헤지해야 해서 움직임이 커진다. 장 막판 1시간이 특히 위험하다는 분석이 많다.'
        : '롱 감마에서는 딜러가 반대로 매매해 지수가 미결제약정이 몰린 행사가 근처에 묶이기 쉽다. 만기가 지나면 묶였던 변동성이 풀릴 수 있다.';
    const cap = marketCap(ctx);
    const size = fmtShareT(p.share, cap);
    const pct = (p.share * 100).toFixed(1);
    const strike = p.strike.toLocaleString('en-US');

    // 만기 주 첫 거래일 아침 예고
    if (inBar(prevT, t0) && (p.quad || p.share > 0.045)) {
      emit(ctx, {
        time: prevT,
        category: 'market',
        source: 'NACSQ 파생 데스크',
        headline: p.quad ? `이번 주 금요일 ${name}… 만기 규모 ${size} NUD${p.record ? ', 역대 최대' : ''}` : `이번 주 금요일 월간 옵션 만기… 규모 ${size} NUD`,
        body: `지수 옵션·주식 옵션${p.quad ? '·지수 선물·주식 선물' : ''}이 한꺼번에 만기를 맞는다. 상장 시가총액의 ${pct}%에 해당한다${p.record ? ' (NACSQ 분기 만기 가운데 최대)' : ''}. 미결제약정은 NACSQ Composite ${strike} 부근에 가장 많다. ${p.why}. ${gammaWord}.`,
        certainty: '보도',
        importance: p.record ? 3 : 2,
        heat: allHeat(p.quad ? 0.3 : 0.1),
      });
    }

    // 전날 저녁 점검
    if (inBar(eveT, t0) && p.quad) {
      emit(ctx, {
        time: eveT,
        category: 'market',
        source: 'NACSQ 파생 데스크',
        headline: p.gamma === 'short' ? `내일 ${name}, ${gammaWord}… "막판 1시간 출렁임 대비해야"` : `내일 ${name}… 지수는 ${strike} 행사가에 '자석 효과'`,
        body: `${p.why}. ${gammaBody} 만기 규모 ${size} NUD. 장 마감 단일가에 하루 거래량이 크게 몰릴 전망이다.`,
        certainty: '보도',
        importance: 2,
        heat: allHeat(0.4),
      });
    }

    // 분기 만기 아침 정산 (SOQ)
    if (inBar(soqT, t0) && p.quad) {
      emit(ctx, {
        time: soqT,
        category: 'market',
        source: 'NACSQ 시황',
        headline: `선물·옵션 동시 만기일 개장… ${m}월물 지수 선물·옵션 시초가로 정산`,
        body: '분기 지수 선물과 지수 옵션이 오늘 시초가로 정산된다. 개장 30분과 마지막 1시간에 거래가 몰린다. 오늘 장 마감 뒤에는 Composite 분기 정기변경도 반영된다.',
        certainty: '공식',
        importance: 2,
        heat: allHeat(1.2),
      });
    }

    // 마감 10분 전 불균형 공시 + 충격.
    // 숏 감마면 딜러가 그날 움직인 쪽으로 따라 매매하고, 롱 감마면 행사가 쪽으로 되돌리는 주문이 나온다
    if (inBar(imbT, t0)) {
      const lv = ctx.state.index.level;
      const open = ctx.state.index.dayOpen || ctx.state.index.prevClose;
      const dayMove = open > 0 ? lv / open - 1 : 0;
      const dir = p.gamma === 'short' ? (dayMove >= 0 ? 1 : -1) : lv < p.strike ? 1 : -1;
      const big = p.quad ? r.range(0.003, 0.008) : r.range(0.0012, 0.0035);
      const A = dir * big * (p.gamma === 'short' ? 1 + p.g : 0.6) * (p.gamma === 'short' ? Math.min(1.6, 1 + Math.abs(dayMove) * 40) : 1);
      if (p.quad || p.share > 0.04 || Math.abs(A) > 0.002) {
        const amt = Math.round((Math.abs(A) * cap * (p.quad ? 2.2 : 1.4)) / 1e8 / 100) * 100;
        emit(ctx, {
          time: imbT,
          category: 'market',
          source: 'NACSQ 시황',
          headline: `[속보] ${name} 장 마감 단일가 ${A > 0 ? '매수' : '매도'} 우위 ${amt.toLocaleString('ko-KR')}억 NUD… ${p.gamma === 'short' ? '딜러 헤지 물량까지 겹쳐' : `${strike} 행사가 쪽으로 끌려가`}`,
          body: `종가 주문 불균형이 공시됐다. ${p.gamma === 'short' ? `오늘 지수가 ${dayMove >= 0 ? '오른' : '내린'} 쪽으로 딜러가 따라 매매해야 한다.` : '롱 감마 딜러의 반대 매매와 옵션 청산 물량이 행사가 쪽으로 몰렸다.'} 만기 뒤 며칠에 걸쳐 일부 되돌림이 나오는 경우가 많다.`,
          certainty: '공식',
          importance: Math.abs(A) > 0.006 ? 3 : 2,
          direct: all((b) => A * b * r.range(0.8, 1.2)),
          heat: allHeat(Math.abs(A) > 0.006 ? 2.5 : 1.2),
          kernel: { J: 0.35, tau: 6 * MIN, R: 0.55, tauR: 2 * DAY },
        });
      }
    }

    // 마감 정리
    if (inBar(wrapT, t0) && (p.quad || p.share > 0.045)) {
      const lv = ctx.state.index.level;
      const chg = (ctx.state.futures?.dayChg ?? 0) * 100;
      const pinned = Math.abs(lv / p.strike - 1) < 0.006;
      const volX = (p.quad ? 1.9 : 1.3) + r.range(0, 0.6) + (p.gamma === 'short' ? 0.4 * p.g : 0);
      emit(ctx, {
        time: wrapT,
        category: 'market',
        source: 'NACSQ 시황',
        headline: `${quad ? '동시 만기일' : '옵션 만기일'} 마감… Composite ${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%, 거래량 평소의 ${volX.toFixed(1)}배`,
        body: `${size} NUD 규모 만기가 지나갔다. ${pinned ? `지수는 ${strike} 행사가 근처에서 끝났다.` : p.gamma === 'short' ? '숏 감마 탓에 장중 변동 폭이 컸다.' : '장 막판 청산 물량이 몰렸다.'} ${p.quad ? '다음 주에는 묶였던 변동성이 풀릴 수 있다는 말이 나온다.' : ''}`,
        certainty: '공식',
        importance: 2,
      });
    }
  }
}

// ── 국채 ──
const BOND_NEWS: { h: string; b: string; y2: number; y10: number }[] = [
  { h: '연합 국채 10년물 입찰 부진… 응찰률 올해 최저', b: '해외 수요가 줄며 낙찰 금리가 예상보다 높게 나왔다.', y2: 0.01, y10: 0.07 },
  { h: '연합 국채 10년물 입찰 호조… 해외 수요 몰려', b: '응찰률이 평균을 크게 웃돌았고, 해외 기관 낙찰 비중이 늘었다.', y2: -0.005, y10: -0.05 },
  { h: '연합 재무청, 내년 국채 발행 확대 예고… 재정적자 우려', b: '재건 예산과 국방비로 발행 물량이 늘어난다.', y2: 0.0, y10: 0.06 },
  { h: '와칸다 국부펀드, 연합 장기 국채 매입 확대', b: '비브라늄 수출 대금을 장기 국채로 돌린다는 보도다.', y2: -0.005, y10: -0.045 },
  { h: '연합준비은행 부의장 "인하 서두를 이유 없다"', b: '물가가 목표로 돌아오는지 더 확인하겠다고 했다.', y2: 0.06, y10: 0.03 },
  { h: '연합준비은행 이사 "노동시장 식고 있다… 추가 완화 열려 있어"', b: '고용 둔화를 근거로 들었다.', y2: -0.06, y10: -0.03 },
  { h: '신용평가사, 연합 국가 신용등급 전망 \'부정적\'으로', b: '늘어나는 재건 부채를 이유로 들었다.', y2: 0.0, y10: 0.08 },
  { h: '독립 성계 긴장에 안전자산 수요… 국채 금리 하락', b: '장기 국채로 돈이 몰렸다.', y2: -0.03, y10: -0.06 },
];

function bondNews(ctx: NewsContext, t0: number) {
  // 채권 시장도 휴장일에는 쉰다. 구간 돌파는 다음 거래일에 본다
  if (!isCommodityOpen(t0) || restDayAt(t0)) return;
  const r = Rng.of(ctx.state.seed, STREAM_FNEWS, ctx.bar, 7);
  // 하루 약 0.5건
  if (r.chance(0.5 / 276)) {
    const tpl = pickFresh(ctx.state, r, BOND_NEWS, (x) => `bond|${x.h}`, t0, FRESH_OTHER);
    const k = r.range(0.7, 1.4);
    emit(ctx, {
      time: t0 + r.int(0, 299) * 1000,
      category: 'macro',
      source: r.pick(['연합 채권 데스크', '데일리 뷰글', '브리지스 카이랄 속보']),
      headline: tpl.h,
      body: tpl.b,
      certainty: '보도',
      importance: Math.abs(tpl.y10 * k) > 0.06 ? 2 : 1,
      y2: tpl.y2 * k,
      y10: tpl.y10 * k,
    });
  }
  // 10년물이 0.25%p 구간을 새로 넘으면 기사 (주식 할인율 부담·완화)
  const f = ctx.state.futures!;
  const rate = ctx.state.schedule.policyRate ?? 4.25;
  const y10 = rate + f.s2 + f.tp;
  const band = Math.floor(y10 / 0.25);
  if (f.y10Band === undefined) f.y10Band = band;
  if (band !== f.y10Band && Math.abs(y10 - (band + (band > f.y10Band ? 0 : 1)) * 0.25) > 0.02) {
    const up = band > f.y10Band;
    f.y10Band = band;
    const lvl = ((up ? band : band + 1) * 0.25).toFixed(2);
    // 같은 수준을 오르내리며 기사가 되풀이되지 않게 (수준별 7일)
    const heads = (ctx.state.recentHeads ??= {});
    const hk = `y10:${lvl}`;
    if (heads[hk] !== undefined && t0 - heads[hk] < 7 * DAY) return;
    heads[hk] = t0;
    emit(ctx, {
      time: t0 + 150_000,
      category: 'macro',
      source: '연합 채권 데스크',
      headline: up ? `국채 10년물 금리 ${lvl}% 돌파` : `국채 10년물 금리 ${lvl}% 아래로`,
      body: up ? '최근 입찰 결과와 물가 지표, 재정 발행 계획이 겹치며 장기 금리가 한 구간 올라섰다. 2년물과의 차이도 함께 벌어졌다.' : '안전자산 수요와 물가 둔화 지표가 겹치며 장기 금리가 한 구간 내려왔다. 2년물과의 차이는 좁아졌다.',
      certainty: '공식',
      importance: 2,
    });
  }
}

// ── 원유 재고 (매주 수요일 10:30 뉴욕) ──
export function oilInventoryTime(day: YMD): number {
  return etToUtc(day, 10 * 60 + 30);
}

function oilInventory(ctx: NewsContext, t0: number) {
  const et = etWall(t0);
  const day = { y: et.y, m: et.m, d: et.d };
  if (dow(day) !== 3 || !isTradingDay(day)) return;
  const t = oilInventoryTime(day);
  if (!inBar(t, t0)) return;
  const r = Rng.of(ctx.state.seed, STREAM_FNEWS, strKey(`oil-${ymdKey(day)}`));
  const cons = Math.round(r.range(-3, 2) * 10) / 10;
  const z = r.t4();
  const act = Math.round((cons + z * 2.4) * 10) / 10;
  const A = -z * 0.011;
  const nrg: Record<string, number> = {};
  for (const c of COMPANIES) if (c.sector === 'NRG') nrg[c.ticker] = A * 0.25;
  emit(ctx, {
    time: t,
    category: 'commodity',
    source: '연합 에너지청',
    headline: `주간 원유 재고 ${act >= 0 ? `${act}백만 배럴 증가` : `${Math.abs(act)}백만 배럴 감소`}… 예상 ${cons >= 0 ? `+${cons}` : cons}`,
    body: `${act > cons ? '재고가 예상보다 많이 쌓였다.' : '재고가 예상보다 많이 줄었다.'} 정유 가동률과 휘발유 재고도 함께 발표됐다.`,
    certainty: '공식',
    importance: Math.abs(z) > 1.5 ? 2 : 1,
    direct: nrg,
    cm: { CL: A },
  });
}

// ── 원자재 일상 기사 ──
const CM_NEWS: Record<CmKey, { h: string; b: string; s: number }[]> = {
  CL: [
    { h: '산유 도시연합 감산 연장 합의설', b: '주요 산유 도시들이 다음 분기 감산을 이어 가기로 했다는 보도가 나왔다.', s: 1 },
    { h: '남부 항로 정유선 지연… 원유 공급 차질 우려', b: '화물 일정이 밀리면서 경질유 재고가 빠듯해졌다.', s: 1 },
    { h: '겨울 난방 수요 예상보다 약해', b: '기온이 평년보다 높아 연료 수요 전망이 낮아졌다.', s: -1 },
    { h: '산유 도시 일부 증산 착수… 원유 공급 늘어날 듯', b: '감산 합의에서 빠진 도시들이 생산을 늘리고 있다.', s: -1 },
    { h: '아크 원자로 보급 확대에 장기 원유 수요 전망 하향', b: '에너지청이 장기 수요 전망을 낮췄다.', s: -1 },
    { h: '연합 전략 비축유 재매입 발표', b: '정부가 비축유를 다시 채우겠다고 밝혔다.', s: 1 },
  ],
};
const CM_MAG: Record<CmKey, number> = { CL: 0.022 };

function cmNews(ctx: NewsContext, t0: number) {
  if (!isCommodityOpen(t0)) return;
  const r = Rng.of(ctx.state.seed, STREAM_FNEWS, ctx.bar);
  // 하루 약 0.6건
  if (!r.chance(0.6 / 276)) return;
  const k: CmKey = 'CL';
  const tpl = pickFresh(ctx.state, r, CM_NEWS[k], (x) => `cm|${x.h}`, t0, FRESH_OTHER);
  const A = tpl.s * CM_MAG[k] * r.range(0.6, 1.6);
  const direct: Record<string, number> = {};
  if (k === 'CL') for (const c of COMPANIES) if (c.sector === 'NRG') direct[c.ticker] = A * 0.2;
  emit(ctx, {
    time: t0 + r.int(0, 299) * 1000,
    category: 'commodity',
    source: r.pick(['연합 상품 데스크', '브리지스 카이랄 속보', '데일리 뷰글']),
    headline: `${FUT_DEFS[k].name}: ${tpl.h}`,
    body: tpl.b,
    certainty: '보도',
    importance: Math.abs(A) > 0.03 ? 2 : 1,
    direct,
    cm: { [k]: A },
  });
}

export function processFuturesNews(ctx: NewsContext, t0: number): void {
  opexNews(ctx, t0);
  bondNews(ctx, t0);
  oilInventory(ctx, t0);
  cmNews(ctx, t0);
  processOilShocks(ctx, t0);
}

export { HOUR };
