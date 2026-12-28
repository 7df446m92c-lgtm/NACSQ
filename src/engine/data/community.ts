// 커뮤니티 글쓴이: 고정 닉네임, 프로필 배지, 익명 닉네임 재료. 글과 댓글 대본은 engine/talk/에 있다.

/** 자주 보이는 고정 닉네임. tickers = 주로 드나드는 종목 */
export interface Persona {
  key: string;
  nicks: string[];
  tickers: string[];
}

export const PERSONAS: Persona[] = [
  {
    key: 'nc',
    nicks: ['NC불나방', '풀매수장인', '크롬심장'],
    tickers: ['ARSK', 'MLTC', 'KANG', 'TRAT', 'ZETA', 'KRSH', 'DYNL', 'REOM', 'QDRA', 'DLMN'],
  },
  {
    key: 'gotham',
    nicks: ['고담할배_배당받음', '웨인20년차'],
    tickers: ['WAYN', 'BRGS', 'BIOT', 'NCRP', 'EBM', 'ALFD'],
  },
  {
    key: 'midgar',
    nicks: ['7번가슬럼출신', '마황충전중'],
    tickers: ['SHRA', 'STRK'],
  },
  {
    key: 'mars',
    nicks: ['레드프로미스3년차', '화성간다'],
    tickers: ['LUCH', 'BRAY', 'ORCA', 'ORBA'],
  },
  {
    key: 'porter',
    nicks: ['택배왔습니다_샘', '카이랄망순찰'],
    tickers: ['BRGS'],
  },
  {
    key: 'pension',
    nicks: ['월급날NACQ적립', '차트안봄'],
    tickers: [],
  },
  {
    key: 'commodity',
    nicks: ['화물선기다리는중', 'VIB만바라봄', '와칸다포에버_유학중'],
    tickers: ['RDA', 'ORCA', 'PTRC', 'SOVO', 'OTEC'],
  },
  {
    key: 'conspiracy',
    nicks: ['LV426신호들림', '라쿤각', '라쿤시티출근러'],
    tickers: ['UMBR', 'WYLT', 'CYDY', 'NWCH', 'NCRP', 'NFTF', 'WNS'],
  },
  {
    key: 'military',
    nicks: ['베너터급덕후', '건담은아님', '코랄냄새맡음'],
    tickers: ['KUAT', 'ANHM', 'ARQB', 'BALM', 'TSUN', 'KNDC'],
  },
  {
    key: 'omnic',
    nicks: ['옴닉도사람이다'],
    tickers: ['OMNC', 'VSKA', 'DLMN', 'SCHO', 'MCRT'],
  },
  {
    key: 'meme',
    nicks: ['APTS로인생역전', '우주로간다🚀'],
    tickers: ['APTS', 'HELX', 'INGT', 'BLKM'],
  },
  {
    key: 'pandora',
    nicks: ['판도라에서3년캠'],
    tickers: ['RDA'],
  },
];

/** 갤러리식 익명 닉네임 뒤에 붙는 도시 코드 */
export const CITY_CODES = ['NC', 'GT', 'MG', 'RC', 'NY', 'LA', 'CK', 'SH', 'PH', 'AN', 'BM'];
export const GAL_ANON = ['ㅇㅇ', 'ㅇㅇ', 'ㅇㅇ', '갤러', '개미'];

/** 토스식 닉네임: 형용사 + 동물 */
export const NICK_ADJ = ['느긋한', '용감한', '배고픈', '졸린', '행복한', '조용한', '반짝이는', '수줍은', '단단한', '성실한', '날쌘', '꼼꼼한', '씩씩한', '차분한', '엉뚱한', '다정한', '부지런한', '똑똑한', '귀여운', '신중한'];
export const NICK_NOUN = ['수달', '펭귄', '고양이', '여우', '판다', '다람쥐', '부엉이', '고래', '호랑이', '너구리', '알파카', '거북이', '햄스터', '코알라', '돌고래', '사슴', '오리', '물개', '치타', '두더지'];

/** 프로필 배지와 나올 확률 */
export const BADGES: [string, number][] = [
  ['수익 상위 1%', 0.03],
  ['수익 상위 5%', 0.07],
  ['1억대 자산가', 0.06],
  ['5억대 자산가', 0.02],
  ['10억대 자산가', 0.007],
];
