// 시세가 있는 원자재 (원유·비브라늄·언옵테늄). 화면마다 같은 이름·시세·이동 경로를 쓴다.
import type { FutKey } from '../engine/futures';
import type { Snapshot } from '../engine/engine';

export type CommodityKey = 'CL' | 'VIB' | 'UNO';

export interface Commodity {
  key: CommodityKey;
  name: string;
  /** 메인 화면 선물 칸에서 보여 줄 차트 */
  fut: FutKey;
  /** 검색할 때 알아듣는 다른 이름 */
  aliases: string[];
  /** 커뮤니티 글에서 이 원자재 이야기를 찾는 말 */
  talk: RegExp;
  color: string;
}

export const COMMODITIES: Commodity[] = [
  { key: 'CL', name: '원유', fut: 'CL', aliases: ['유가', '기름', '경질유', 'oil', 'wti'], talk: /원유|유가|기름값|산유|정유|비축유|유조선|유전|감산|증산/, color: '#6b7684' },
  { key: 'VIB', name: '비브라늄', fut: 'VB', aliases: ['vb', 'vibranium'], talk: /비브라늄|\bVIB\b/i, color: '#8b5cf6' },
  { key: 'UNO', name: '언옵테늄', fut: 'UN', aliases: ['un', 'unobtanium'], talk: /언옵테늄|\bUNO\b/i, color: '#21b8d6' },
];

const BY_KEY = new Map<string, Commodity>(COMMODITIES.map((c) => [c.key, c]));
export const commodityOf = (key: string): Commodity | undefined => BY_KEY.get(key);

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** 검색어와 맞는 원자재 (앞부분만 쳐도 된다. '원자재'면 전부) */
export function findCommodities(q: string): Commodity[] {
  const s = norm(q);
  if (!s) return [];
  return COMMODITIES.filter((c) => '원자재'.startsWith(s) || c.name.includes(s) || c.key.toLowerCase().startsWith(s) || c.aliases.some((a) => a.startsWith(s)));
}

/** 지금 시세. 원유는 선물, 비브라늄·언옵테늄은 현물 */
export function commodityQuote(snap: Snapshot, key: CommodityKey): { price: number; chgPct: number } | null {
  if (key === 'VIB') return snap.vib;
  if (key === 'UNO') return snap.uno;
  return snap.fut?.list.find((f) => f.key === key) ?? null;
}

/** 원자재별 오늘 등락 (카이랄 네트워크 노드용) */
export function commodityMoves(snap: Snapshot): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of COMMODITIES) {
    const q = commodityQuote(snap, c.key);
    if (q) out[c.key] = q.chgPct;
  }
  return out;
}

// ── 선물 칸으로 이동 ──
let pending: FutKey | null = null;

/** 메인 화면 선물 칸이 처음 뜰 때, 다른 화면에서 고르고 온 것이 있으면 가져간다 */
export function takePendingFut(): FutKey | null {
  const k = pending;
  pending = null;
  return k;
}

/** 선물 칸을 골라 보여 준다. 다른 화면에 있으면 메인으로 간 뒤에 */
export function openFutures(key: FutKey) {
  if (document.getElementById('fut')) {
    window.dispatchEvent(new CustomEvent('nacsq:fut', { detail: key }));
    document.getElementById('fut')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  pending = key;
  location.hash = '#/';
}
export const openCommodity = (key: CommodityKey) => openFutures(commodityOf(key)!.fut);
