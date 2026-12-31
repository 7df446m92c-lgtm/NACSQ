/// <reference lib="webworker" />
// 엔진은 화면과 따로 워커에서 돈다. 1초마다 틱을 계산해 스냅샷을 보낸다.
import { Engine, WORLD, type Meta } from '../engine/engine';
import { IdbKV, MemoryKV, type KV } from '../engine/persist';
import { TICKER_INDEX } from '../engine/data/companies';
import type { FromWorker, InitOptions, Request, Response, SaveFile, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

let engine: Engine | null = null;
let kv: KV | null = null;
let offset = 0;
let opts: InitOptions | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let lastSave = 0;

const now = () => Date.now() + offset;

/** 지금 공용 세계의 저장 파일인지 */
function isSharedSave(f: SaveFile): boolean {
  const meta = f.entries?.find(([k]) => k === 'meta')?.[1] as Meta | undefined;
  return !!meta && meta.world === WORLD.version && meta.seed === WORLD.seed;
}
const post = (m: FromWorker) => self.postMessage(m);

async function start(o: InitOptions) {
  opts = o;
  offset = o.offset;
  kv = o.memory ? new MemoryKV() : new IdbKV();
  if (o.reset) await kv.clear();
  // PC 프로그램: 앱 저장소가 비었는데 PC에 저장 파일이 있으면 그걸로 이어서 시작 (재설치·다른 PC로 옮긴 경우)
  if (o.restore && !(await kv.get('meta')) && isSharedSave(o.restore)) for (const [k, v] of o.restore.entries) await kv.set(k, v);
  post({ type: 'progress', stage: '과거 차트와 시장 상태를 불러오는 중', p: 0 });
  engine = await Engine.open(kv, {
    now: now(),
    seed: o.seed,
    onProgress: (p) => post({ type: 'progress', stage: '꺼져 있던 동안의 시장을 따라잡는 중', p }),
  });
  const snap = engine.tick(now());
  post({ type: 'ready', seed: engine.meta.seed, genesis: engine.meta.genesis, away: engine.away, news: engine.news.slice(0, 400), posts: engine.posts.slice(0, 400), snap });
  engine.away = null;
  lastSave = Date.now();
  post({ type: 'saved', savedAt: lastSave, stored: engine.storedCounts() });
  if (timer) clearInterval(timer);
  timer = setInterval(loop, 1000);
}

function loop() {
  if (!engine) return;
  try {
    const snap = engine.tick(now());
    post({ type: 'tick', snap });
    if (engine.needsSave() && Date.now() - lastSave > 30_000) void saveNow();
  } catch (e) {
    post({ type: 'error', message: String((e as Error)?.stack ?? e) });
  }
}

async function saveNow(): Promise<number> {
  if (!engine) return lastSave;
  lastSave = Date.now();
  await engine.save();
  post({ type: 'saved', savedAt: lastSave, stored: engine.storedCounts() });
  return lastSave;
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
    case 'tchart':
      return { kind: 'tchart', chart: e.tossChart(body.target, body.range, t) };
    case 'fchart':
      return { kind: 'fchart', chart: body.key === 'INDEX' || body.key === 'NVX' ? e.indexChart(body.key, body.range, t) : e.futChart(body.key, body.range, t) };
    case 'book':
      return { kind: 'book', book: e.book(body.ticker, t), price: e.priceOf(TICKER_INDEX[body.ticker], t) };
    case 'options':
      return { kind: 'options', board: e.optionBoard(body.ticker, t) };
    case 'periods':
      return { kind: 'periods', board: e.periodBases(t) };
    case 'investors':
      return { kind: 'investors', board: e.investors(t) };
    case 'costs':
      return { kind: 'costs', board: e.costs(body.ticker, t) };
    case 'etf':
      return { kind: 'etf', view: e.etfView(body.ticker, t) };
    case 'issues':
      return { kind: 'issues', list: e.pendingIssues(body.ticker, t) };
    case 'earnNews':
      return { kind: 'earnNews', news: e.earnNews() };
    case 'filings':
      return { kind: 'filings', board: e.filings(t) };
    case 'inst':
      return { kind: 'inst', view: e.institution(body.key, t) };
    case 'holders':
      return { kind: 'holders', view: e.holders(body.ticker, t) };
    case 'feed': {
      const r = e.feed(body.ticker, body.limit);
      return { kind: 'feed', news: r.news, posts: r.posts };
    }
    case 'brief': {
      const r = e.brief(body.day, t);
      return { kind: 'brief', days: r.days, brief: r.brief, list: r.list };
    }
    case 'news':
      return { kind: 'news', page: e.newsPage(body.query, t) };
    case 'macro':
      return { kind: 'macro', view: e.macro(t) };
    case 'save': {
      const savedAt = await saveNow();
      return { kind: 'save', savedAt, stored: e.storedCounts() };
    }
    case 'export': {
      await saveNow();
      return { kind: 'export', data: { app: 'nacsq', exportedAt: Date.now(), entries: await kv!.entries() } };
    }
    case 'import': {
      if (body.data?.app !== 'nacsq' || !Array.isArray(body.data.entries) || !body.data.entries.some(([k]) => k === 'meta')) throw new Error('NACSQ 저장 파일이 아니에요');
      if (!isSharedSave(body.data)) throw new Error('공용 세계 이전에 만든 저장 파일이라 불러올 수 없어요');
      if (timer) clearInterval(timer);
      engine = null;
      await kv!.clear();
      for (const [k, v] of body.data.entries) await kv!.set(k, v);
      await start({ ...opts!, reset: false, seed: undefined, restore: undefined });
      return { kind: 'ok' };
    }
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

// 주기 저장(바뀐 게 있으면 30초마다)에 더해, 화면이 숨겨지거나 닫힐 때 메인 스레드가 'save'를 보낸다.
