// 세계 사건 목록. 새 사건은 파일을 쓰고 여기에 넣은 뒤 talk/arcTalk.ts에 커뮤니티 대본(@arc-이름)을 함께 쓴다.
import { etToUtc } from '../calendar';
import { CLONE } from './clone';
import { CORPWAR, MAKO, NULLSEC, RACCOON, RUBICON } from './crisis1';
import { LAPLACE, LV426, REPLICANT, RESONANCE, SKYNET, VOIDOUT } from './crisis2';
import { parseScript, type Script } from './dsl';
import type { WorldArc } from './types';
import { WAKANDA } from './wakanda';

export const WORLD_ARCS: readonly WorldArc[] = [CLONE, NULLSEC, MAKO, RACCOON, RUBICON, CORPWAR, LAPLACE, LV426, SKYNET, RESONANCE, VOIDOUT, REPLICANT, WAKANDA];
export const ARC_OF: Readonly<Record<string, WorldArc>> = Object.fromEntries(WORLD_ARCS.map((a) => [a.key, a]));
export const SCRIPTS: Readonly<Record<string, Script>> = Object.fromEntries(WORLD_ARCS.map((a) => [a.key, parseScript(a.script)]));

/** 새 세계 사건이 시작되는 시각 (한국 2027-01-04 00시). 그 전 기사와 시세는 그대로 둔다 */
export const ARC_FROM = etToUtc({ y: 2027, m: 1, d: 3 }, 10 * 60);

export type { ArcAct, ArcImpact, WorldArc } from './types';
export type { Drift } from './dsl';
