// 종목 상세 '종목 정보'에 쓰는 재무·투자 지표 (토스증권 종목 정보 구성 참고).
// 엔진의 적정가치(fair)를 이익 수준으로 보고, 기업 성장률·변동성으로 배수를 잡는다.
// 같은 기업이면 언제 열어도 같은 바탕값이 나오고, 실적이 쌓여 적정가치가 움직이면 숫자도 따라 움직인다.
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import { EARN_STYLE, lossMargin } from '../../engine/data/earningsStyle';
import { Rng, strKey } from '../../engine/rng';

const STREAM = strKey('fundamentals');

export interface Quarter {
  label: string;
  revenue: number; // NUD
  op: number;
  net: number;
}

export interface Fundamentals {
  per: number;
  pbr: number;
  psr: number;
  eps: number;
  bps: number;
  roe: number;
  divYield: number;
  dps: number;
  payout: number;
  opMargin: number;
  netMargin: number;
  debtRatio: number;
  revenueTTM: number;
  opTTM: number;
  netTTM: number;
  quarters: Quarter[];
  employees: number;
  analysts: { n: number; buy: number; hold: number; sell: number; target: number; high: number; low: number };
}

/** RE 분기 이름 (뉴욕 기준). k = 0 이 가장 최근 끝난 분기 */
function quarterLabel(now: number, k: number): string {
  const d = new Date(now - 5 * 3600_000);
  let y = d.getUTCFullYear();
  let q = Math.floor(d.getUTCMonth() / 3); // 이번 분기 0~3, 직전 분기 = q-1
  q -= 1 + k;
  while (q < 0) {
    q += 4;
    y -= 1;
  }
  return `RE${y - 2000} ${q + 1}Q`;
}

export function fundamentals(ticker: string, price: number, fair: number, shares: number, now: number): Fundamentals {
  const c = COMPANIES[TICKER_INDEX[ticker]];
  const rng = Rng.of(0, STREAM, strKey(ticker));
  const per0 = 16 + c.growth * 140 + c.idio * 10;
  const ps0 = 3 + c.growth * 40;
  const revenue = (fair * shares) / ps0;
  // 적자 회사는 이익을 매출과 순이익률로 잡는다 (실적 발표와 같은 기준)
  const lossOf = (k: number) => lossMargin(ticker, quarterLabel(now, k));
  const lossTTM = lossOf(0) === null ? null : [0, 1, 2, 3].reduce((a, k) => a + lossOf(k)!, 0) / 4;
  const eps = lossTTM === null ? fair / per0 : (revenue * lossTTM) / shares;
  const net = eps * shares;
  const netMargin = net / revenue;
  const opMargin = lossTTM === null ? Math.min(0.6, netMargin * (1.25 + 0.15 * rng.next())) : netMargin * 0.95;
  const roe0 = Math.min(0.45, 0.07 + c.growth * 0.9 + 0.03 * rng.normal());
  const bps = lossTTM === null ? eps / Math.max(0.03, roe0) : fair / 5;
  const roe = lossTTM === null ? roe0 : eps / bps;
  const divYield0 = EARN_STYLE[ticker]?.dividend ?? 0;
  const dps = Math.round(fair * divYield0 * 100) / 100;
  const debtRatio = Math.max(0.2, 0.6 + 0.5 * rng.normal() + (c.sector === 'NRG' || c.sector === 'CIV' ? 0.5 : 0));

  // 최근 6분기: 성장률만큼 뒤로 갈수록 작고, 분기마다 조금씩 흔들린다
  const qg = Math.pow(1 + c.growth, 0.25);
  const quarters: Quarter[] = [];
  for (let k = 5; k >= 0; k--) {
    const qr = Rng.of(0, STREAM, strKey(ticker), k + 7);
    const rev = (revenue / 4) * Math.pow(qg, -k) * (1 + 0.05 * qr.normal());
    const lm = lossOf(k);
    if (lm !== null) {
      quarters.push({ label: quarterLabel(now, k), revenue: rev, op: rev * lm * 0.95, net: rev * lm });
      continue;
    }
    const om = opMargin * (1 + 0.12 * qr.normal());
    quarters.push({ label: quarterLabel(now, k), revenue: rev, op: rev * om, net: rev * om * (netMargin / opMargin) * (1 + 0.05 * qr.normal()) });
  }

  // 애널리스트: 목표가는 적정가치에 1년 성장을 얹은 값. 현재가가 목표가보다 낮을수록 매수 의견이 많다
  const n = Math.max(4, Math.round(6 + Math.sqrt(c.capT) * 6 + 2 * rng.normal()));
  const target = fair * (1 + c.growth) * (1 + 0.04 * rng.normal());
  const up = target / price - 1;
  const buyP = Math.max(0.1, Math.min(0.9, 0.5 + up * 2.2));
  const sellP = Math.max(0.02, Math.min(0.4, 0.12 - up * 1.2));
  const buy = Math.round(n * buyP);
  const sell = Math.min(n - buy, Math.round(n * sellP));

  return {
    per: price / eps,
    pbr: price / bps,
    psr: (price * shares) / revenue,
    eps,
    bps,
    roe,
    divYield: dps / price,
    dps,
    payout: dps / eps,
    opMargin,
    netMargin,
    debtRatio,
    revenueTTM: quarters.slice(-4).reduce((a, q) => a + q.revenue, 0),
    opTTM: quarters.slice(-4).reduce((a, q) => a + q.op, 0),
    netTTM: quarters.slice(-4).reduce((a, q) => a + q.net, 0),
    quarters,
    employees: Math.round((c.capT * 4200 + 3000) * (0.7 + 0.6 * rng.next()) / 10) * 10,
    analysts: { n, buy, hold: n - buy - sell, sell, target, high: target * (1.18 + 0.08 * rng.next()), low: target * (0.72 + 0.08 * rng.next()) },
  };
}
