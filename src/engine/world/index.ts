// 세계 사건 목록. 새 사건은 파일을 쓰고 여기에 넣은 뒤 talk/arcTalk.ts에 커뮤니티 대본(@arc-이름)을 함께 쓴다.
import { etToUtc } from '../calendar';
import { BOOM } from './boom';
import { CLONE } from './clone';
import { HOUSING, REBUILD } from './crash';
import { BUST, IMMORTAL } from './immortal';
import { ECHOES } from './saga';
import { CORPWAR, MAKO, NULLSEC, RACCOON, RUBICON } from './crisis1';
import { LAPLACE, LV426, REPLICANT, RESONANCE, SKYNET, VOIDOUT } from './crisis2';
import { parseScript, type Script } from './dsl';
import type { WorldArc } from './types';
import { WAKANDA } from './wakanda';

/** 연대기 순서(saga.ts). 위기 사건은 이 순서대로 하나씩 터지고, after가 있는 사건은 그 사건 뒤에 온다 */
export const WORLD_ARCS: readonly WorldArc[] = [CLONE, NULLSEC, BOOM, MAKO, REBUILD, RUBICON, RACCOON, HOUSING, CORPWAR, IMMORTAL, LAPLACE, LV426, BUST, SKYNET, RESONANCE, VOIDOUT, REPLICANT, WAKANDA];
export const ARC_OF: Readonly<Record<string, WorldArc>> = Object.fromEntries(WORLD_ARCS.map((a) => [a.key, a]));
export const SCRIPTS: Readonly<Record<string, Script>> = Object.fromEntries(WORLD_ARCS.map((a) => [a.key, parseScript(a.script + (ECHOES[a.key] ?? ''))]));

/** 새 세계 사건이 시작되는 시각 (한국 2027-01-06 00시). 그 전 기사와 시세는 그대로 둔다 */
export const ARC_FROM = etToUtc({ y: 2027, m: 1, d: 5 }, 10 * 60);

export type { ArcAct, ArcImpact, WorldArc } from './types';
export type { Drift } from './dsl';
