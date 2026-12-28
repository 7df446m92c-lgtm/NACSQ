// NACSQ로 상장사를 옮겨 오는 다른 거래소. 거래소 하나가 여러 회사를 묶음(차수)으로 나눠 넘긴다.
// 회사별 이전 날짜는 각 회사의 listDay가 정한다 (listings/move.ts).
export interface Venue {
  key: string;
  /** 거래소 이름과 줄임말 */
  name: string;
  short: string;
  /** 통합 합의와 이전 명단이 공개되는 때 (뉴욕 날짜, 분) */
  deal: string;
  dealMin: number;
  /** 합의 기사 제목에서 회사 수 앞까지 */
  headline: string;
  /** 합의 기사 본문. 회사 수와 날짜는 ipo.ts가 붙인다 */
  body: string;
  /** 신규상장 화면에 보여 주는 설명 */
  about: string;
}

export const VENUES: Record<string, Venue> = {
  NCSE: {
    key: 'NCSE',
    name: '나이트시티 증권거래소',
    short: 'NCSE',
    deal: '2026-12-30',
    dealMin: 17 * 60,
    headline: 'NACSQ, 새해맞이 통합 발표… 나이트시티 증권거래소',
    body: 'NACSQ와 나이트시티 증권거래소(NCSE)가 새해를 앞두고 상장 부문을 합친다고 발표했다. 두 거래소는 이번 통합을 새해 첫 공동 사업으로 정하고, 신년 기념행사에서 옮겨 오는 회사를 차례로 소개한다. NCSE는 RE15년 나이트시티 신용경색 뒤로 거래가 줄어 독자 운영이 어려웠다.',
    about: '새해를 맞아 NACSQ와 통합해요. 사이버웨어, 에너지, 미디어 기업이 모여 있던 거래소예요. RE15년 나이트시티 신용경색 뒤로 거래가 줄어 상장사를 NACSQ로 넘기기로 했어요.',
  },
};
