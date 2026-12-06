/// <reference lib="webworker" />
// 엔진은 화면과 따로 워커에서 돈다. 1초마다 틱을 계산해 스냅샷을 보낸다.
import { Engine } from '../engine/engine';
import { IdbKV, MemoryKV, type KV } from '../engine/persist';
import { TICKER_INDEX } from '../engine/data/companies';
import type { FromWorker, InitOptions, Request, Response, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

let engine: Engine | null = null;
let kv: KV | null = null;
let offset = 0;
let opts: InitOptions | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let lastSave = 0;

const now = () => Date.now() + offset;
const post = (m: FromWorker) => self.postMessage(m);

async function start(o: InitOptions) {
  opts = o;
  offset = o.offset;
  kv = o.memory ? new MemoryKV() : new IdbKV();
  if (o.reset) await kv.clear();
  post({ type: 'progress', stage: '과거 차트와 시장 상태를 불러오는 중', p: 0 });
  engine = await Engine.open(kv, {
    now: now(),
    seed: o.seed,
    onProgress: (p) => post({ type: 'progress', stage: '꺼져 있던 동안의 시장을 따라잡는 중', p }),
  });
  const snap = engine.tick(now());
  post({ type: 'ready', seed: engine.meta.seed, genesis: engine.meta.genesis, away: engine.away, news: engine.news.slice(0, 150), posts: engine.posts.slice(0, 150), snap });
  engine.away = null;
  lastSave = Date.now();
  if (timer) clearInterval(timer);
  timer = setInterval(loop, 1000);
}

function loop() {
  if (!engine) return;
  try {
    const snap = engine.tick(now());
    post({ type: 'tick', snap });
    if (engine.needsSave() && Date.now() - lastSave > 30_000) {
      lastSave = Date.now();
      void engine.save();
    }
  } catch (e) {
    post({ type: 'error', message: String((e as Error)?.stack ?? e) });
  }
}

async function handle(body: Request): Promise<Response> {
  const e = engine!;
  const t = now();
  switch (body.kind) {
    case 'place': {
      const r = e.place(body.req, t);
      void e.saveAccount();
      return { kind: 'place', order: r.order, fills: r.fills };
    }
    case 'cancel': {
      const ok = e.cancel(body.id);
      void e.saveAccount();
      return { kind: 'cancel', ok };
    }
    case 'chart': {
      const r = e.chart(body.target, body.tf, t);
      return { kind: 'chart', bars: r.bars, markers: r.markers };
    }
    case 'book':
      return { kind: 'book', book: e.book(body.ticker, t), price: e.priceOf(TICKER_INDEX[body.ticker], t) };
    case 'resetAccount':
      e.resetAccount(t);
      await e.saveAccount();
      return { kind: 'ok' };
    case 'resetWorld':
      if (timer) clearInterval(timer);
      engine = null;
      await kv!.clear();
      await start({ ...opts!, reset: false });
      return { kind: 'ok' };
  }
}

self.onmessage = async (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  try {
    if (m.type === 'init') await start(m.opts);
    else if (m.type === 'req') {
      if (!engine) throw new Error('엔진이 아직 준비되지 않았습니다');
      post({ type: 'res', id: m.id, body: await handle(m.body) });
    }
  } catch (e) {
    post({ type: 'error', message: String((e as Error)?.stack ?? e) });
  }
};

// 탭을 닫기 직전 저장은 메인 스레드가 알려 줄 수 없으니, 주기 저장(30초)과 주문 직후 저장에 맡긴다.
