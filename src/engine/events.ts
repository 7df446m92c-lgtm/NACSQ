// NUX Calendar: 일정이 정해진 사건들. 실적 발표, 경제 지표, 연합준비은행 금리 결정, 기업 행사, 업종 박람회, 원자재 일정.
// 날짜만으로 정해지는 순수 함수라서 엔진과 화면이 같은 일정을 본다.
//
// 현실 참고:
// - 실적 시즌은 분기 다음 달(1·4·7·10월) 둘째 주 은행·금융부터 시작해 산업재 → 빅테크 → 에너지·헬스케어 → 기타 순서로 4~5주 이어진다.
// - 금융·산업재·에너지는 장 시작 전(BMO), 기술·바이오는 장 마감 뒤(AMC) 발표가 많다.
// - 고용보고서는 매달 첫 금요일 08:30, 소비자물가는 둘째 주 중반 08:30, 금리 결정은 연 8회 수요일 14:00(뉴욕).

import { COMPANIES, N, type SectorCode } from './data/companies';
import { DAY, HOUR, addDays, dow, etToUtc, etWall, isTradingDay, ymdKey, type YMD } from './calendar';
import { Rng, strKey } from './rng';
import { LEADERS, SUMMITS, SUMMIT_HOSTS } from './data/president';
import { opexDayOf } from './futures';

export type EventKind = 'earnings' | 'macro' | 'rate' | 'minutes' | 'company' | 'conference' | 'commodity' | 'president' | 'summit' | 'opex' | 'futexp';

export interface CalEvent {
  id: string;
  time: number;
  kind: EventKind;
  title: string;
  /** 짧은 설명 */
  detail: string;
  tickers: string[];
  sector?: SectorCode;
  /** 실적: 장 시작 전 / 장 마감 뒤 */
  timing?: 'BMO' | 'AMC';
  importance: 1 | 2 | 3;
  /** 지표 코드 (macro) */
  code?: MacroCode;
  /** 실적 분기 (예: 'RE26 4Q') */
  quarter?: string;
  /** 실적: 컨퍼런스콜 시작 (UTC ms) */
  callTime?: number;
  /** 정상회의 key (data/president.ts SUMMITS, 양자 회담은 'bi:정상key') */
  summit?: string;
  /** 정상회의 개막 / 폐막 */
  phase?: 'open' | 'close';
}

export type MacroCode = 'jobs' | 'cpi' | 'ppi' | 'retail' | 'gdp' | 'sentiment' | 'claims';

export const MACRO: Record<MacroCode, { name: string; unit: string; base: number; sd: number; good: 1 | -1; sens: number; importance: 1 | 2 | 3; src: string }> = {
  jobs: { name: '비농업 고용', unit: '만 명', base: 18, sd: 6, good: 1, sens: 0.6, importance: 3, src: '연합 노동청' },
  cpi: { name: '소비자물가(전년비)', unit: '%', base: 2.8, sd: 0.15, good: -1, sens: 0.9, importance: 3, src: '연합 통계국' },
  ppi: { name: '생산자물가(전월비)', unit: '%', base: 0.2, sd: 0.15, good: -1, sens: 0.35, importance: 2, src: '연합 통계국' },
  retail: { name: '소매판매(전월비)', unit: '%', base: 0.4, sd: 0.4, good: 1, sens: 0.35, importance: 2, src: '연합 상무청' },
  gdp: { name: 'GDP 속보치(연율)', unit: '%', base: 2.3, sd: 0.6, good: 1, sens: 0.5, importance: 3, src: '연합 통계국' },
  sentiment: { name: '소비자심리지수', unit: '', base: 102, sd: 3, good: 1, sens: 0.2, importance: 1, src: '도시연합 소비자협회' },
  claims: { name: '신규 실업수당 청구', unit: '만 건', base: 22, sd: 1.2, good: -1, sens: 0.12, importance: 1, src: '연합 노동청' },
};

// ── 실적 일정 ──
// 시즌 주차(0 = 시즌 첫 주)와 발표 시간대
const SECTOR_SLOT: Record<SectorCode, { week: number; timing: 'BMO' | 'AMC'; days: number[] }> = {
  FIN: { week: 0, timing: 'BMO', days: [2, 3, 5] },
  DEF: { week: 1, timing: 'BMO', days: [2, 3, 4] },
  CIV: { week: 1, timing: 'BMO', days: [2, 4, 5] },
  TEC: { week: 2, timing: 'AMC', days: [2, 3, 4] },
  SPC: { week: 2, timing: 'AMC', days: [3, 4] },
  BIO: { week: 3, timing: 'BMO', days: [2, 3, 4] },
  NRG: { week: 3, timing: 'BMO', days: [5] },
  RES: { week: 3, timing: 'BMO', days: [4, 5] },
  LAB: { week: 4, timing: 'AMC', days: [2, 3, 4] },
};

function hash01(s: string): number {
  return strKey(s) / 4294967296;
}
/** 비슷한 문자열끼리도 고르게 흩어지는 0~1 값 (고르기용) */
function pick01(s: string): number {
  return Rng.of(strKey(s), 1).next();
}

function earningsSector(i: number): SectorCode {
  const c = COMPANIES[i];
  return c.sector2 === 'FIN' ? 'FIN' : c.sector;
}

function nextTradingDay(ymd: YMD): YMD {
  let d = ymd;
  for (let k = 0; k < 7 && !isTradingDay(d); k++) d = addDays(d, 1);
  return d;
}

function mondayOfWeek(ymd: YMD): YMD {
  const w = dow(ymd);
  return addDays(ymd, w === 0 ? -6 : 1 - w);
}

function nthWeekdayOf(y: number, m: number, weekday: number, n: number): YMD {
  const first = dow({ y, m, d: 1 });
  return { y, m, d: 1 + ((weekday - first + 7) % 7) + (n - 1) * 7 };
}

function lastWeekdayOf(y: number, m: number, weekday: number): YMD {
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const w = dow({ y, m, d: last });
  return { y, m, d: last - ((w - weekday + 7) % 7) };
}

function earningsFor(y: number, m: number): CalEvent[] {
  if (m % 3 !== 1) return [];
  // 시즌 첫 주 = 13일이 든 주의 월요일
  const week0 = mondayOfWeek({ y, m, d: 13 });
  const q = m === 1 ? 4 : (m - 1) / 3;
  const qy = m === 1 ? y - 1 : y;
  const quarter = `RE${qy - 2000} ${q}Q`;
  const out: CalEvent[] = [];
  for (let i = 0; i < N; i++) {
    const c = COMPANIES[i];
    const sec = earningsSector(i);
    const slot = SECTOR_SLOT[sec];
    const h = hash01(`earn-${c.ticker}`);
    const weekday = slot.days[Math.floor(h * slot.days.length)];
    // 대형주는 시즌 앞쪽, 소형주는 같은 주 뒤쪽이나 다음 주로 밀리기도 한다
    const extraWeek = c.capT < 1.5 && hash01(`earn2-${c.ticker}`) < 0.4 ? 1 : 0;
    const day = nextTradingDay(addDays(week0, (slot.week + extraWeek) * 7 + (weekday - 1)));
    const timing = slot.timing;
    const time = etToUtc(day, timing === 'BMO' ? 7 * 60 : 16 * 60 + 5);
    // 컨퍼런스콜: 장 전 발표는 08:00·08:30, 장 후 발표는 16:30·17:00 (뉴욕). 회사마다 고정
    const late = hash01(`call-${c.ticker}`) < 0.6;
    const callMin = timing === 'BMO' ? (late ? 8 * 60 + 30 : 8 * 60) : late ? 17 * 60 : 16 * 60 + 30;
    const callTime = etToUtc(day, callMin);
    const kc = new Date(callTime + 9 * HOUR);
    const callKst = `${String(kc.getUTCHours()).padStart(2, '0')}:${String(kc.getUTCMinutes()).padStart(2, '0')}`;
    out.push({
      id: `earn-${c.ticker}-${qy}Q${q}`,
      time,
      kind: 'earnings',
      title: `${c.name} ${quarter} 실적 발표`,
      detail: `${timing === 'BMO' ? '장 시작 전' : '장 마감 뒤'} 발표 · 어닝콜 ${callKst}`,
      tickers: [c.ticker],
      sector: sec,
      timing,
      importance: c.capT >= 5 ? 3 : 2,
      quarter,
      callTime,
    });
  }
  return out;
}

// ── 기업 연례 행사 ──
interface CompanyEvent {
  t: string;
  m: number;
  /** n번째 주, 요일(1=월) */
  n: number;
  w: number;
  title: string;
  detail: string;
}

export const COMPANY_EVENTS: CompanyEvent[] = [
  { t: 'STRK', m: 5, n: 2, w: 3, title: '스타크 엑스포', detail: '신형 아크 원자로·수트 라인업 공개. 매년 주가가 가장 크게 흔들리는 날' },
  { t: 'WYLT', m: 9, n: 3, w: 2, title: '유타니 식민지 개척 투자자의 날', detail: '신규 식민지 계약과 인조인간 신모델 발표' },
  { t: 'KUAT', m: 10, n: 4, w: 4, title: '쿠앗 조선소 진수식', detail: '연합 함대 신규 함선 진수와 수주 잔고 공개' },
  { t: 'ARSK', m: 3, n: 2, w: 4, title: '아라사카 그룹 전략 회의', detail: '보안·은행·제조 부문 중기 계획' },
  { t: 'RDA', m: 6, n: 2, w: 3, title: 'RDA 판도라 광구 현장 설명회', detail: '채굴 목표와 아바타 프로그램 현황' },
  { t: 'BRAY', m: 11, n: 2, w: 3, title: '브레이 의식 이식 학회', detail: '엑소 이식 임상과 초전도체 연구 발표' },
  { t: 'ANHM', m: 4, n: 3, w: 2, title: '애너하임 기동 병기 전시회', detail: '신형 기체 공개와 진영별 수주' },
  { t: 'MLTC', m: 6, n: 4, w: 2, title: '밀리테크 연합군 조달 브리핑', detail: '연합군 조달 계약 갱신 현황' },
  { t: 'UMBR', m: 1, n: 3, w: 3, title: '엄브렐러 백신 파이프라인 설명회', detail: '신규 백신·치료제 임상 일정 공개' },
  { t: 'SHRA', m: 3, n: 4, w: 2, title: '신라 전력 배당 정책 발표', detail: '마황 전력 요금과 배당 계획' },
  { t: 'CYDY', m: 5, n: 3, w: 2, title: '사이버다인 개발자 회의', detail: '차세대 신경망 칩과 국방 AI 로드맵' },
  { t: 'WAYN', m: 4, n: 2, w: 4, title: '웨인 연례 주주총회', detail: '고담 재건 사업 보고와 재단 기부' },
  { t: 'TYRL', m: 8, n: 2, w: 3, title: '타이렐 넥서스 신모델 공개', detail: '규제 승인 진행 상황 포함' },
  { t: 'LUCH', m: 7, n: 3, w: 4, title: '루청 레드 프로미스 진행 보고', detail: '화성 테라포밍 단계별 성과' },
  { t: 'BIOT', m: 8, n: 4, w: 2, title: '바이오테크니카 수확기 전망', detail: '유전자 곡물 수확량과 CHOOH2 연료 판매' },
  { t: 'ARQB', m: 2, n: 3, w: 3, title: '아르카부스 코랄 연구 발표', detail: '코랄 에너지 무장 시험 결과' },
  { t: 'ORCA', m: 9, n: 2, w: 4, title: '오르카 궤도 엘리베이터 운영 보고', detail: '하역 물량과 증설 일정' },
  { t: 'BALM', m: 5, n: 4, w: 3, title: '발람 중장갑 AC 공개', detail: '실탄 무장 라인 개편' },
  { t: 'VISK', m: 10, n: 2, w: 2, title: '비슈카르 계획도시 수주 설명회', detail: '하드라이트 건축 신규 도시 계약' },
  { t: 'OMNC', m: 12, n: 1, w: 3, title: '옴니카 감독신탁 정기 보고', detail: '옴닉 자동화 라인 재가동률' },
  { t: 'BRGS', m: 2, n: 4, w: 4, title: '브리지스 카이랄 네트워크 확장 발표', detail: '신규 연결 도시와 물류 요금' },
  { t: 'KANG', m: 4, n: 4, w: 3, title: '캉타오 스마트 무기 시연', detail: '유도탄 신모델 시험 사격' },
  { t: 'DPHI', m: 3, n: 3, w: 3, title: '델파이 달 소재 프린팅 데이', detail: 'M4 워커 양산 계획' },
  { t: 'VSKA', m: 7, n: 2, w: 2, title: '볼스카야 스뱌토고르 시험 비행', detail: '방어 기체 납품 일정' },
  { t: 'OSCP', m: 10, n: 3, w: 4, title: '오스코프 연례 주주총회', detail: '지배주주 안건 표결. 매년 잡음이 많다' },
  { t: 'BLKM', m: 11, n: 3, w: 2, title: '블랙메사 공개 실험의 날', detail: '이론·응용 물리 실험 결과 발표' },
  { t: 'TRAT', m: 6, n: 3, w: 4, title: '트라우마팀 회원 실적 발표회', detail: '플래티넘 회원 수와 출동 성공률' },
  { t: 'APTS', m: 8, n: 3, w: 4, title: '애퍼처 신제품 시연회', detail: '포털 장치 신모델 공개. 안전성 논란 단골' },
  { t: 'INGT', m: 7, n: 4, w: 3, title: 'InGen 복원 프로젝트 공개', detail: '멸종 생물 복원 신규 종 발표' },
  { t: 'HELX', m: 9, n: 4, w: 2, title: '헬릭스 격리 시설 보안 감사 발표', detail: '연합 감사 결과 공개' },
];

// 업종 박람회 (현실의 CES·JPM 헬스케어 콘퍼런스·에어쇼처럼 업종 전체가 들썩인다)
const CONFERENCES: { m: number; n: number; w: number; sector: SectorCode; title: string; detail: string }[] = [
  { m: 1, n: 2, w: 1, sector: 'BIO', title: 'NUCA 바이오·헬스 콘퍼런스', detail: '생명·의료 업종 경영진이 한자리에. 연간 가이던스가 쏟아진다' },
  { m: 1, n: 1, w: 2, sector: 'TEC', title: '도시연합 기술 박람회', detail: 'AI·반도체·로봇 신제품 공개' },
  { m: 3, n: 1, w: 2, sector: 'NRG', title: '연합 에너지 포럼', detail: '아크 원자로·마황 전력·원자재 전망' },
  { m: 6, n: 3, w: 1, sector: 'DEF', title: 'NUCA 방산 엑스포', detail: '연합군 차기 조달 사업 윤곽이 나온다' },
  { m: 9, n: 1, w: 3, sector: 'SPC', title: '외곽 개척 박람회', detail: '우주·개척 업종 수주 발표가 몰린다' },
  { m: 11, n: 1, w: 2, sector: 'CIV', title: '도시 재건 엑스포', detail: '도시·인프라·통신 업종 대형 계약' },
];

function companyEventsFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  for (const e of COMPANY_EVENTS) {
    if (e.m !== m) continue;
    const day = nextTradingDay(nthWeekdayOf(y, m, e.w, e.n));
    out.push({ id: `co-${e.t}-${y}`, time: etToUtc(day, 10 * 60), kind: 'company', title: e.title, detail: e.detail, tickers: [e.t], importance: 2 });
  }
  for (const c of CONFERENCES) {
    if (c.m !== m) continue;
    const day = nextTradingDay(nthWeekdayOf(y, m, c.w, c.n));
    const tickers = COMPANIES.filter((x) => x.sector === c.sector || x.sector2 === c.sector).map((x) => x.ticker);
    out.push({ id: `conf-${c.sector}-${y}`, time: etToUtc(day, 9 * 60), kind: 'conference', title: c.title, detail: c.detail, tickers, sector: c.sector, importance: 2 });
  }
  return out;
}

// ── 경제 지표·금리 ──
// 금리 결정: 1·3·4·6·7·9·10·12월. 분기 첫 달은 마지막 수요일, 나머지는 셋째 수요일(12월은 둘째)
function rateDay(y: number, m: number): YMD | null {
  if (![1, 3, 4, 6, 7, 9, 10, 12].includes(m)) return null;
  if (m % 3 === 1) return lastWeekdayOf(y, m, 3);
  return nthWeekdayOf(y, m, 3, m === 12 ? 2 : 3);
}

function macroFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  const add = (code: MacroCode, ymd: YMD, minute: number) => {
    const d = nextTradingDay(ymd);
    const info = MACRO[code];
    out.push({ id: `macro-${code}-${ymdKey(d)}`, time: etToUtc(d, minute), kind: 'macro', title: `${info.name} 발표`, detail: info.src, tickers: [], importance: info.importance, code });
  };
  add('jobs', nthWeekdayOf(y, m, 5, 1), 8 * 60 + 30);
  const cpi = addDays(mondayOfWeek({ y, m, d: 12 }), 2);
  add('cpi', cpi, 8 * 60 + 30);
  add('ppi', addDays(cpi, 1), 8 * 60 + 30);
  add('retail', { y, m, d: 16 }, 8 * 60 + 30);
  if (m % 3 === 1) add('gdp', lastWeekdayOf(y, m, 4), 8 * 60 + 30);
  add('sentiment', lastWeekdayOf(y, m, 2), 10 * 60);
  for (let n = 1; n <= 5; n++) {
    const th = nthWeekdayOf(y, m, 4, n);
    if (th.d > new Date(Date.UTC(y, m, 0)).getUTCDate()) break;
    if (isTradingDay(th)) add('claims', th, 8 * 60 + 30);
  }
  const rd = rateDay(y, m);
  if (rd) {
    out.push({ id: `rate-${ymdKey(rd)}`, time: etToUtc(rd, 14 * 60), kind: 'rate', title: '연합준비은행 기준금리 결정', detail: '성명 14:00, 의장 기자회견 14:30(뉴욕)', tickers: [], importance: 3 });
    const mn = addDays(rd, 21);
    out.push({ id: `minutes-${ymdKey(mn)}`, time: etToUtc(mn, 14 * 60), kind: 'minutes', title: '연합준비은행 회의록 공개', detail: '3주 전 회의의 논의 내용', tickers: [], importance: 2 });
  }
  return out;
}

// ── 원자재 정기 일정 (엔진 news.ts가 실제 처리) ──
function commodityFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  if (m % 3 === 0) {
    const d = nthWeekdayOf(y, m, 4, 2);
    out.push({ id: `wakanda-${ymdKey(d)}`, time: etToUtc(d, 10 * 60), kind: 'commodity', title: '와칸다 수출청 쿼터 회의', detail: '비브라늄(VIB) 다음 분기 수출 쿼터 결정', tickers: [], importance: 3 });
  }
  if (m % 3 === 1) {
    const d = nthWeekdayOf(y, m, 3, 3);
    out.push({ id: `rdaguide-${ymdKey(d)}`, time: etToUtc(d, 16 * 60 + 30), kind: 'commodity', title: 'RDA 언옵테늄 생산 가이던스', detail: '다음 분기 UNO 생산 계획', tickers: ['RDA'], importance: 2 });
  }
  return out;
}

// ── 옵션 만기·선물 롤오버 (엔진 futuresNews.ts가 처리) ──
function opexFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  const d = opexDayOf(y, m);
  const quad = m % 3 === 0;
  out.push({
    id: `opex-${ymdKey(d)}`,
    time: etToUtc(d, 9 * 60 + 30),
    kind: 'opex',
    title: quad ? `옵션 만기 · ${m}월 (선물과 동시 만기)` : `옵션 만기 · ${m}월`,
    detail: quad ? '지수 옵션·주식 옵션 만기. 같은 날 지수 선물도 끝나 장 마감 단일가에 거래가 몰린다' : '지수·주식 옵션 만기. 장 마감 무렵 거래가 몰린다',
    tickers: [],
    importance: quad ? 3 : 2,
  });
  if (quad) {
    const code = `NQ${'HMUZ'[m / 3 - 1]}${String(d.y % 100).padStart(2, '0')}`;
    out.push({
      id: `futexp-${ymdKey(d)}`,
      time: etToUtc(d, 9 * 60 + 30),
      kind: 'futexp',
      title: `선물 만기 · NACSQ 선물 ${m}월물 (${code})`,
      detail: '지수 선물 최종 거래일. 아침 시가로 최종 정산한다. 장 마감 뒤 지수 정기변경',
      tickers: [],
      importance: 3,
    });
    const roll = addDays(d, -8);
    out.push({ id: `roll-${ymdKey(roll)}`, time: etToUtc(roll, 8 * 60), kind: 'futexp', title: 'NQ 선물 롤오버', detail: '거래가 다음 분기물로 넘어간다', tickers: [], importance: 1 });
  }
  return out;
}

/** 주간 원유 재고 (매주 수요일 10:30 뉴욕) */
function oilFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  for (let n = 1; n <= 5; n++) {
    const wd = nthWeekdayOf(y, m, 3, n);
    if (wd.d > new Date(Date.UTC(y, m, 0)).getUTCDate()) break;
    if (isTradingDay(wd)) out.push({ id: `oil-${ymdKey(wd)}`, time: etToUtc(wd, 10 * 60 + 30), kind: 'commodity', title: '주간 원유 재고 발표', detail: '연합 에너지청 · 원유(CL) 선물이 바로 반응', tickers: [], importance: 1 });
  }
  return out;
}

// ── 대통령 일정 (엔진 president.ts가 성명을 낸다) ──
// 주마다 연설·회견 1~2번. 무슨 말이 나올지는 그때 정해진다.
const PRES_SPEECH: { title: string; detail: string; min: number }[] = [
  { title: '스트랜드 대통령 대국민 카이랄 연설', detail: '카이랄망 생중계 · 재건·연결 정책 언급 예상', min: 20 * 60 },
  { title: '스트랜드 대통령 집무실 기자회견', detail: '재건 예산·외교 질문 예상', min: 14 * 60 },
  { title: '스트랜드 대통령 노트 시티 순방', detail: '현지 연설 · 지역 인프라 발표 가능성', min: 11 * 60 },
  { title: '스트랜드 대통령 기업인 간담회', detail: '브리지스·조달 협력사 대표 참석', min: 10 * 60 + 30 },
  { title: '스트랜드 대통령 행정명령 서명식', detail: '서명 뒤 짧은 질의응답', min: 13 * 60 },
];

/** 정상회의 날짜: 연도별로 정해진 날, 없으면 규칙 */
const SUMMIT_DATES: Record<string, Record<number, [number, number]>> = {
  g20: { 2025: [11, 22], 2026: [12, 14], 2027: [11, 27] },
  g7: { 2026: [6, 15] },
  apec: { 2026: [11, 18] },
  nato: { 2026: [7, 7] },
};
function summitStart(key: string, y: number): YMD {
  const fixed = SUMMIT_DATES[key]?.[y];
  if (fixed) return { y, m: fixed[0], d: fixed[1] };
  if (key === 'g20') return nthWeekdayOf(y, 11, 6, 3);
  if (key === 'g7') return nthWeekdayOf(y, 6, 1, 2);
  if (key === 'apec') return nthWeekdayOf(y, 11, 3, 2);
  if (key === 'nato') return nthWeekdayOf(y, 7, 2, 2);
  return { y, m: 1, d: 1 };
}

const SUMMIT_HOST_RULE: Record<string, string> = { g20: '의장국 도시', g7: '의장국 도시', apec: '의장국 도시', nato: '브뤼셀', senate: '원로원 궤도 회의장', vibranium: '와칸다 비르닌 자나', chiral: 'NUCA 캐피털 노트 시티', peace: '중립 성계 만달로어' };
export function summitHost(key: string, y: number): string {
  return SUMMIT_HOSTS[key]?.[y] ?? SUMMIT_HOST_RULE[key] ?? 'NUCA 캐피털 노트 시티';
}

function summitEvents(key: string, start: YMD, days: number, title: string, detail: string, importance: 1 | 2 | 3 = 3): CalEvent[] {
  const end = addDays(start, days - 1);
  const id = `summit-${key}-${ymdKey(start)}`;
  return [
    { id: `${id}-open`, time: etToUtc(start, 9 * 60), kind: 'summit', title: `${title} 개막`, detail, tickers: [], importance: 2, summit: key, phase: 'open' },
    { id: `${id}-close`, time: etToUtc(end, 17 * 60), kind: 'summit', title: `${title} 폐막 · 공동선언`, detail, tickers: [], importance, summit: key, phase: 'close' },
  ];
}

function presidentFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  for (let d = 1; d <= last; d++) {
    const ymd = { y, m, d };
    const w = dow(ymd);
    if (w === 0 || w === 6) continue;
    const h = hash01(`pres-${ymdKey(ymd)}`);
    // 평일 약 30% (주 1.5회)
    if (h < 0.3) {
      const sp = PRES_SPEECH[Math.floor(pick01(`pres-k-${ymdKey(ymd)}`) * PRES_SPEECH.length)];
      out.push({ id: `pres-${ymdKey(ymd)}`, time: etToUtc(ymd, sp.min), kind: 'president', title: sp.title, detail: sp.detail, tickers: [], importance: 2 });
    }
  }
  // 연합 국정연설 (2월 첫째 화요일 21시)
  if (m === 2) {
    const d = nthWeekdayOf(y, 2, 2, 1);
    out.push({ id: `pres-sotu-${ymdKey(d)}`, time: etToUtc(d, 21 * 60), kind: 'president', title: '스트랜드 대통령 연합 국정연설', detail: '연합의회 합동회의 · 한 해 예산·정책 방향', tickers: [], importance: 3 });
  }
  return out;
}

/** 정상회의 일정 (다자 회의 + 달마다 양자 회담 하나) */
function summitsFor(y: number, m: number): CalEvent[] {
  const out: CalEvent[] = [];
  const multi = (key: string, start: YMD) => {
    if (start.m !== m) return;
    const s = SUMMITS[key];
    out.push(...summitEvents(key, start, s.days, s.name, `${summitHost(key, y)} · ${s.detail}`));
  };
  for (const k of ['g20', 'g7', 'apec', 'nato']) multi(k, summitStart(k, y));
  if (m === 3 || m === 9) multi('senate', nthWeekdayOf(y, m, 2, 3));
  if (m === 10) multi('vibranium', nthWeekdayOf(y, 10, 4, 1));
  if (m === 5) multi('chiral', nthWeekdayOf(y, 5, 2, 2));
  // 평화회담: 분기마다 35% 확률로 열린다
  if (m % 3 === 2 && pick01(`peace-${y}-${m}`) < 0.35) multi('peace', nthWeekdayOf(y, m, 4, 3));
  // 양자 정상회담
  const bi = LEADERS.filter((l) => l.key !== 'cis' && l.key !== 'talokan');
  const who = bi[Math.floor(pick01(`summit-who-${y}-${m}`) * bi.length)];
  const sd = nextTradingDay(nthWeekdayOf(y, m, 2 + Math.floor(pick01(`summit-w-${y}-${m}`) * 3), 2 + Math.floor(pick01(`summit-n-${y}-${m}`) * 2)));
  out.push(...summitEvents(`bi:${who.key}`, sd, 1, `스트랜드 대통령 · ${who.nation} ${who.name} ${who.title} 정상회담`, `${pick01(`summit-at-${y}-${m}`) < 0.5 ? 'NUCA 캐피털 노트 시티' : who.nation} · 무역·원자재·안보 논의`, 2));
  return out;
}

const monthCache = new Map<string, CalEvent[]>();

export function eventsOfMonth(y: number, m: number): CalEvent[] {
  const key = `${y}-${m}`;
  let v = monthCache.get(key);
  if (!v) {
    v = [...earningsFor(y, m), ...companyEventsFor(y, m), ...macroFor(y, m), ...commodityFor(y, m), ...opexFor(y, m), ...oilFor(y, m), ...presidentFor(y, m), ...summitsFor(y, m)].sort((a, b) => a.time - b.time);
    // 이 달에 속하는 것만 (공휴일로 밀린 일정은 그대로 둔다)
    monthCache.set(key, v);
    if (monthCache.size > 48) monthCache.delete(monthCache.keys().next().value!);
  }
  return v;
}

/** [from, to) 사이 일정 */
export function eventsBetween(from: number, to: number): CalEvent[] {
  const a = etWall(from - 40 * DAY);
  const b = etWall(to);
  const out: CalEvent[] = [];
  let y = a.y;
  let m = a.m;
  while (y < b.y || (y === b.y && m <= b.m)) {
    for (const e of eventsOfMonth(y, m)) if (e.time >= from && e.time < to) out.push(e);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out.sort((x, z) => x.time - z.time);
}

/** 종목의 다음 일정들 */
export function upcomingFor(ticker: string, now: number, days = 120): CalEvent[] {
  return eventsBetween(now, now + days * DAY).filter((e) => e.tickers.includes(ticker) && (e.kind !== 'conference' || e.tickers.length < 12));
}

// ── 예상치 (엔진과 화면이 같은 값을 쓰도록 시드로 정한다) ──
const STREAM_EVENT = strKey('scheduled-event');

export function eventRng(seed: number, id: string, salt = 0): Rng {
  return Rng.of(seed, STREAM_EVENT, strKey(id), salt);
}

/** 경제 지표 컨센서스 */
export function macroConsensus(seed: number, ev: CalEvent): number {
  const info = MACRO[ev.code!];
  const r = eventRng(seed, ev.id, 1);
  const v = info.base + info.sd * 0.8 * r.normal();
  return Math.round(v * 10) / 10;
}

/** 실적 컨센서스 EPS (분기). PER과 성장률로 대략 잡는다 */
export function epsConsensus(ticker: string, price: number): number {
  const c = COMPANIES.find((x) => x.ticker === ticker)!;
  const per = 16 + c.growth * 140 + c.idio * 10;
  return Math.max(0.01, Math.round((price / per / 4) * 100) / 100);
}

/** 매출 컨센서스 (억 NUD, 분기) */
export function revenueConsensus(ticker: string, price: number): number {
  const c = COMPANIES.find((x) => x.ticker === ticker)!;
  const cap = c.capT * 1e12 * (price / c.price);
  const ps = 3 + c.growth * 40;
  return Math.round(cap / ps / 4 / 1e8);
}

export const PREVIEW_LEAD = { earnings: 14 * HOUR, macro: 15 * HOUR, rate: 20 * HOUR } as const;
