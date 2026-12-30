// 13F를 내는 기관 20곳과 상장사 8곳 (기획서 "NACSQ 13F 공시와 기관 설정", 명단 확정 2026-12-26).
// 규모와 지분율은 첫 실행 직전 기준가로 잡은 시작값이다. 분기마다 어떻게 바뀌는지는 filings.ts가 정한다.
import type { SectorCode } from './companies';

/** 제출 기준: NACSQ 상장주식 1억 NUD (확정) */
export const FILING_MIN = 100_000_000;

export type InstType = '패시브' | '연기금' | '운용사' | '국부펀드' | '가치투자' | '은행' | '마켓메이커' | '퀀트' | '행동주의' | '헤지펀드' | '공매도' | '가문 자산' | 'ETF' | '재단' | '대학 기금' | '상장사';

/** 지수 비중을 바탕으로 업종·종목마다 더 담거나 덜 담는다 */
export interface Tilt {
  /** 업종 배수. 없는 업종은 rest */
  sectors?: Partial<Record<SectorCode, number>>;
  /** 종목 배수. 업종 배수보다 먼저 본다. 0이면 담지 않는다 */
  names?: Record<string, number>;
  rest?: number;
}

export interface Institution {
  /** 주소에 쓰는 이름 (#/inst/key). 상장사는 티커 */
  key: string;
  name: string;
  type: InstType;
  /** 화면에 보여 주는 한두 문장 */
  about: string;
  /** 보유 주식 평가액 조 NUD */
  sizeT: number;
  /** 지수 비중에서 출발하는 곳 */
  tilt?: Tilt;
  /** 정해 둔 종목만 담는 곳 (비중) */
  picks?: Record<string, number>;
  /** 상장사: 상대 회사 지분율 */
  stakes?: Record<string, number>;
  /** 분기마다 바꾸는 정도 (로그 주식 수의 표준편차) */
  turn: number;
  /** 지난 분기에 오른 종목을 더 사면 +, 덜어 내면 − */
  chase: number;
  /** 이보다 작은 변화는 그대로 둔다 */
  step: number;
  /** 확신이 이만큼 떨어지면 다 판다 (표준정규). 없으면 다 팔지 않는다 */
  exit?: number;
  /** 마감일에 몰아서 내는 곳 */
  late?: boolean;
  /** 옵션: mm = 큰 종목의 콜·풋 양쪽, puts = 주가 하락에 거는 풋 */
  options?: 'mm' | 'puts';
}

const INST: Institution[] = [
  { key: 'nova', name: '노바 인덱스', type: '패시브', sizeT: 11.5, turn: 0.012, chase: 0, step: 0, tilt: {}, about: '가장 큰 패시브 운용사예요. 지수에 들어 있는 비중대로 모든 종목을 담아서 사고파는 데 의견이 없어요.' },
  { key: 'civil', name: '연합 공무원연금', type: '연기금', sizeT: 6.2, turn: 0.05, chase: -0.25, step: 0.01, tilt: { names: { SHRA: 1.6, BRGS: 1.5, WAYN: 1.5, UMBR: 1.3, APTS: 0.3, CYDY: 0.7, ALFD: 1.4, NCRP: 1.4, TSUN: 0.5 } }, about: '연합 최대 연기금이에요. 오래 들고 가면서 분기마다 비중을 맞추고, 크게 떨어진 종목은 더 사요.' },
  { key: 'highport', name: '하이포트 자산운용', type: '운용사', sizeT: 4.8, turn: 0.2, chase: 0.5, step: 0.04, exit: -1.7, late: true, tilt: { sectors: { SPC: 1.4, TEC: 2.6, NRG: 1, DEF: 0.3, BIO: 0.5, CIV: 0.3, LAB: 1, RES: 0.5 }, names: { STRK: 1.8, SHRA: 0, LUCH: 2.5 } }, about: '성장주를 크게 담는 운용사예요. 실적을 보고 종목을 자주 바꿔요.' },
  { key: 'wakanda', name: '와칸다 국부펀드', type: '국부펀드', sizeT: 3.6, turn: 0.08, chase: 0.1, step: 0.03, tilt: { names: { STRK: 2.6, KUAT: 1.8, ANHM: 1.4, UMBR: 1.3, ARSK: 0.5, RDA: 0.3, MLTC: 0, KTAO: 0, BALM: 0, ARQB: 0, VSKA: 0, OSCP: 0, TSUN: 0, KNDC: 0 } }, about: '비브라늄 수출로 번 돈을 굴려요. 비브라늄을 많이 쓰는 회사를 사고 무기 전문 회사는 피해요.' },
  { key: 'grain', name: '그레인 벨트 홀딩스', type: '가치투자', sizeT: 3.4, turn: 0.1, chase: -0.3, step: 0.08, exit: -2.1, late: true, picks: { STRK: 28, WYLT: 21, SHRA: 14, UMBR: 12, WAYN: 9, BIOT: 8, ANHM: 4, BRGS: 2.5, TRAT: 1.5, PTRC: 9, ALFD: 5, EBM: 4 }, about: '곡물 보험에서 시작한 지주회사예요. 몇 종목만 골라 아주 오래 들고 가요.' },
  { key: 'nyunion', name: '뉴욕 연합은행', type: '은행', sizeT: 3.0, turn: 0.05, chase: 0.05, step: 0.01, tilt: { names: { STRK: 1.2, WYLT: 1.2 } }, about: '고객이 맡긴 자산을 신탁으로 굴려요. 큰 종목 위주이고 변화가 작아요.' },
  { key: 'republic', name: '행성간 공화국 투자기금', type: '국부펀드', sizeT: 2.6, turn: 0.1, chase: 0.4, step: 0.03, tilt: { sectors: { SPC: 2.6, DEF: 1.3, RES: 0.8 }, rest: 0.2 }, about: '우주와 조선 회사를 중심으로 담아요. 외곽 성계의 긴장이 커지면 국방주를 늘려요.' },
  { key: 'europe', name: '유럽 연기금', type: '연기금', sizeT: 2.4, turn: 0.06, chase: -0.15, step: 0.02, tilt: { names: { UMBR: 1.8, WYLT: 1.6, MLTC: 0.4, VSKA: 0, KTAO: 0, BALM: 0, ARQB: 0, EBM: 2, WNS: 1.6, TSUN: 0, KNDC: 0 } }, about: '유럽 도시들의 공동 연기금이에요. 무기 전문 회사는 담지 않아요.' },
  { key: 'capnote', name: '캐피털 노트 시큐리티즈', type: '마켓메이커', sizeT: 2.0, turn: 0.35, chase: 0, step: 0, tilt: {}, options: 'mm', about: '사고파는 호가를 대는 회사예요. 거래에 쓰는 재고라서 늘고 줄어도 전망으로 보기는 어려워요.' },
  { key: 'arsbank', name: '아라사카 은행', type: '은행', sizeT: 1.8, turn: 0.09, chase: 0.1, step: 0.04, picks: { KUAT: 30, WYLT: 18, ANHM: 14, STRK: 12, LUCH: 9, VISK: 8, RDA: 7, TRAT: 2, EBM: 6, KNDC: 2, WNS: 3 }, about: '돈을 빌려준 회사의 지분도 함께 갖는 일본계 은행이에요. 계열사 아라사카 캐피털의 몫까지 대신 신고해요.' },
  { key: 'labor', name: '재건 노동자연금', type: '연기금', sizeT: 1.6, turn: 0.05, chase: -0.15, step: 0.02, tilt: { sectors: { CIV: 7, NRG: 1.5, DEF: 0.4 }, rest: 0.6 }, about: '건설과 인프라 노조의 연금이에요. 도시 재건 회사의 비중이 유난히 커요.' },
  { key: 'clan', name: '인터갤럭틱 은행 클랜', type: '은행', sizeT: 1.3, turn: 0.16, chase: 0.5, step: 0.05, late: true, picks: { KUAT: 24, RDA: 20, ANHM: 16, BRAY: 14, ORCA: 9, ARQB: 7, BALM: 6, LUCH: 4, ORBA: 6, SOVO: 8 }, about: '산 힐이 이끄는 외곽 성계의 은행이에요. 시장은 이곳의 군수주 비중을 독립 성계 연합의 속내로 읽어요.' },
  { key: 'ncquant', name: '나이트시티 퀀트', type: '퀀트', sizeT: 0.8, turn: 0.75, chase: 0.3, step: 0, exit: -1.2, late: true, tilt: {}, about: '초단타와 차익거래를 하는 회사예요. 분기 마지막 날의 모습일 뿐이라 매번 크게 바뀌어요.' },
  { key: 'gotham', name: '고담 이벤트 파트너스', type: '행동주의', sizeT: 0.6, turn: 0.35, chase: -0.2, step: 0.08, exit: -0.7, late: true, picks: { SHRA: 25, BIOT: 18, VISK: 14, BALM: 14, DPHI: 10, LUCH: 10, OSCP: 9, ORCA: 9, VSKA: 7, PTRC: 8, SOVO: 5, QDRA: 4 }, about: '분할, 합병, 증자를 노리는 행동주의 펀드예요. 지분이 드러나면 회사에 요구가 뒤따르곤 해요.' },
  { key: 'aurora', name: '오로라 매크로', type: '헤지펀드', sizeT: 0.5, turn: 0.3, chase: 0.6, step: 0.05, exit: -1.3, late: true, picks: { RDA: 35, KUAT: 20, BRAY: 15, STRK: 15, ORCA: 15, PTRC: 10, SOVO: 12, OTEC: 4 }, about: '원자재와 통화에 크게 거는 펀드예요. 본업인 선물은 공시에 나오지 않아 일부만 보여요.' },
  { key: 'spencer', name: '스펜서 가문 신탁', type: '가문 자산', sizeT: 0.5, turn: 0.04, chase: 0, step: 0.06, picks: { UMBR: 74, BIOT: 12, HELX: 8, INGT: 6 }, about: '엄브렐러를 세운 스펜서 가문의 재산을 관리해요. 헬릭스 지분도 많아서 뒷말이 나와요.' },
  { key: 'theme', name: '테마 웍스', type: 'ETF', sizeT: 0.4, turn: 0.14, chase: 0.35, step: 0, tilt: { sectors: { SPC: 1.5, CIV: 2 }, rest: 0.7 }, about: '재건, 외계 개척 같은 테마 ETF를 운용해요. 투자자 돈이 들어오고 나가는 대로 움직여요.' },
  { key: 'waynefdn', name: '웨인 재단', type: '재단', sizeT: 0.3, turn: 0.05, chase: 0, step: 0.05, picks: { BRGS: 25, STRK: 25, VISK: 20, TRAT: 15, BIOT: 15, REOM: 3, ALFD: 6 }, about: '고담 재건과 의료에 투자하는 재단이에요. 웨인 엔터프라이즈 주식은 갖지 않아요.' },
  { key: 'colbridge', name: '콜브리지 대학 기금', type: '대학 기금', sizeT: 0.06, turn: 0.12, chase: 0.1, step: 0.05, exit: -1.9, picks: { BRAY: 30, CYDY: 25, BLKM: 20, STRK: 15, APTS: 10, ZETA: 10, KRSH: 12, MCRT: 6, DLMN: 3 }, about: '규모는 작지만 기술 회사를 일찍 알아보기로 유명해요.' },
  { key: 'redline', name: '레드 라인 리서치', type: '공매도', sizeT: 0.05, turn: 0.3, chase: 0, step: 0, late: true, options: 'puts', about: '공매도 보고서를 내는 곳이에요. 공매도는 공시에 나오지 않고 풋옵션만 보여서, 다음 표적을 짐작하게 해요.' },
];

const corp = (key: string, name: string, about: string, stakes: Record<string, number>): Institution => ({ key, name, type: '상장사', about, stakes, sizeT: 0, turn: 0.07, chase: 0, step: 0.12, late: true });

const CORPS: Institution[] = [
  corp('STRK', '스타크 인더스트리', '아크 원자로를 놓을 도시와 연구소의 지분을 갖고 있어요.', { VISK: 0.03, BLKM: 0.04, WAYN: 0.01 }),
  corp('WYLT', '웨이랜드 유타니', '루청 지분 때문에 인수설이 나올 때마다 이름이 오르내려요.', { LUCH: 0.06, OMNC: 0.04 }),
  corp('KUAT', '쿠앗 드라이브 야드', '달 소재와 궤도 물류를 대는 회사의 지분을 갖고 있어요.', { DPHI: 0.05, ORCA: 0.03 }),
  corp('ARSK', '아라사카', '은행이 돈을 빌려준 회사에 본사도 투자해요. 은행 몫은 아라사카 은행이 따로 신고해요.', { VISK: 0.02, TRAT: 0.03, LUCH: 0.01 }),
  corp('RDA', 'RDA', '언옵테늄을 내리는 하이포트를 지키려고 오르카 지분을 들고 있어요.', { ORCA: 0.08, BLKM: 0.02, KUAT: 0.004 }),
  corp('UMBR', '엄브렐러', '사고 현장을 막는 보안 회사 헬릭스의 주주예요. 이해 충돌이라는 비판이 있어요.', { HELX: 0.07, INGT: 0.04 }),
  corp('MLTC', '밀리테크', '국방 AI 칩과 구급 회사의 지분을 갖고 있어요.', { CYDY: 0.01, TRAT: 0.02 }),
  corp('WAYN', '웨인 엔터프라이즈', '고담 재건에 필요한 물류와 구급 회사에 투자해요.', { BRGS: 0.02, TRAT: 0.03 }),
];

export const INSTITUTIONS: readonly Institution[] = [...INST, ...CORPS];
export const institutionOf = (key: string): Institution | undefined => INSTITUTIONS.find((x) => x.key === key);

/** 상장사가 새로 지분을 살 만한 상대와 두 회사가 얽힌 분야. 분기마다 하나쯤 고른다 (filings.ts) */
export const VENTURES: readonly [string, string, string][] = [
  ['STRK', 'DPHI', '원자로 제어용 신경망 칩'],
  ['STRK', 'APTS', '고밀도 에너지 실험'],
  ['STRK', 'ORCA', '궤도 발전 설비 운송'],
  ['WYLT', 'ORCA', '식민지 보급 화물'],
  ['WYLT', 'INGT', '외계 생물 표본 연구'],
  ['WYLT', 'TRAT', '식민지 응급 의료'],
  ['KUAT', 'LUCH', '달 조선소 부지'],
  ['KUAT', 'CYDY', '함선 자동 항법'],
  ['ARSK', 'HELX', '연구 시설 경비'],
  ['ARSK', 'APTS', '실험실 자동화'],
  ['RDA', 'TRAT', '광산 구급'],
  ['RDA', 'BIOT', '외계 식물 종자 연구'],
  ['UMBR', 'TRAT', '응급 의약품'],
  ['UMBR', 'BLKM', '격리 실험 설비'],
  ['MLTC', 'VSKA', '보병 장갑'],
  ['MLTC', 'HELX', '군 시설 경비'],
  ['WAYN', 'VISK', '도시 재건'],
  ['WAYN', 'OSCP', '병원용 의약품'],
];

/** 나이트시티에서 옮겨 온 회사가 상대인 짝. 모두 상장한 2027년 1분기부터 고른다 (앞선 분기의 추첨은 그대로 둔다) */
export const LATER_VENTURES: readonly [string, string, string][] = [
  ['STRK', 'REOM', '전기 구급차 전지'],
  ['STRK', 'QDRA', '전기 스포츠카 전지'],
  ['WYLT', 'ORBA', '식민지 인력 수송'],
  ['KUAT', 'MCRT', '함대 연산기'],
  ['ARSK', 'WNS', '은행 정보 단말'],
  ['ARSK', 'KNDC', '경호대 도검'],
  ['RDA', 'OTEC', '심해 채굴 장비'],
  ['UMBR', 'DYNL', '이식 거부 억제제'],
  ['UMBR', 'KRSH', '인공 안구 이식 수술'],
  ['MLTC', 'TSUN', '강화복용 레일건'],
  ['MLTC', 'PTRC', '비행체 연료'],
  ['MLTC', 'NFTF', '전장 중계 장비'],
  ['WAYN', 'NCRP', '도시 재개발'],
  ['WAYN', 'REOM', '저가 구급'],
];

/** 이름을 따로 적지 않는 나머지 제출 기관이 갖는 몫 (유통 주식 대비) */
export const OTHERS_OF_FLOAT = 0.23;
/** 레드 라인이 풋을 살 만한 종목 (정부 지배 회사는 뺀다) */
export const PUT_TARGETS = ['MLTC', 'WAYN', 'CYDY', 'OSCP', 'TYRL', 'LUCH', 'APTS', 'KTAO', 'DPHI', 'VISK', 'INGT', 'ORCA'];
/** 연합 정부가 가져서 기관이 살 수 없는 몫 */
export const GOV_STAKE: Record<string, number> = { BRGS: 0.51 };
