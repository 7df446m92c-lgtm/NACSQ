// 선물·원자재·옵션 만기 기사.
// - 옵션 만기: 만기 주 월요일 예고, 전날 저녁 점검, (분기) 아침 정산, 마감 10분 전 불균형 공시(충격), 마감 정리, 분기물 롤오버
// - 원유 재고(매주 수요일 10:30 뉴욕), 원자재 일상 기사
// 난수는 따로 떼어 두어 다른 기사 흐름을 건드리지 않는다.

import { COMPANIES, sharesOf } from './data/companies';
import { BAR_MS, DAY, HOUR, MIN, addDays, dow, etToUtc, etWall, isCommodityOpen, isTradingDay, regularCloseMin, ymdKey, type YMD } from './calendar';
import { CM_KEYS, FUT_DEFS, fmtShareT, frontContract, opexDayOf, opexPlan, type CmKey } from './futures';
import { emit, pickFresh, FRESH_OTHER, type NewsContext } from './news';
import { Rng, strKey } from './rng';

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
  // 이번 달·다음 달 만기 (월말에 다음 달 롤오버 예고가 걸릴 수 있다)
  for (const [y, m] of [
    [et.y, et.m],
    [et.m === 12 ? et.y + 1 : et.y, et.m === 12 ? 1 : et.m + 1],
  ]) {
    const day = opexDayOf(y, m);
    const p = opexPlan(ctx.state.seed, day);
    const name = p.quad ? '세 마녀의 날' : '월간 옵션 만기';
    const r = Rng.of(ctx.state.seed, STREAM_FNEWS, strKey(p.day));
    const gammaWord = p.gamma === 'short' ? `딜러 감마 '마이너스'(숏 감마)${p.g > 0.8 ? ', 근래 가장 깊은 수준' : ''}` : "딜러 감마 '플러스'(롱 감마)";
    const gammaBody =
      p.gamma === 'short'
        ? '숏 감마에서는 딜러가 오를 때 사고 내릴 때 팔아 헤지해야 해서 움직임이 커진다. 장 막판 1시간이 특히 위험하다는 분석이 많다.'
        : '롱 감마에서는 딜러가 반대로 매매해 지수가 미결제약정이 몰린 행사가 근처에 묶이기 쉽다. 만기가 지나면 묶였던 변동성이 풀릴 수 있다.';
    const cap = marketCap(ctx);
    const size = fmtShareT(p.share, cap);
    const pct = (p.share * 100).toFixed(1);
    const strike = Math.round((ctx.state.index.level * (1 + p.strikeGap)) / 50) * 50;

    // 분기물 롤오버 (만기 8일 전 목요일)
    if (p.quad) {
      const rollT = etToUtc(addDays(day, -8), 8 * 60);
      if (inBar(rollT, t0)) {
        const next = frontContract(rollT + DAY);
        emit(ctx, {
          time: rollT,
          category: 'market',
          source: 'NACSQ 선물',
          headline: `NQ 선물 롤오버 시작… 근월물 ${next.label}(${next.code})로 이동`,
          body: `${m}월물 만기를 앞두고 거래가 다음 분기물로 넘어간다. 차트의 NQ는 오늘부터 ${next.label} 가격이다. 원월물은 금리만큼 비싸게 거래된다.`,
          certainty: '공식',
          importance: 1,
        });
      }
    }

    // 만기 주 첫 거래일 아침 예고
    const wk = weekFirstTradingDay(day);
    const prevT = etToUtc(wk, 7 * 60 + 30);
    if (inBar(prevT, t0) && (p.quad || p.share > 0.045)) {
      emit(ctx, {
        time: prevT,
        category: 'market',
        source: 'NACSQ 파생 데스크',
        headline: p.quad
          ? `이번 주 금요일 ${name}… 만기 규모 ${size} NUD${p.record ? ', 역대 최대' : ''}`
          : `이번 주 금요일 월간 옵션 만기… 규모 ${size} NUD`,
        body: `지수 옵션·주식 옵션${p.quad ? '·지수 선물·주식 선물' : ''}이 한꺼번에 만기를 맞는다. 상장 시가총액의 ${pct}%에 해당한다${p.record ? ' (시가총액 대비로도 사상 최대)' : ''}. 미결제약정은 NACSQ Composite ${strike.toLocaleString('en-US')} 부근에 가장 많이 몰려 있다. ${gammaWord}.`,
        certainty: '보도',
        importance: p.record ? 3 : 2,
        heat: allHeat(p.quad ? 0.3 : 0.1),
      });
    }

    // 전날 저녁 점검
    const eveT = etToUtc(prevTradingDay(day), 18 * 60);
    if (inBar(eveT, t0) && p.quad) {
      emit(ctx, {
        time: eveT,
        category: 'market',
        source: 'NACSQ 파생 데스크',
        headline: p.gamma === 'short' ? `내일 ${name}, ${gammaWord}… "막판 1시간 출렁임 대비해야"` : `내일 ${name}… 지수는 ${strike.toLocaleString('en-US')} 행사가에 '자석 효과'`,
        body: `${gammaBody} 만기 규모 ${size} NUD. 장 마감 단일가에 하루 거래량이 크게 몰릴 전망이다.`,
        certainty: '보도',
        importance: 2,
        heat: allHeat(0.4),
      });
    }

    // 분기 만기 아침 정산 (SOQ)
    const soqT = etToUtc(day, 9 * 60 + 30);
    if (inBar(soqT, t0) && p.quad) {
      emit(ctx, {
        time: soqT,
        category: 'market',
        source: 'NACSQ 시황',
        headline: `${name} 개장… ${m}월물 지수 선물·옵션 시초가로 정산`,
        body: `분기 지수 선물과 지수 옵션이 오늘 시초가로 정산된다. 개장 30분과 마지막 1시간에 거래가 몰린다. 오늘 장 마감 뒤에는 Composite 분기 정기변경도 반영된다.`,
        certainty: '공식',
        importance: 2,
        heat: allHeat(1.2),
      });
    }

    // 마감 10분 전 불균형 공시 + 충격
    const close = etToUtc(day, regularCloseMin(day));
    const imbT = close - 10 * MIN;
    if (inBar(imbT, t0) && p.imbalance !== 0) {
      const dir = p.imbalance > 0 ? '매수' : '매도';
      const amt = Math.round((Math.abs(p.imbalance) * cap * (p.quad ? 2.2 : 1.4)) / 1e8 / 100) * 100;
      const A = p.imbalance;
      emit(ctx, {
        time: imbT,
        category: 'market',
        source: 'NACSQ 시황',
        headline: `[속보] ${name} 장 마감 단일가 ${dir} 우위 ${amt.toLocaleString('ko-KR')}억 NUD… ${p.gamma === 'short' ? '딜러 헤지 물량까지 겹쳐' : '패시브 리밸런싱 물량'}`,
        body: `종가 주문 불균형이 공시됐다. ${p.gamma === 'short' ? '숏 감마 상태라 딜러가 같은 방향으로 따라 매매해야 한다.' : '지수 정기변경과 옵션 청산 물량이 겹쳤다.'} 만기 뒤 며칠에 걸쳐 일부 되돌림이 나오는 경우가 많다.`,
        certainty: '공식',
        importance: Math.abs(A) > 0.006 ? 3 : 2,
        direct: all((b) => A * b * r.range(0.8, 1.2)),
        heat: allHeat(Math.abs(A) > 0.006 ? 2.5 : 1.2),
        kernel: { J: 0.35, tau: 6 * MIN, R: 0.55, tauR: 2 * DAY },
      });
    }

    // 마감 정리
    const wrapT = close + 12 * MIN;
    if (inBar(wrapT, t0) && (p.quad || p.share > 0.045)) {
      const lv = ctx.state.index.level;
      const chg = (ctx.state.futures?.dayChg ?? 0) * 100;
      const pinned = Math.abs(lv / strike - 1) < 0.006;
      const volX = (p.quad ? 1.9 : 1.3) + r.range(0, 0.6) + (p.gamma === 'short' ? 0.4 * p.g : 0);
      emit(ctx, {
        time: wrapT,
        category: 'market',
        source: 'NACSQ 시황',
        headline: `${name} 마감… Composite ${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%, 거래량 평소의 ${volX.toFixed(1)}배`,
        body: `${size} NUD 규모 만기가 지나갔다. ${pinned ? `지수는 ${strike.toLocaleString('en-US')} 행사가 근처에서 끝났다.` : p.gamma === 'short' ? '숏 감마 탓에 장중 변동 폭이 컸다.' : '장 막판 청산 물량이 몰렸다.'} ${p.quad ? '다음 주에는 묶였던 변동성이 풀릴 수 있다는 말이 나온다.' : ''}`,
        certainty: '공식',
        importance: 2,
      });
    }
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
    body: `${act > cons ? '예상보다 재고가 많이 쌓여 유가에 부담이다.' : '예상보다 재고가 줄어 유가를 받친다.'} 정유 가동률과 휘발유 재고도 함께 발표됐다.`,
    certainty: '공식',
    importance: Math.abs(z) > 1.5 ? 2 : 1,
    direct: nrg,
    cm: { CL: A },
  });
}

// ── 원자재 일상 기사 ──
const CM_NEWS: Record<CmKey, { h: string; b: string; s: number }[]> = {
  CL: [
    { h: '산유 도시연합 감산 연장 합의설… 유가 강세', b: '주요 산유 도시들이 다음 분기 감산을 이어 가기로 했다는 보도가 나왔다.', s: 1 },
    { h: '남부 항로 정유선 지연… 원유 공급 차질 우려', b: '화물 일정이 밀리면서 경질유 재고가 빠듯해졌다.', s: 1 },
    { h: '겨울 난방 수요 예상보다 약해… 유가 하락', b: '기온이 평년보다 높아 연료 수요 전망이 낮아졌다.', s: -1 },
    { h: '산유 도시 일부 증산 착수… 원유 공급 늘어날 듯', b: '감산 합의에서 빠진 도시들이 생산을 늘리고 있다.', s: -1 },
    { h: '아크 원자로 보급 확대에 장기 원유 수요 전망 하향', b: '에너지청이 장기 수요 전망을 낮췄다.', s: -1 },
    { h: '연합 전략 비축유 재매입 발표', b: '정부가 비축유를 다시 채우겠다고 밝혔다.', s: 1 },
  ],
  GC: [
    { h: '중앙은행들 금 매입 이어져… 금값 사상 최고 근접', b: '각국 준비은행의 금 보유 확대가 계속되고 있다.', s: 1 },
    { h: '달러(NUD) 강세에 금값 숨 고르기', b: '실질금리가 오르며 금 매력이 줄었다.', s: -1 },
    { h: '안전자산 수요 몰려 금 선물 거래량 급증', b: '지정학 긴장 소식에 금으로 돈이 몰렸다.', s: 1 },
    { h: '금 ETF 자금 유출 이어져', b: '위험자산 선호가 살아나며 금 비중을 줄이는 흐름이다.', s: -1 },
  ],
  NG: [
    { h: '한파 예보에 천연가스 급등', b: '다음 주 기온이 크게 떨어진다는 예보가 나왔다.', s: 1 },
    { h: '천연가스 재고 예상보다 많아… 가격 급락', b: '저장량이 5년 평균을 웃돌았다.', s: -1 },
    { h: '액화가스 수출 터미널 재가동', b: '정비를 마친 터미널이 다시 돌기 시작했다.', s: 1 },
    { h: '온화한 날씨 이어져 난방 수요 둔화', b: '이번 달 난방 수요가 평년보다 낮다.', s: -1 },
  ],
  HG: [
    { h: '도시 재건 수요에 구리 재고 바닥… 가격 강세', b: '전선·인프라 수요가 늘며 창고 재고가 줄었다.', s: 1 },
    { h: '대형 구리 광산 파업 장기화', b: '공급 차질이 길어질 수 있다는 전망이 나온다.', s: 1 },
    { h: '제조업 지표 부진에 구리 약세', b: '산업 금속 수요 둔화 우려가 커졌다.', s: -1 },
    { h: '신규 광산 생산 개시로 공급 늘어', b: '새 광산이 상업 생산에 들어갔다.', s: -1 },
  ],
};
const CM_MAG: Record<CmKey, number> = { CL: 0.022, GC: 0.009, NG: 0.04, HG: 0.014 };

function cmNews(ctx: NewsContext, t0: number) {
  if (!isCommodityOpen(t0)) return;
  const r = Rng.of(ctx.state.seed, STREAM_FNEWS, ctx.bar);
  // 하루 약 1.2건
  if (!r.chance(1.2 / 276)) return;
  const k = r.weighted<CmKey>(CM_KEYS, [0.45, 0.25, 0.15, 0.15]);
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
  oilInventory(ctx, t0);
  cmNews(ctx, t0);
}

export { HOUR };
