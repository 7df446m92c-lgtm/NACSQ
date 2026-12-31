// 상장 일정. 첫 거래일 하나만 정하면 앞뒤 일정이 모두 나온다 (난수 없음).
//
// 실제 미국 절차에서 가져온 간격:
//  - 비공개로 초안을 내고 심사를 받다가, 로드쇼 15일 전까지 증권신고서(S-1)를 공개한다
//  - 공모가 희망 범위를 넣은 정정 신고서를 내면서 로드쇼를 시작한다 (약 1~2주)
//  - 신고서 효력이 생긴 날 저녁에 공모가를 정하고, 다음 날 거래를 시작한다
//  - 첫날은 개장과 함께가 아니라 호가를 먼저 모으고(최소 10분), 주관사가 준비되면 한 번에 체결해 첫 가격을 만든다
//  - 대금 납입은 다음 거래일, 초과배정 옵션 30일, 주관사 보고서 금지 25일, 보호예수 180일
import { DAY, addDays, etToUtc, isTradingDay, parseYmd, type YMD } from '../calendar';
import { strKey } from '../rng';
import type { IpoStage, ListingSpec } from './types';
import { VENUES } from './venues';

export const STAGES: IpoStage[] = ['draft', 's1', 'review', 'road', 'range', 'effective', 'price', 'quote', 'cross', 'close', 'green', 'quiet', 'unlock'];

/** 이전 상장 단계. 실제로 뉴욕증권거래소와 나스닥 사이를 옮길 때의 순서다 */
export const MOVE_STAGES: IpoStage[] = ['deal', 'notice', 'approve', 'last', 'cross'];
export const stagesOf = (l: ListingSpec): IpoStage[] => (l.transfer ? MOVE_STAGES : STAGES);

export const STAGE_INFO: Record<IpoStage, { name: string; real: string }> = {
  deal: { name: '거래소 통합 합의', real: '두 거래소가 상장 부문을 합치기로 하고, 옮길 회사 명단과 날짜를 함께 공개해요.' },
  notice: { name: '이전 결정 공시', real: '회사 이사회가 옮기기로 정하고 옛 거래소에 상장 폐지를 신청해요. 옮기기 열흘 전까지는 알려야 해요.' },
  approve: { name: '이전 상장 승인', real: 'NACSQ가 상장 요건을 확인하고 등록 신고서를 받아요. 이미 상장사라서 공모나 로드쇼는 없어요.' },
  last: { name: '옛 거래소 마지막 거래', real: '이날 종가가 다음 날 NACSQ 첫 거래의 기준가예요. 갖고 있던 주식은 그대로 옮겨 가요.' },
  draft: { name: '비공개 제출 공개', real: '증권거래위원회(NSEC)에 초안을 비공개로 먼저 내고 심사를 받아요. 회사는 이 사실만 짧게 알려요.' },
  s1: { name: '증권신고서(S-1) 공개', real: '사업, 재무, 위험 요인을 모두 공개해요. 로드쇼를 시작하기 15일 전까지는 공개해야 해요.' },
  review: { name: '정정 신고서 제출', real: 'NSEC가 보낸 질문에 답하고 고친 신고서를 다시 내요. 보통 여러 번 주고받아요.' },
  road: { name: '희망 범위 공개 · 로드쇼', real: '공모가 희망 범위를 정하고, 경영진이 기관 투자자를 만나 회사를 설명해요. 거래소 상장 승인도 이때 나와요.' },
  range: { name: '희망 범위 조정', real: '주문이 얼마나 들어왔는지 보고 범위를 올리거나 내려요. 그대로 둘 때도 많아요.' },
  effective: { name: '신고서 효력 발생', real: 'NSEC가 신고서 효력을 선언해야 주식을 팔 수 있어요.' },
  price: { name: '공모가 확정', real: '거래 전날 저녁, 회사와 주관사가 공모가를 정하고 기관에 주식을 나눠요.' },
  quote: { name: '호가 접수', real: '첫날은 개장하자마자 거래되지 않아요. 주문을 모으면서 예상 체결가를 계속 보여 줘요.' },
  cross: { name: '첫 거래', real: '모인 주문을 한 가격에 한꺼번에 체결해요. 이 가격이 시초가예요.' },
  close: { name: '공모 마감 · 대금 납입', real: '투자자가 돈을 내고 주식을 받아요. 회사에 공모 자금이 들어와요.' },
  green: { name: '초과배정 옵션 결과', real: '주관사는 공모 물량의 15%까지 더 팔 수 있어요. 가격이 공모가 아래면 시장에서 되사서 채워요.' },
  quiet: { name: '주관사 분석 시작', real: '주관사는 상장 뒤 25일 동안 분석 보고서를 낼 수 없어요.' },
  unlock: { name: '보호예수 해제', real: '임직원과 초기 투자자는 상장 뒤 180일 동안 주식을 팔 수 없어요.' },
};

/** n거래일 뒤 (음수면 앞) */
export function tradingDayFrom(d: YMD, n: number): YMD {
  let cur = d;
  const step = n < 0 ? -1 : 1;
  for (let left = Math.abs(n); left > 0; ) {
    cur = addDays(cur, step);
    if (isTradingDay(cur)) left--;
  }
  return cur;
}
const onOrAfter = (d: YMD): YMD => (isTradingDay(d) ? d : tradingDayFrom(d, 1));

export type IpoTimes = Record<IpoStage, number>;

const cache = new Map<string, IpoTimes>();

/** 단계별 시각 (UTC ms). 모두 5분 단위라 바 시작과 겹친다 */
export function ipoTimes(l: ListingSpec): IpoTimes {
  const key = `${l.company.ticker}|${l.listDay}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const day = parseYmd(l.listDay);
  if (!isTradingDay(day)) throw new Error(`${l.company.ticker}: 상장일 ${l.listDay}은 휴장일이다`);
  if (l.transfer) {
    const t = moveTimes(l, day);
    cache.set(key, t);
    return t;
  }
  const road = tradingDayFrom(day, -6);
  // 로드쇼까지 15일이 모자라면 앞 거래일로 당긴다
  const s1d = onOrAfter(addDays(road, -16));
  const s1 = etToUtc(road, 0) - etToUtc(s1d, 0) < 16 * DAY ? tradingDayFrom(s1d, -1) : s1d;
  const eve = tradingDayFrom(day, -1);
  // 첫 거래는 11:00~12:55 사이. 회사마다 다르지만 정해져 있다
  const cross = 11 * 60 + 5 * (strKey(`cross-${l.company.ticker}`) % 24);
  const draft = etToUtc(tradingDayFrom(s1, -2), 17 * 60);
  const t: IpoTimes = {
    deal: draft,
    notice: draft,
    approve: draft,
    last: draft,
    draft: etToUtc(tradingDayFrom(s1, -2), 17 * 60),
    s1: etToUtc(s1, 7 * 60 + 30),
    review: etToUtc(tradingDayFrom(road, -5), 17 * 60),
    road: etToUtc(road, 7 * 60),
    range: etToUtc(tradingDayFrom(day, -2), 7 * 60 + 30),
    effective: etToUtc(eve, 16 * 60),
    price: etToUtc(eve, 19 * 60),
    quote: etToUtc(day, 10 * 60 + 10),
    cross: etToUtc(day, cross),
    close: etToUtc(tradingDayFrom(day, 1), 10 * 60),
    green: etToUtc(tradingDayFrom(day, 10), 8 * 60),
    quiet: etToUtc(onOrAfter(addDays(day, 25)), 8 * 60),
    unlock: etToUtc(onOrAfter(addDays(day, 180)), 8 * 60),
  };
  cache.set(key, t);
  return t;
}

/** 이전 상장 일정. 공모 단계는 없으므로 앞의 것은 명단 공개, 뒤의 것은 첫 거래 시각으로 채운다 */
function moveTimes(l: ListingSpec, day: YMD): IpoTimes {
  const v = VENUES[l.transfer!.venue];
  const deal = etToUtc(parseYmd(v.deal), v.dealMin);
  const cross = etToUtc(day, 9 * 60 + 30);
  return {
    deal,
    notice: etToUtc(tradingDayFrom(day, -9), 7 * 60 + 5 * (strKey(`notice-${l.company.ticker}`) % 24)),
    approve: etToUtc(tradingDayFrom(day, -3), 9 * 60 + 5 * (strKey(`approve-${l.company.ticker}`) % 60)),
    last: etToUtc(tradingDayFrom(day, -1), 16 * 60),
    cross,
    draft: deal, s1: deal, review: deal, road: deal, range: deal, effective: deal, price: deal, quote: cross,
    close: cross, green: cross, quiet: cross, unlock: cross,
  };
}

/** 첫 실적 발표일: 상장 약 5주 뒤 */
export function firstEarningsDay(l: ListingSpec): YMD {
  return onOrAfter(addDays(parseYmd(l.listDay), 34));
}
/** 옮겨 온 회사가 미뤄 둔 분기 실적을 내는 날: 첫 거래 5~10거래일 뒤. 씨앗말은 하루 2곳까지, 금요일을 피하게 골랐다 */
export function movedEarningsDay(l: ListingSpec): YMD {
  return tradingDayFrom(parseYmd(l.listDay), 5 + (strKey(`catchup29-${l.company.ticker}`) % 6));
}
/** 상장하고 이만큼은 지나야 정규 실적 시즌에 낀다 */
export const EARN_GRACE = 20 * DAY;

/** 일정·공모 조건이 바뀌었는지 가리는 값. 저장된 시장이 옛 조건으로 상장을 진행했으면 다시 계산한다 */
export function specRev(l: ListingSpec): number {
  const c = l.company;
  return strKey(JSON.stringify([l.listDay, l.range, l.offered, l.greenshoe, l.hype, l.floatAfter, l.peers, l.firstQuarter, c.price, c.capT, c.beta, c.idio, c.growth, c.halfLife, c.sector, c.sector2, c.vib, c.uno, ...(l.transfer ? [l.transfer] : [])]));
}
