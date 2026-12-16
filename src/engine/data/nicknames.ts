// 커뮤니티·기사에서 부르는 회사 약칭. 긴 이름을 매번 풀네임으로 부르면 어색해서
// 실제 투자자들이 부르는 식으로 줄인다 (리소스 디벨롭먼트 어드미니스트레이션 → RDA, 웨인 엔터프라이즈 → 웨인).
// 첫 칸은 기사에서도 쓰는 대표 약칭, 나머지는 커뮤니티 은어.

export const NICKS: Record<string, string[]> = {
  STRK: ['스타크', '스타크', '토니네'],
  WYLT: ['웨이랜드', '유타니', '웨유'],
  KUAT: ['쿠앗', '쿠앗'],
  ARSK: ['아라사카', '아라'],
  RDA: ['RDA', 'RDA', '알디에이'],
  BRAY: ['브레이', '클로비스'],
  ANHM: ['애너하임', '애너'],
  MLTC: ['밀리테크', '밀텍'],
  UMBR: ['엄브렐러', '엄브', '우산'],
  SHRA: ['신라', '신라전력'],
  CYDY: ['사이버다인', '다인', '스카이넷'],
  WAYN: ['웨인', '웨인'],
  TYRL: ['타이렐', '타이렐'],
  LUCH: ['루청', '루청'],
  BIOT: ['바이오테크', '바테'],
  ARQB: ['아르카부스', '아르카'],
  ORCA: ['오르카', '오르카'],
  BALM: ['발람', '발람'],
  VISK: ['비슈카르', '비슈'],
  OMNC: ['옴니카', '옴닉'],
  BRGS: ['브리지스', '브리지'],
  KANG: ['캉타오', '캉'],
  DPHI: ['델파이', '델파이'],
  VSKA: ['볼스카야', '볼스'],
  OSCP: ['오스코프', '오스코프'],
  BLKM: ['블랙메사', '메사'],
  TRAT: ['트라우마팀', '트팀'],
  APTS: ['애퍼처', '애퍼처'],
  INGT: ['인젠', '인젠'],
  HELX: ['헬릭스', '헬릭스'],
};

/** 대표 약칭. 표에 없는 신규 상장사는 첫 단어(짧으면 이름 그대로) */
export function shortName(ticker: string, fullName: string): string {
  const n = NICKS[ticker];
  if (n) return n[0];
  if (fullName.length <= 6) return fullName;
  const first = fullName.split(' ')[0];
  return first.length >= 2 ? first : ticker;
}

/** 커뮤니티용: 약칭 중 하나, 가끔 티커 그대로 */
export function slangName(ticker: string, fullName: string, r: number): string {
  const n = NICKS[ticker];
  if (r < 0.25) return ticker;
  if (!n) return shortName(ticker, fullName);
  return n[Math.floor(((r - 0.25) / 0.75) * n.length) % n.length];
}
