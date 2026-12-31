// 메인 스레드 ↔ 엔진 워커 메시지 형식
import type { PlaceRequest, Order, Fill } from '../engine/account';
import type { Book } from '../engine/book';
import type { AwaySummary, BriefEntry, ChartBar, ChartMarker, MapPeriod, NewsPage, NewsQuery, PeriodBase, Snapshot, Timeframe, TossChart, TossRange } from '../engine/engine';
import type { EarnIssue, NewsItem, Post } from '../engine/types';
import type { Brief } from '../engine/brief';
import type { MacroView } from '../engine/macro';
import type { BoardKey, FutChart, FutRange } from '../engine/engine';
import type { CostBoard } from '../engine/costBasis';
import type { EtfView } from '../engine/etf';
import type { InvestorBoard } from '../engine/investors';
import type { OptionBoard } from '../engine/optionBoard';
import type { FilingBoard, HoldersView, InstView } from '../engine/filings';

export interface InitOptions {
  seed?: number;
  /** 시계 보정 (ms). ?t= 로 특정 시각을 띄울 때 쓴다 */
  offset: number;
  reset: boolean;
  /** 저장하지 않는 임시 시장 */
  memory: boolean;
  /** PC 프로그램: 이 기기 저장소가 비어 있으면 이 저장 파일로 이어서 시작한다 */
  restore?: SaveFile;
}

export type Request =
  | { kind: 'place'; req: PlaceRequest }
  | { kind: 'cancel'; id: string }
  | { kind: 'chart'; target: string; tf: Timeframe }
  | { kind: 'tchart'; target: string; range: TossRange }
  | { kind: 'fchart'; key: BoardKey; range: FutRange }
  | { kind: 'book'; ticker: string }
  | { kind: 'options'; ticker: string }
  | { kind: 'periods' }
  | { kind: 'investors' }
  | { kind: 'costs'; ticker: string }
  | { kind: 'etf'; ticker: string }
  | { kind: 'issues'; ticker: string }
  | { kind: 'earnNews' }
  | { kind: 'filings' }
  | { kind: 'inst'; key: string }
  | { kind: 'holders'; ticker: string }
  | { kind: 'feed'; ticker: string | null; limit?: number }
  | { kind: 'brief'; day: string | null }
  | { kind: 'news'; query: NewsQuery }
  | { kind: 'macro' }
  | { kind: 'save' }
  | { kind: 'export' }
  | { kind: 'import'; data: SaveFile }
  | { kind: 'resetAccount' }
  | { kind: 'resetWorld' };

export type Response =
  | { kind: 'place'; order: Order; fills: Fill[] }
  | { kind: 'cancel'; ok: boolean }
  | { kind: 'chart'; bars: ChartBar[]; markers: ChartMarker[] }
  | { kind: 'tchart'; chart: TossChart }
  | { kind: 'fchart'; chart: FutChart }
  | { kind: 'book'; book: Book; price: number }
  | { kind: 'options'; board: OptionBoard | null }
  | { kind: 'periods'; board: Record<MapPeriod, PeriodBase> }
  | { kind: 'investors'; board: InvestorBoard | null }
  | { kind: 'costs'; board: CostBoard | null }
  | { kind: 'etf'; view: EtfView | null }
  | { kind: 'issues'; list: EarnIssue[] }
  | { kind: 'earnNews'; news: NewsItem[] }
  | { kind: 'filings'; board: FilingBoard }
  | { kind: 'inst'; view: InstView | null }
  | { kind: 'holders'; view: HoldersView | null }
  | { kind: 'feed'; news: NewsItem[]; posts: Post[] }
  | { kind: 'brief'; days: string[]; brief: Brief | null; list: BriefEntry[] }
  | { kind: 'news'; page: NewsPage }
  | { kind: 'macro'; view: MacroView }
  | { kind: 'save'; savedAt: number; stored: Stored }
  | { kind: 'export'; data: SaveFile }
  | { kind: 'ok' };

/** 저장 파일 (기기 옮길 때) */
export interface SaveFile {
  app: 'nacsq';
  exportedAt: number;
  entries: [string, unknown][];
}

export interface Stored {
  news: number;
  posts: number;
  since: number | null;
}

export type ToWorker = { type: 'init'; opts: InitOptions } | { type: 'req'; id: number; body: Request };

export type FromWorker =
  | { type: 'progress'; stage: string; p: number }
  | { type: 'ready'; seed: number; genesis: number; away: AwaySummary | null; news: NewsItem[]; posts: Post[]; snap: Snapshot }
  | { type: 'tick'; snap: Snapshot }
  | { type: 'saved'; savedAt: number; stored: Stored; persisted?: boolean }
  | { type: 'res'; id: number; body: Response }
  | { type: 'error'; message: string };
