// 가상 호가창 (엔진 8장). 매 틱 적정 체결가를 중심으로 매수·매도 각 10호가.
// 잔량은 유통주식에 비례하고 장외 세션(프리·애프터, 특히 나이트)에서는 얇아진다. 플레이어 주문은 가격을 움직이지 않는다.

import type { Session } from './calendar';
import type { StaticCtx } from './model';
import { hash32 } from './rng';

export const LEVELS = 10;

export function spreadOf(ctx: StaticCtx, i: number, price: number, session: Session): number {
  const mul = session === 'regular' ? 1 : session === 'night' ? 5 : 3;
  return Math.max(0.01, (price * ctx.spreadBps[i] * mul) / 1e4);
}

export function bidAsk(ctx: StaticCtx, i: number, price: number, session: Session): [number, number] {
  const half = spreadOf(ctx, i, price, session) / 2;
  let bid = Math.floor((price - half) * 100 + 1e-9) / 100;
  let ask = Math.ceil((price + half) * 100 - 1e-9) / 100;
  if (ask - bid < 0.0099) ask = Math.round((bid + 0.01) * 100) / 100;
  if (bid < 0.01) bid = 0.01;
  return [bid, ask];
}

export interface Book {
  bids: [number, number][];
  asks: [number, number][];
}

function noise(seed: number, bar: number, tick: number, i: number, k: number, side: number): number {
  return hash32(seed, bar, tick, i, k, side) / 4294967296;
}

export function bookAt(ctx: StaticCtx, seed: number, i: number, price: number, session: Session, bar: number, tick: number): Book {
  const [bid, ask] = bidAsk(ctx, i, price, session);
  const step = Math.max(0.01, Math.round(spreadOf(ctx, i, price, session) * 100) / 100);
  const thin = session === 'regular' ? 1 : session === 'night' ? 0.15 : 0.3;
  const base = ctx.levelQty[i] * thin;
  // 잔량은 10초 단위로 다시 차므로 같은 10초 안에서는 같은 모양
  const slot = Math.floor(tick / 10);
  const bids: [number, number][] = [];
  const asks: [number, number][] = [];
  for (let k = 0; k < LEVELS; k++) {
    const qb = Math.max(1, Math.round(base * (0.55 + 0.9 * noise(seed, bar, slot, i, k, 0)) * (1 + 0.12 * k)));
    const qa = Math.max(1, Math.round(base * (0.55 + 0.9 * noise(seed, bar, slot, i, k, 1)) * (1 + 0.12 * k)));
    bids.push([Math.max(0.01, Math.round((bid - step * k) * 100) / 100), qb]);
    asks.push([Math.round((ask + step * k) * 100) / 100, qa]);
  }
  return { bids, asks };
}
