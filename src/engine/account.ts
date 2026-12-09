// 계좌와 주문 (엔진 8장 [확정]).
// 1억 NUD, 현금 계좌만(신용·옵션·공매도 없음). 수수료 0.015%, 매도 거래세 0.18%.
// 매수는 매도호가, 매도는 매수호가에 체결. 호가 잔량만큼 체결되고, 큰 주문은 잔량이 다시 차는 대로 나눠 체결.
// 시장가는 정규장만. 나이트·프리·애프터마켓은 지정가만(나스닥 23시간 거래 방식).
// 프리·애프터마켓은 LULD 밴드 밖 주문 거부, 나이트 세션은 현재가 ±10%(최소 0.50) 밖 지정가 거부.
// 나이트 세션 주문(장 닫힌 시간에 낸 주문 포함)은 나이트 세션에서만 체결되고, DAY 주문이면 04:00(ET)에 자동 취소.
// 데이 세션 DAY 주문은 프리·정규·애프터마켓 동안 유효하고 애프터마켓이 끝나면 만료. GTC는 모든 세션에서 유효.
// 정지 중 주문은 받아 두고 재개 때 체결.

import { COMPANIES, TICKER_INDEX } from './data/companies';
import { isDaySession, nightCollarPct, type Session } from './calendar';
import type { Book } from './book';

export const START_CASH = 100_000_000;
export const FEE_RATE = 0.00015;
export const SELL_TAX_RATE = 0.0018;

export type Side = 'buy' | 'sell';
export type OrderType = 'market' | 'limit';
export type Tif = 'DAY' | 'GTC';

export interface Order {
  id: string;
  ticker: string;
  side: Side;
  type: OrderType;
  qty: number;
  filled: number;
  limit?: number;
  tif: Tif;
  status: 'open' | 'filled' | 'cancelled' | 'rejected' | 'expired';
  createdAt: number;
  /** 이 시각 이후 틱부터 체결 대상 */
  activeFrom: number;
  /** DAY 주문이 유효한 거래일 */
  tradingDay: string | null;
  avgPrice: number;
  reserved: number;
  reason?: string;
  /** 같은 잔량 슬롯에서 두 번 체결하지 않도록 */
  lastSlot?: number;
  /** 나이트 세션 주문인가 (나이트 세션이나 장 닫힌 시간에 접수) */
  night?: boolean;
}

export interface Fill {
  id: string;
  orderId: string;
  time: number;
  ticker: string;
  side: Side;
  qty: number;
  price: number;
  fee: number;
  tax: number;
}

export interface Position {
  qty: number;
  avgCost: number;
}

export interface Account {
  cash: number;
  reserved: number;
  positions: Record<string, Position>;
  orders: Order[];
  fills: Fill[];
  realized: number;
  fees: number;
  taxes: number;
  startCash: number;
  createdAt: number;
  nextId: number;
  /** 이 시각까지의 틱은 이미 처리함 (중복 방지) */
  processedUntil: number;
  /** 계좌 개설 때 지수 (초과수익 계산용) */
  indexAtStart?: number;
}

export function newAccount(now: number): Account {
  return {
    cash: START_CASH,
    reserved: 0,
    positions: {},
    orders: [],
    fills: [],
    realized: 0,
    fees: 0,
    taxes: 0,
    startCash: START_CASH,
    createdAt: now,
    nextId: 1,
    processedUntil: now,
  };
}

export interface QuoteView {
  price: number;
  bid: number;
  ask: number;
  halted: boolean;
  /** LULD 기준가 */
  ref: number;
  band: number;
}

export interface PlaceRequest {
  ticker: string;
  side: Side;
  type: OrderType;
  qty: number;
  limit?: number;
  tif?: Tif;
}

export interface MarketContext {
  now: number;
  session: Session;
  /** 지금 거래일, 장이 닫혀 있으면 다음 거래일 */
  tradingDay: string | null;
  quote(i: number): QuoteView;
  book(i: number): Book;
  /** 같은 잔량 슬롯 번호 */
  slot: number;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

function costWithFee(notional: number): number {
  return notional * (1 + FEE_RATE);
}

export function available(acc: Account): number {
  return acc.cash - acc.reserved;
}

export function openSellQty(acc: Account, ticker: string): number {
  return acc.orders.filter((o) => o.status === 'open' && o.side === 'sell' && o.ticker === ticker).reduce((s, o) => s + (o.qty - o.filled), 0);
}

export function placeOrder(acc: Account, req: PlaceRequest, m: MarketContext): { order: Order; fills: Fill[] } {
  const i = TICKER_INDEX[req.ticker];
  const order: Order = {
    id: `o${acc.nextId++}`,
    ticker: req.ticker,
    side: req.side,
    type: req.type,
    qty: Math.floor(req.qty),
    filled: 0,
    limit: req.type === 'limit' && req.limit !== undefined ? r2(req.limit) : undefined,
    tif: req.tif ?? 'DAY',
    status: 'open',
    createdAt: m.now,
    activeFrom: m.now,
    tradingDay: m.tradingDay,
    avgPrice: 0,
    reserved: 0,
    night: m.session === 'night' || m.session === 'closed',
  };
  const reject = (reason: string) => {
    order.status = 'rejected';
    order.reason = reason;
    acc.orders.unshift(order);
    return { order, fills: [] };
  };
  if (i === undefined) return reject('없는 종목');
  if (!(order.qty > 0)) return reject('수량은 1주 이상');
  if (order.type === 'limit' && !(order.limit && order.limit > 0)) return reject('지정가를 입력하세요');
  const q = m.quote(i);
  if (order.type === 'market') {
    if (m.session === 'closed') return reject('장이 닫혀 있어 시장가 주문을 받을 수 없습니다');
    if (m.session !== 'regular') return reject('나이트 세션·프리마켓·애프터마켓은 지정가 주문만 받습니다');
  }
  if (order.type === 'limit' && (m.session === 'pre' || m.session === 'post') && q.ref > 0) {
    const name = m.session === 'pre' ? '프리마켓' : '애프터마켓';
    if (Math.abs(order.limit! / q.ref - 1) > q.band) return reject(`${name} LULD 밴드(±${Math.round(q.band * 100)}%) 밖 주문입니다`);
  }
  if (order.type === 'limit' && m.session === 'night' && q.price > 0) {
    const c = nightCollarPct(q.price);
    if (Math.abs(order.limit! / q.price - 1) > c + 1e-9) return reject(`나이트 세션은 현재가 ±${Math.round(c * 100)}% 안 지정가만 받습니다`);
  }
  if (order.side === 'buy') {
    const px = order.type === 'limit' ? order.limit! : q.ask * 1.03;
    const need = costWithFee(order.qty * px);
    if (need > available(acc) + 1e-6) return reject(`주문 가능 금액 부족 (필요 ${Math.round(need).toLocaleString('en-US')} NUD)`);
    order.reserved = need;
    acc.reserved += need;
  } else {
    const pos = acc.positions[order.ticker]?.qty ?? 0;
    if (order.qty > pos - openSellQty(acc, order.ticker)) return reject('매도 가능 수량 부족 (공매도 불가)');
  }
  acc.orders.unshift(order);
  // 장이 열려 있으면 지금 틱에 바로 체결 시도
  const fills = m.session !== 'closed' ? tryFill(acc, order, i, m, m.now) : [];
  return { order, fills };
}

export function cancelOrder(acc: Account, id: string): boolean {
  const o = acc.orders.find((x) => x.id === id);
  if (!o || o.status !== 'open') return false;
  o.status = 'cancelled';
  releaseReserve(acc, o);
  return true;
}

function releaseReserve(acc: Account, o: Order) {
  acc.reserved = Math.max(0, acc.reserved - o.reserved);
  o.reserved = 0;
}

function applyFill(acc: Account, o: Order, qty: number, price: number, time: number): Fill {
  const notional = qty * price;
  const fee = r2(notional * FEE_RATE);
  const tax = o.side === 'sell' ? r2(notional * SELL_TAX_RATE) : 0;
  const pos = acc.positions[o.ticker] ?? { qty: 0, avgCost: 0 };
  if (o.side === 'buy') {
    // 예약금에서 비율만큼 풀고 실제 비용을 뺀다
    const share = o.qty - o.filled > 0 ? qty / (o.qty - o.filled) : 1;
    const rel = o.reserved * share;
    o.reserved -= rel;
    acc.reserved = Math.max(0, acc.reserved - rel);
    acc.cash -= notional + fee;
    const newQty = pos.qty + qty;
    pos.avgCost = (pos.avgCost * pos.qty + notional + fee) / newQty;
    pos.qty = newQty;
  } else {
    acc.cash += notional - fee - tax;
    acc.realized += (price - pos.avgCost) * qty - fee - tax;
    pos.qty -= qty;
    if (pos.qty <= 0) pos.avgCost = 0;
  }
  acc.fees += fee;
  acc.taxes += tax;
  if (pos.qty > 0) acc.positions[o.ticker] = pos;
  else delete acc.positions[o.ticker];
  o.avgPrice = (o.avgPrice * o.filled + price * qty) / (o.filled + qty);
  o.filled += qty;
  if (o.filled >= o.qty) {
    o.status = 'filled';
    releaseReserve(acc, o);
  }
  const f: Fill = { id: `f${acc.nextId++}`, orderId: o.id, time, ticker: o.ticker, side: o.side, qty, price, fee, tax };
  acc.fills.unshift(f);
  if (acc.fills.length > 500) acc.fills.length = 500;
  return f;
}

/** 지금 호가창으로 체결 시도 (시장가는 잔량을 걷고, 지정가는 가격이 닿는 호가까지) */
function tryFill(acc: Account, o: Order, i: number, m: MarketContext, time: number): Fill[] {
  if (o.status !== 'open') return [];
  const q = m.quote(i);
  if (q.halted) return [];
  if (o.type === 'market' && m.session !== 'regular') return [];
  if (o.lastSlot === m.slot) return [];
  const book = m.book(i);
  const levels = o.side === 'buy' ? book.asks : book.bids;
  const fills: Fill[] = [];
  let remaining = o.qty - o.filled;
  let touched = false;
  for (const [px, avail] of levels) {
    if (remaining <= 0) break;
    if (o.type === 'limit') {
      if (o.side === 'buy' && px > o.limit! + 1e-9) break;
      if (o.side === 'sell' && px < o.limit! - 1e-9) break;
    }
    let qty = Math.min(remaining, avail);
    if (o.side === 'buy') {
      const afford = Math.floor((acc.cash - (acc.reserved - o.reserved)) / (px * (1 + FEE_RATE)));
      qty = Math.min(qty, afford);
      if (qty <= 0) {
        if (fills.length === 0 && o.filled === 0) {
          o.status = 'rejected';
          o.reason = '현금 부족';
          releaseReserve(acc, o);
        }
        break;
      }
    }
    fills.push(applyFill(acc, o, qty, px, time));
    remaining -= qty;
    touched = true;
  }
  if (touched) o.lastSlot = m.slot;
  return fills;
}

/** 한 틱 처리: 열린 주문을 이 틱 호가로 체결 */
export function processTick(acc: Account, m: MarketContext, tickTime: number): Fill[] {
  if (m.session === 'closed') return [];
  const out: Fill[] = [];
  for (const o of acc.orders) {
    if (o.status !== 'open' || o.activeFrom > tickTime) continue;
    if (!eligible(o, m.session, m.tradingDay)) continue;
    out.push(...tryFill(acc, o, TICKER_INDEX[o.ticker], m, tickTime));
  }
  return out;
}

/** 가벼운 모드: 5분봉 고가·저가로 지정가 체결 판정 */
export function processBarSummary(
  acc: Account,
  session: Session,
  tradingDay: string | null,
  barTime: number,
  barEnd: number,
  bars: { o: number; h: number; l: number; c: number }[],
  spread: (i: number, price: number) => [number, number],
): Fill[] {
  if (session === 'closed') return [];
  const out: Fill[] = [];
  for (const o of acc.orders) {
    if (o.status !== 'open' || o.activeFrom > barEnd) continue;
    if (!eligible(o, session, tradingDay)) continue;
    const i = TICKER_INDEX[o.ticker];
    const b = bars[i];
    if (o.type === 'market') {
      if (session !== 'regular') continue;
      const [bid, ask] = spread(i, b.o);
      out.push(...fillAll(acc, o, o.side === 'buy' ? ask : bid, barTime));
      continue;
    }
    const lim = o.limit!;
    if (o.side === 'buy') {
      const [, askO] = spread(i, b.o);
      const [, askL] = spread(i, b.l);
      if (askO <= lim) out.push(...fillAll(acc, o, askO, barTime));
      else if (askL <= lim) out.push(...fillAll(acc, o, lim, barTime));
    } else {
      const [bidO] = spread(i, b.o);
      const [bidH] = spread(i, b.h);
      if (bidO >= lim) out.push(...fillAll(acc, o, bidO, barTime));
      else if (bidH >= lim) out.push(...fillAll(acc, o, lim, barTime));
    }
  }
  return out;
}

function fillAll(acc: Account, o: Order, price: number, time: number): Fill[] {
  let qty = o.qty - o.filled;
  if (o.side === 'buy') qty = Math.min(qty, Math.floor((acc.cash - (acc.reserved - o.reserved)) / (price * (1 + FEE_RATE))));
  if (qty <= 0) return [];
  return [applyFill(acc, o, qty, price, time)];
}

/** 이 세션에서 체결 대상인 주문인가 */
function eligible(o: Order, session: Session, tradingDay: string | null): boolean {
  if (o.tif === 'DAY' && o.tradingDay && tradingDay && o.tradingDay < tradingDay) return false;
  if (o.tif === 'DAY' && session === 'night' && !o.night) return false;
  if (o.tif === 'DAY' && isDaySession(session) && o.night) return false;
  return true;
}

/**
 * 세션이 바뀔 때 주문 정리.
 * - 데이 세션이 시작되면 나이트 세션 DAY 주문 취소 (나스닥: 나이트 주문은 04:00에 취소)
 * - 나이트 세션이나 휴장에 들어서면 지난 거래일 데이 세션 DAY 주문 만료 (애프터마켓 종료)
 * nextTradingDay: 지금 거래일, 장이 닫혀 있으면 다음 거래일
 */
export function rollOrders(acc: Account, session: Session, nextTradingDay: string | null): Order[] {
  const out: Order[] = [];
  for (const o of acc.orders) {
    if (o.status !== 'open' || o.tif !== 'DAY') continue;
    let reason = '';
    if (o.night && isDaySession(session)) reason = '나이트 세션 종료(ET 04:00) 미체결 자동 취소';
    else if (!o.night && !isDaySession(session) && o.tradingDay !== null && nextTradingDay !== null && o.tradingDay < nextTradingDay) reason = '당일 주문 만료';
    if (!reason) continue;
    o.status = 'expired';
    o.reason = reason;
    releaseReserve(acc, o);
    out.push(o);
  }
  return out;
}

export function trimOrders(acc: Account): void {
  const open = acc.orders.filter((o) => o.status === 'open');
  const done = acc.orders.filter((o) => o.status !== 'open').slice(0, 200);
  acc.orders = [...open, ...done].sort((a, b) => b.createdAt - a.createdAt);
}

export function equity(acc: Account, priceOf: (ticker: string) => number): { equity: number; stock: number; unrealized: number } {
  let stock = 0;
  let unreal = 0;
  for (const [t, p] of Object.entries(acc.positions)) {
    const px = priceOf(t);
    stock += px * p.qty;
    unreal += (px - p.avgCost) * p.qty;
  }
  return { equity: acc.cash + stock, stock, unrealized: unreal };
}

export function exposureSummary(acc: Account, priceOf: (ticker: string) => number): { vib: number; uno: number } {
  // 보유 종목의 VIB·UNO 계수 가중합 (엔진 8장 성과 지표)
  let total = 0;
  let vib = 0;
  let uno = 0;
  const coef = { 생산: 0.8, 높음: -0.2, 중간: -0.1, 낮음: -0.03 } as const;
  for (const [t, p] of Object.entries(acc.positions)) {
    const c = COMPANIES[TICKER_INDEX[t]];
    const v = priceOf(t) * p.qty;
    total += v;
    vib += v * coef[c.vib];
    uno += v * coef[c.uno];
  }
  return total > 0 ? { vib: vib / total, uno: uno / total } : { vib: 0, uno: 0 };
}
