// 커뮤니티·기사에서 부르는 회사 약칭. 회사마다 하나만 쓴다 (사용자 규칙, 2026-12-16):
// - 이미 짧은 이름은 그대로 (밀리테크, 블랙메사). 밀텍 같은 은어는 쓰지 않는다
// - 뒤의 일반명사(인더스트리·인터스텔라·엔터프라이즈·코퍼레이션…)는 뗀다 (루청 인터스텔라 → 루청, 웨인 엔터프라이즈 → 웨인)
// - 고유명사가 둘이면 뒤쪽 (웨이랜드 유타니 → 유타니, 클로비스 브레이 → 브레이)
// - 머리글자로 통하는 곳은 머리글자 (리소스 디벨롭먼트 어드미니스트레이션 → RDA, 인터내셔널 제네틱 테크놀로지스 → 인젠)
import { listingTable } from '../listings';

export const NICKS: Record<string, string> = {
  STRK: '스타크',
  WYLT: '유타니',
  KUAT: '쿠앗',
  ARSK: '아라사카',
  RDA: 'RDA',
  BRAY: '브레이',
  ANHM: '애너하임',
  MLTC: '밀리테크',
  UMBR: '엄브렐러',
  SHRA: '신라',
  CYDY: '사이버다인',
  WAYN: '웨인',
  TYRL: '타이렐',
  LUCH: '루청',
  BIOT: '바이오테크니카',
  ARQB: '아르카부스',
  ORCA: '오르카',
  BALM: '발람',
  VISK: '비슈카르',
  OMNC: '옴니카',
  BRGS: '브리지스',
  KANG: '캉타오',
  DPHI: '델파이',
  VSKA: '볼스카야',
  OSCP: '오스코프',
  BLKM: '블랙메사',
  TRAT: '트라우마팀',
  APTS: '애퍼처',
  INGT: '인젠',
  HELX: '헬릭스',
  // 신규 상장사 (listings/)
  ...listingTable((l) => l.nick),
};

/** 대표 약칭. 표에 없는 신규 상장사는 첫 단어(짧으면 이름 그대로) */
export function shortName(ticker: string, fullName: string): string {
  const n = NICKS[ticker];
  if (n) return n;
  if (fullName.length <= 6) return fullName;
  const first = fullName.split(' ')[0];
  return first.length >= 2 ? first : ticker;
}

/** 커뮤니티용: 약칭, 가끔 티커 그대로 */
export function slangName(ticker: string, fullName: string, r: number): string {
  return r < 0.25 ? ticker : shortName(ticker, fullName);
}
