// NACSQ의 ETF. 지수·업종·배당·채권·원자재 14종은 예전부터 거래됐고, 레버리지·테마 15종은 2027년 새해 첫 거래일에 나온다 (일정은 etfPlan.ts, 기사와 주가 영향은 etfNews.ts). 현실 미국 ETF를 조사해 NUCA에 맞게 옮겼다 (비슷한 현실 상품과 근거는 docs/ETF.md).
// 가격은 기초자산에서 계산한다(etf.ts). 출시한 뒤에는 aumT·turn·lev가 마감 전 종목 흐름과 기사에도 쓰이므로, 바꾸면 시장도 조금 달라진다.
import { ETF_DAY } from '../etfPlan';
import type { FutKey } from '../futures';
import type { SectorCode } from './companies';

export type EtfGroup = 'index' | 'lever' | 'sector' | 'theme' | 'income' | 'commodity';
export const ETF_GROUPS: { k: EtfGroup; label: string }[] = [
  { k: 'index', label: '지수' },
  { k: 'lever', label: '레버리지' },
  { k: 'sector', label: '업종' },
  { k: 'theme', label: '테마' },
  { k: 'income', label: '배당·채권' },
  { k: 'commodity', label: '원자재·변동성' },
];

/** 담을 종목을 고르는 법 */
export type Pick =
  | { by: 'sector'; sectors: SectorCode[] }
  /** 상장 전 종목을 같은 비중으로 */
  | { by: 'equal' }
  /** 시가총액 상위 n곳 */
  | { by: 'top'; n: number }
  /** 배당수익률이 min 이상인 곳 */
  | { by: 'dividend'; min: number }
  /** 정해 둔 종목. 값은 테마와 얼마나 가까운가 (1 = 핵심). 아직 상장 전인 회사도 적어 둘 수 있다 */
  | { by: 'theme'; names: Record<string, number> };

export type Track =
  | { t: 'index' }
  | { t: 'basket'; pick: Pick; cap: number }
  | { t: 'stock'; ticker: string }
  /** roll = 근월물을 갈아탈 때 드는 비용 (연) */
  | { t: 'fut'; key: FutKey; roll: number }
  /** 국채: 금리 1%p에 가격이 몇 % 움직이나 */
  | { t: 'bond'; key: FutKey; dur: number }
  /** NVX 단기 선물: NVX 하루 등락의 몇 배를 따라가나 */
  | { t: 'nvx'; beta: number; roll: number }
  /** 지수를 담고 한 달짜리 콜옵션을 판다. cover = 판 비율, otm = 행사가가 지금보다 얼마나 높은가 */
  | { t: 'call'; cover: number; otm: number };

export interface EtfDef {
  ticker: string;
  name: string;
  en: string;
  issuer: string;
  group: EtfGroup;
  /** 상장일. 2027년 새해에 나오는 상품은 ETF_DAY다 (isNew) */
  since: string;
  /** 예전부터 있던 상품은 시장을 시작할 때(2026-12-14 종가)의 가격, 새 상품은 출시 기준가 */
  price: number;
  /** 순자산 (조 NUD). 예전부터 있던 상품은 시작할 때의 값, 새 상품은 자리를 잡은 뒤의 값이다. 새 상품은 10%로 시작해 1년쯤 걸려 늘어난다 (etfPlan.ts) */
  aumT: number;
  /** 총보수 (연) */
  fee: number;
  /** 얼마나 자주 거래되나: 순자산 대비 거래대금의 상대값 (etfPlan.ts TRADE를 곱한다) */
  turn: number;
  /** 하루 수익률의 배수 */
  lev: number;
  track: Track;
  /** 따라가는 것 */
  target: string;
  /** 한 줄 설명 (목록) */
  line: string;
  about: string[];
  /** 분배금 주기 */
  pays: '매월' | '분기마다' | '6개월마다' | '없음';
}

const NOVA = '노바 인덱스';
const OVER = '오버클럭 캐피털';
const THEME = '테마 웍스';
const HIGH = '하이포트 자산운용';
const COMPOSITE = 'NACSQ Composite';

const sector = (ticker: string, name: string, en: string, sectors: SectorCode[], price: number, aumT: number, cap: number, line: string, about: string[]): EtfDef => ({
  ticker, name: `노바 ${name} 섹터 ETF`, en: `Nova ${en} Select Sector ETF`, issuer: NOVA, group: 'sector', since: '2007-04-02', price, aumT, fee: 0.0009, turn: 0.022, lev: 1,
  track: { t: 'basket', pick: { by: 'sector', sectors }, cap }, target: `${name} 업종 상장사`, line, about, pays: '분기마다',
});
const theme = (ticker: string, name: string, en: string, price: number, aumT: number, fee: number, names: Record<string, number>, line: string, about: string[]): EtfDef => ({
  ticker, name: `테마웍스 ${name} ETF`, en: `Theme Works ${en} ETF`, issuer: THEME, group: 'theme', since: ETF_DAY, price, aumT, fee, turn: 0.025, lev: 1,
  track: { t: 'basket', pick: { by: 'theme', names }, cap: 0.18 }, target: `${name} 관련 종목`, line, about, pays: '6개월마다',
});
const lever = (ticker: string, name: string, en: string, price: number, aumT: number, fee: number, turn: number, lev: number, track: Track, target: string, line: string, about: string[], group: EtfGroup = 'lever'): EtfDef => ({
  ticker, name: `오버클럭 ${name} ETF`, en: `Overclock ${en}`, issuer: OVER, group, since: ETF_DAY, price, aumT, fee, turn, lev, track, target, line, about, pays: '없음',
});

export const ETFS: readonly EtfDef[] = [
  // ── 지수 ──
  {
    ticker: 'NACQ', name: '노바 NACSQ 컴포지트 ETF', en: 'Nova NACSQ Composite ETF', issuer: NOVA, group: 'index', since: '2006-03-10', price: 496, aumT: 4.2, fee: 0.0009, turn: 0.03, lev: 1,
    track: { t: 'index' }, target: COMPOSITE, line: 'NACSQ 전 종목을 한 번에', pays: '분기마다',
    about: ['NACSQ에 상장된 모든 회사를 지수 비중대로 담아요. NUCA에서 가장 크고 가장 많이 거래되는 ETF예요.', '새 회사가 지수에 들어오면 이 ETF도 함께 담아요.'],
  },
  {
    ticker: 'NEQL', name: '노바 NACSQ 동일가중 ETF', en: 'Nova NACSQ Equal Weight ETF', issuer: NOVA, group: 'index', since: '2010-06-01', price: 164.2, aumT: 0.28, fee: 0.002, turn: 0.012, lev: 1,
    track: { t: 'basket', pick: { by: 'equal' }, cap: 1 }, target: 'NACSQ 전 종목 (같은 비중)', line: '큰 회사도 작은 회사도 똑같이', pays: '분기마다',
    about: ['모든 종목을 같은 금액씩 담아요. 스타크나 웨이랜드 유타니 같은 큰 회사에 쏠리는 것이 싫을 때 골라요.', '분기마다 비중을 다시 맞춰서, 오른 종목은 덜어 내고 내린 종목은 더 사요.'],
  },
  // ── 레버리지·인버스 ──
  lever('NACU', 'NACSQ 2배', 'NACSQ Composite Daily 2X', 50, 0.22, 0.0091, 0.09, 2, { t: 'index' }, COMPOSITE, 'NACSQ 하루 수익률의 2배', ['NACSQ Composite가 하루에 1% 오르면 약 2% 오르고, 1% 내리면 약 2% 내려요.', '주식 대신 선물과 스왑으로 배수를 맞춰요.']),
  lever('NACL', 'NACSQ 3배', 'NACSQ Composite Daily 3X', 50, 0.41, 0.0084, 0.16, 3, { t: 'index' }, COMPOSITE, 'NACSQ 하루 수익률의 3배', ['NACSQ Composite 하루 수익률의 3배를 따라가요.', '매일 정규장이 끝날 때 배수를 다시 맞춰요. 오르내림이 반복되면 지수가 제자리여도 손실이 쌓여요.']),
  lever('NACS', 'NACSQ 인버스', 'NACSQ Composite Daily -1X', 25, 0.09, 0.0095, 0.12, -1, { t: 'index' }, COMPOSITE, 'NACSQ가 내리면 올라요', ['NACSQ Composite가 하루에 1% 내리면 약 1% 올라요.', '떨어질 때를 대비해 잠깐 들고 있는 용도로 써요. 시장은 길게 보면 올라 왔기 때문에 오래 들수록 불리해요.']),
  lever('NACD', 'NACSQ 3배 인버스', 'NACSQ Composite Daily -3X', 25, 0.13, 0.0095, 0.35, -3, { t: 'index' }, COMPOSITE, 'NACSQ 하루 하락률의 3배', ['NACSQ Composite가 하루에 1% 내리면 약 3% 올라요.', '하루 이틀 쓰는 상품이에요. 오래 들고 있으면 시장이 조금만 출렁여도 값이 크게 줄어요.']),
  lever('TEKL', '기술주 3배', 'Tech & Robotics Daily 3X', 50, 0.24, 0.0075, 0.2, 3, { t: 'basket', pick: { by: 'sector', sectors: ['TEC'] }, cap: 0.35 }, 'AI·반도체·로봇 업종 상장사', '기술주 하루 수익률의 3배', ['XTEC와 같은 종목을 하루 수익률의 3배로 따라가요.', '업종 하나에 3배로 거는 상품이라 NACL보다도 훨씬 크게 움직여요.']),
  lever('STRL', '스타크(STRK) 2X', 'STRK Daily 2X', 25, 0.11, 0.0105, 0.18, 2, { t: 'stock', ticker: 'STRK' }, '스타크 인더스트리', '스타크 하루 수익률의 2배', ['스타크 인더스트리 한 종목만 하루 수익률의 2배로 따라가요.', '실적 발표 날에는 하루 만에 값이 크게 바뀔 수 있어요.']),
  lever('CYDL', '사이버다인(CYDY) 2X', 'CYDY Daily 2X', 25, 0.08, 0.0105, 0.24, 2, { t: 'stock', ticker: 'CYDY' }, '사이버다인 시스템즈', '사이버다인 하루 수익률의 2배', ['사이버다인 한 종목만 하루 수익률의 2배로 따라가요.', '원래도 많이 움직이는 종목이라 손실이 쌓이는 속도도 빨라요.']),
  // ── 업종 ──
  sector('XTEC', 'AI·반도체·로봇', 'Tech & Robotics', ['TEC'], 143.8, 0.62, 0.35, '신경망 칩부터 옴닉까지', ['AI, 반도체, 로봇 회사를 시가총액이 큰 순서대로 더 많이 담아요.', '한 회사가 너무 커지지 않게 정기 변경 때 35%에서 막아요.']),
  sector('XSPC', '우주·개척', 'Space & Colonization', ['SPC'], 96.4, 0.48, 0.35, '조선소, 달 기지, 궤도 엘리베이터', ['함선을 만드는 회사와 달·화성을 개척하는 회사를 담아요.', '연합 함대 발주와 외곽 성계 소식에 민감해요.']),
  sector('XDEF', '군수', 'Defense', ['DEF'], 121.6, 0.45, 0.25, '무기와 기동 병기 회사', ['무기, 기동 병기, 보안 회사를 담아요.', '긴장이 높아지면 오르고 평화 회담이 열리면 쉬어 가는 편이에요.']),
  sector('XNRG', '에너지·자원', 'Energy & Resources', ['NRG', 'RES'], 88.9, 0.41, 0.45, '아크 원자로, 마황, 언옵테늄', ['전력 회사와 자원을 캐는 회사를 함께 담아요.', '담는 회사가 적어 한 회사의 비중을 45%까지 허용해요.']),
  sector('XBIO', '생명·의료', 'Life Science', ['BIO'], 104.7, 0.31, 0.25, '백신, 유전자 곡물, 리플리컨트', ['제약, 유전공학, 응급 의료 회사를 담아요.', '당국의 승인과 사고 소식에 크게 움직여요.']),
  sector('XCIV', '도시·인프라', 'Cities & Infrastructure', ['CIV'], 72.35, 0.19, 0.45, '도시를 다시 잇는 회사들', ['도시를 짓고 잇는 회사를 담아요. 다른 업종 ETF보다 덜 출렁여요.', '담는 회사가 적어 한 회사의 비중을 45%까지 허용해요.']),
  // ── 테마 ──
  theme('ROBX', '로봇·인조인간', 'Robotics & Synthetics', 25, 0.12, 0.0068, { CYDY: 1, OMNC: 1, TYRL: 1, BRAY: 0.8, VSKA: 0.6, DPHI: 0.6, WYLT: 0.4, ANHM: 0.4, CYLF: 1, ZETA: 1, DYNL: 0.8, DLMN: 0.6, KRSH: 0.4 }, '옴닉, 리플리컨트, 안드로이드', ['옴닉, 리플리컨트, 인조인간처럼 사람을 대신하는 기계를 만드는 회사를 업종과 상관없이 모았어요.', '새로 상장한 로봇 회사는 석 달이 지난 뒤 첫 정기 변경 때 후보가 돼요.']),
  theme('MECH', '기동병기', 'Mobile Weapons', 25, 0.06, 0.0065, { ANHM: 1, ARQB: 1, BALM: 1, VSKA: 1, MLTC: 0.5, KTAO: 0.4, ARSK: 0.3 }, '사람이 타는 거대 병기', ['AC, 스뱌토고르처럼 사람이 타는 병기를 만드는 회사에 집중해요.', '군수 업종 ETF보다 작은 회사가 많아서 더 크게 움직여요.']),
  theme('RBLD', '재건 인프라', 'Reconstruction', 25, 0.1, 0.0047, { BRGS: 1, VISK: 1, WAYN: 1, STRK: 0.5, ORCA: 0.4, SHRA: 0.4, DPHI: 0.4 }, '끊긴 도시를 다시 세우는 일', ['도시 재건과 카이랄 네트워크 확장으로 일감을 얻는 회사를 모았어요.', '연합 정부의 재건 예산과 법안 표결에 민감해요.']),
  theme('XENO', '외계 개척', 'Off-World Frontier', 25, 0.08, 0.0069, { RDA: 1, WYLT: 1, LUCH: 1, ORCA: 1, KUAT: 0.7, BRAY: 0.5, DPHI: 0.4, ORBA: 1 }, '판도라, 화성, 그 너머', ['지구 밖에서 캐고 짓는 회사를 모았어요. 언옵테늄 광산과 화성 이주가 핵심이에요.', '판도라에서 무슨 일이 생기면 가장 먼저 반응해요.']),
  {
    ticker: 'MEGA', name: '테마웍스 메가코프 TOP10 ETF', en: 'Theme Works Megacorp Top 10 ETF', issuer: THEME, group: 'theme', since: ETF_DAY, price: 25, aumT: 0.04, fee: 0.0049, turn: 0.03, lev: 1,
    track: { t: 'basket', pick: { by: 'top', n: 10 }, cap: 0.18 }, target: '시가총액 상위 10개사', line: '가장 큰 회사 열 곳만', pays: '6개월마다',
    about: ['시가총액이 가장 큰 회사 열 곳만 담아요. 분기마다 순위를 다시 매겨 회사를 바꿔요.', '덩치가 곧 힘이라고 믿는다면 골라 볼 만해요.'],
  },
  // ── 배당·채권 ──
  {
    ticker: 'NDIV', name: '노바 NUCA 배당주 ETF', en: 'Nova High Dividend ETF', issuer: NOVA, group: 'income', since: '2011-10-20', price: 58.65, aumT: 0.52, fee: 0.0006, turn: 0.012, lev: 1,
    track: { t: 'basket', pick: { by: 'dividend', min: 0.012 }, cap: 0.12 }, target: '배당을 많이 주는 상장사', line: '배당을 꾸준히 주는 회사', pays: '분기마다',
    about: ['배당을 많이 주는 회사를 골라 담고, 받은 배당은 분기마다 나눠 줘요.', '신라, 바이오테크니카, 브리지스처럼 덜 출렁이는 회사가 많아요.'],
  },
  {
    ticker: 'NACY', name: '하이포트 NACSQ 프리미엄 인컴 ETF', en: 'Highport NACSQ Premium Income ETF', issuer: HIGH, group: 'income', since: '2022-05-03', price: 54.3, aumT: 0.24, fee: 0.0035, turn: 0.014, lev: 1,
    track: { t: 'call', cover: 0.7, otm: 0.02 }, target: `${COMPOSITE} + 콜옵션 매도`, line: '매달 옵션 수익을 나눠 줘요', pays: '매월',
    about: ['지수를 담으면서 한 달 뒤 오를 몫의 일부를 미리 팔아요. 그 돈을 매달 나눠 줘요.', '크게 오르는 달에는 지수를 못 따라가고, 떨어지는 달에는 같이 떨어져요.'],
  },
  {
    ticker: 'NTEN', name: '노바 연합 국채 10년 ETF', en: 'Nova Federal Bond 7-10 Year ETF', issuer: NOVA, group: 'income', since: '2007-01-08', price: 94.15, aumT: 0.38, fee: 0.0015, turn: 0.02, lev: 1,
    track: { t: 'bond', key: 'US10Y', dur: 7.4 }, target: '연합 국채 10년물', line: '금리가 내리면 올라요', pays: '매월',
    about: ['만기가 10년 안팎인 연합 국채를 담아요. 금리가 내리면 값이 오르고, 금리가 오르면 값이 내려요.', '이자는 매달 나눠 줘요.'],
  },
  // ── 원자재·변동성 ──
  {
    ticker: 'VIBE', name: '하이포트 비브라늄 선물 ETF', en: 'Highport Vibranium Futures ETF', issuer: HIGH, group: 'commodity', since: '2010-04-05', price: 46.8, aumT: 0.12, fee: 0.0065, turn: 0.04, lev: 1,
    track: { t: 'fut', key: 'VB', roll: 0.025 }, target: '비브라늄 선물', line: '와칸다 수출량에 달렸어요', pays: '없음',
    about: ['비브라늄 실물 대신 선물을 담아요. 와칸다 수출청 회의가 가장 큰 변수예요.', '만기가 다가오면 다음 선물로 갈아타요. 다음 선물이 더 비싸면 그 차이만큼 조금씩 손해를 봐요.'],
  },
  {
    ticker: 'UNOB', name: '하이포트 언옵테늄 선물 ETF', en: 'Highport Unobtanium Futures ETF', issuer: HIGH, group: 'commodity', since: '2012-06-04', price: 35.25, aumT: 0.1, fee: 0.0075, turn: 0.05, lev: 1,
    track: { t: 'fut', key: 'UN', roll: 0.03 }, target: '언옵테늄 선물', line: '판도라에서만 나는 광물', pays: '없음',
    about: ['언옵테늄 선물을 담아요. RDA의 생산 계획과 화물선 일정, 판도라 정세에 따라 움직여요.', '만기가 다가오면 다음 선물로 갈아타면서 비용이 들어요.'],
  },
  {
    ticker: 'OILN', name: '하이포트 원유 선물 ETF', en: 'Highport Crude Oil Futures ETF', issuer: HIGH, group: 'commodity', since: '2006-04-10', price: 71.9, aumT: 0.05, fee: 0.006, turn: 0.07, lev: 1,
    track: { t: 'fut', key: 'CL', roll: 0.03 }, target: '원유 선물', line: '아직은 원유도 써요', pays: '없음',
    about: ['원유 선물을 담아요. 아크 원자로와 CHOOH2가 퍼진 뒤에도 외곽 도시와 화학 공장은 원유를 써요.', '만기가 다가오면 다음 선물로 갈아타면서 비용이 들어요.'],
  },
  lever('VIBL', '비브라늄 2X', 'Vibranium Daily 2X', 25, 0.03, 0.0095, 0.18, 2, { t: 'fut', key: 'VB', roll: 0.025 }, '비브라늄 선물', '비브라늄 하루 수익률의 2배', ['비브라늄 선물 하루 수익률의 2배를 따라가요.', '오르내림이 반복되면 손실이 쌓여서 오래 들고 있기에는 맞지 않아요.'], 'commodity'),
  lever('UNOL', '언옵테늄 2X', 'Unobtanium Daily 2X', 25, 0.03, 0.0095, 0.22, 2, { t: 'fut', key: 'UN', roll: 0.03 }, '언옵테늄 선물', '언옵테늄 하루 수익률의 2배', ['언옵테늄 선물 하루 수익률의 2배를 따라가요.', '원래 많이 출렁이는 원자재에 2배로 거는 상품이라 하루에도 값이 크게 바뀌어요.'], 'commodity'),
  lever('NVXY', 'NVX 단기선물', 'NVX Short-Term Futures ETF', 25, 0.04, 0.0095, 0.45, 1, { t: 'nvx', beta: 0.5, roll: 0.55 }, 'NVX 단기 선물', '시장이 겁먹을 때 올라요', ['변동성 지수 NVX의 단기 선물을 담아요. 시장이 크게 흔들리면 뛰어요.', '평소에는 선물을 갈아타는 비용 때문에 꾸준히 내려가요. 오래 들고 있는 상품이 아니에요.'], 'commodity'),
];

export const ETF_INDEX: Readonly<Record<string, number>> = Object.fromEntries(ETFS.map((e, i) => [e.ticker, i]));
/** 새해에 나오는 상품인가 */
export const isNew = (e: EtfDef): boolean => e.since >= ETF_DAY;
/** 새 상품의 출시 기준가 */
export const offerOf = (ticker: string): number | undefined => (ticker in ETF_INDEX && isNew(ETFS[ETF_INDEX[ticker]]) ? ETFS[ETF_INDEX[ticker]].price : undefined);
export const etfOf = (ticker: string): EtfDef | undefined => ETFS[ETF_INDEX[ticker]];
/** 배수 이름표: 3배 레버리지, 인버스, 3배 인버스 */
export const levLabel = (e: EtfDef): string | null => (e.lev === 1 ? null : e.lev === -1 ? '인버스' : e.lev < 0 ? `${-e.lev}배 인버스` : `${e.lev}배 레버리지`);
