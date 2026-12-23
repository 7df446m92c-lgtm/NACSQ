// 지구본 위 기업 위치. 지구 밖(달·화성·궤도) 기업은 궤도 위성으로 그린다.
import { ALL_COMPANIES, type Company } from '../../engine/data/companies';

export type Place = { kind: 'earth'; lat: number; lon: number; city: string } | { kind: 'orbit'; angle: number; ring: number; city: string };

// 세계관 도시 → 지구 좌표 (가공 도시는 세계관 설정에 맞춰 대략 놓았다)
const CITY: [string, number, number][] = [
  ['뉴욕', 40.7, -74],
  ['고담', 41.3, -72.6],
  ['나이트시티', 36.6, -121.9],
  ['로스앤젤레스', 34.05, -118.2],
  ['샌디에이고', 32.7, -117.2],
  ['애너하임', 33.8, -117.9],
  ['라쿤시티', 39.6, -89.6],
  ['디트로이트', 42.3, -83.0],
  ['미시간', 44.3, -85.6],
  ['뉴멕시코', 34.5, -106],
  ['그레인 벨트', 40.5, -98.5],
  ['캐피털 노트', 38.9, -77],
  ['실리콘 하이랜드', 37.4, -122.1],
  ['아틀란틱 회랑', 36.8, -76.0],
  ['태평양 하이포트', 21.3, -157.9],
  ['감독신탁', 47.6, -122.3],
  ['미드가르', 59.9, 10.7],
  ['상트페테르부르크', 59.9, 30.3],
  ['도쿄', 35.7, 139.7],
  ['기자', 29.98, 31.13],
  ['우토페아', 19.1, 72.9],
  ['다펑', 22.6, 114.1],
  ['외곽', -23.5, 133.0],
  ['타이베이', 25.0, 121.5],
  ['런던', 51.5, -0.1],
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

function placeOf(c: Company): Place {
  const home = c.home;
  const first = home.split(/[,·]/)[0];
  if (/달|화성|궤도|유로파/.test(first)) return { kind: 'orbit', angle: hash(c.ticker) * Math.PI * 2, ring: /화성|유로파/.test(first) ? 1 : 0, city: first.trim() };
  // 앞쪽 도시를 우선, 없으면 뒤쪽 도시
  for (const part of home.split(/[,·]/)) {
    const hit = CITY.find(([k]) => part.includes(k));
    if (hit) {
      // 같은 도시 기업이 겹치지 않게 살짝 흩뜨린다
      const j = hash(c.ticker + 'j');
      return { kind: 'earth', lat: hit[1] + (j - 0.5) * 4, lon: hit[2] + (hash(c.ticker + 'k') - 0.5) * 6, city: part.trim() };
    }
  }
  return { kind: 'earth', lat: (hash(c.ticker) - 0.5) * 100, lon: (hash(c.ticker + 'x') - 0.5) * 360, city: first.trim() };
}

export const PLACES: Place[] = ALL_COMPANIES.map(placeOf);
