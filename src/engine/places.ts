// 세계 사건(sideArcs)으로 닫히거나 사라지는 곳. 그곳이 나오는 회사·사회·읽을거리 기사를 사건 진행에 맞춰 뺀다.
// 세계 사건 기사(category 'arc')는 대상이 아니다. 사건이 없는 세계에서는 아무것도 빼지 않는다.
import { DAY } from './calendar';
import type { MarketState } from './types';

interface ArcView {
  stage: string;
  stageEnd: number;
  history: { branch: string }[];
}
interface Place {
  arc: string;
  name: RegExp;
  /** 이 결말로 끝났을 때만 사라진다. 없으면 사건이 터지는 순간부터 다시 나오지 않는다 */
  branch?: string;
}

const PLACES: readonly Place[] = [
  { arc: 'raccoon', name: /라쿤|아크레이/ },
  { arc: 'voidout', name: /미들 노트 시티/ },
  { arc: 'mako', name: /미드가르|마황로/, branch: 'lifestream' },
  { arc: 'corpwar', name: /아라사카 타워/, branch: 'tower' },
];
/** 사건이 가까워졌을 때만 나오는 기사: 라쿤시티 격리 병동은 터지기 전 석 달 */
const OMENS: readonly { arc: string; name: RegExp; before: number }[] = [{ arc: 'raccoon', name: /라쿤시티 격리 병동/, before: 90 * DAY }];

const arcOf = (state: MarketState, key: string) => (state.sideArcs as Record<string, ArcView | undefined> | undefined)?.[key];
const gone = (p: Place, a: ArcView | undefined): boolean =>
  !!a && (p.branch ? a.history.some((x) => x.branch === p.branch) : a.history.length > 0 || (a.stage !== '휴면' && a.stage !== '전조'));

/** 이 글에 나오는 곳이 t 시각에 아직 있는가 */
export function placeStands(state: MarketState, text: string, t: number): boolean {
  if (PLACES.some((p) => p.name.test(text) && gone(p, arcOf(state, p.arc)))) return false;
  return OMENS.every((o) => {
    if (!o.name.test(text)) return true;
    const a = arcOf(state, o.arc);
    return a?.stage === '전조' && t >= a.stageEnd - o.before;
  });
}
