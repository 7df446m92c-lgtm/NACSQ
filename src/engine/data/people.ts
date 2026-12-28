// 회사 임원 이름. 원작에 나오는 대표·창업자는 그대로 두고, 기사에 드나드는 그 아래 임원만 새로 짓는다.
// 한 번 정해진 이름은 상태(execs)에 남아, 새로 온 사람이 나중에 다시 기사에 나와도 같은 이름이다.
import { listingOf } from '../listings';
import type { NamePool } from '../listings/types';
import { Rng, strKey } from '../rng';
import type { MarketState } from '../types';

export const ROLES = ['최고재무책임자', '최고운영책임자', '최고기술책임자', '최고전략책임자', '최고법무책임자'];

interface Pool {
  first: string[];
  last: string[];
}

const COMMON: Pool = {
  first: ['그레이스', '하워드', '마틴', '이본', '클라라', '더글러스', '셀리나', '어거스트', '마고', '랜들', '테사', '오언', '비비안', '콜린', '프리다', '레너드', '노라', '줄리안', '이네스', '패트릭', '소피아', '게일', '로만', '에스터', '데클런', '미리암', '앨런', '조앤', '펠릭스', '카밀라'],
  last: ['홀트', '켈러', '브랜트', '애시다운', '모로', '린드크비스트', '하퍼', '델라크루즈', '웨스턴', '오코너', '바레토', '핀치', '슈미트', '라르센', '그리핀', '메이필드', '노박', '셰퍼드', '콜먼', '드러먼드', '페이스', '윈슬로', '카스텔', '버넷', '헤일', '산토스', '로웰', '뷰캐넌', '티보', '워드'],
};
const LOCAL: Record<string, Pool> = {
  ARSK: { first: ['켄지', '유리코', '다이스케', '아야메', '히로시', '나오미', '신이치', '레이코'], last: ['모리시타', '구로카와', '하시모토', '니시무라', '다케우치', '이와사키', '오노데라', '시라이시'] },
  KANG: { first: ['즈하오', '리화', '밍위안', '쉐메이', '젠궈', '샤오팅', '원빈', '자이'], last: ['린', '저우', '쑨', '허', '궈', '탕', '정', '루'] },
  VSKA: { first: ['드미트리', '옐레나', '세르게이', '이리나', '아르툠', '나탈리야', '빅토르', '올가'], last: ['오를로프', '벨로프', '소콜로프', '그로모프', '자이체프', '코즐로프', '레베데프', '모로조프'] },
  SCHO: { first: ['도윤', '서연', '정훈', '미경', '태준', '은주', '상우', '지현'], last: ['박', '이', '최', '정', '윤', '한', '오', '서'] },
  VISK: { first: ['아룬', '프리야', '비크람', '라디카', '산제이', '미라', '데브', '카비타'], last: ['라오', '메타', '이예르', '샤르마', '나이르', '데사이', '카푸르', '보세'] },
};

/** 신규 상장사의 이름 짓는 방식 (listings/) */
const REGION: Record<NamePool, string> = { jp: 'ARSK', ru: 'VSKA', ko: 'SCHO' };
const poolKey = (ticker: string): string => {
  const n = listingOf(ticker)?.names;
  return n ? REGION[n] : ticker;
};

export function makeName(ticker: string, rng: Rng, not: string[] = []): string {
  const key = poolKey(ticker);
  for (;;) {
    // 새로 오는 사람은 다른 지역 출신일 수도 있다
    const p = LOCAL[key] && rng.chance(0.7) ? LOCAL[key] : COMMON;
    const [f, l] = [rng.pick(p.first), rng.pick(p.last)];
    const name = (key === 'KANG' || key === 'SCHO') && p !== COMMON ? `${l}${f}` : key === 'ARSK' && p !== COMMON ? `${l} ${f}` : `${f} ${l}`;
    if (!not.includes(name)) return name;
  }
}

/** 지금 그 자리에 있는 임원 */
export function execOf(state: MarketState, ticker: string, role: string): string {
  const k = `${ticker}|${role}`;
  return state.execs?.[k] ?? makeName(ticker, Rng.of(state.seed, strKey(k)));
}
