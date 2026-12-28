// 사이버펑크 세계관에서 온 회사들. 오래된 회사는 나이트시티 증권거래소에서 옮겨 오고(이전 상장), 델라메인만 새로 공모한다.
import { move } from '../move';
import type { ListingSpec } from '../types';
import { ARMS } from './arms';
import { CITY } from './city';
import { DLMN } from './dlmn';
import { ENERGY } from './energy';
import { TECH } from './tech';

export const NIGHT_CITY: ListingSpec[] = [...[...ENERGY, ...TECH, ...ARMS, ...CITY].map(move), DLMN];
