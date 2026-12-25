// 주말·휴장일에 나오는 읽을거리 기사. 현실의 주말 뉴스처럼 공시·지표 대신 인터뷰, 현장 취재, 기획, 도시 소식이 주를 이룬다.
// 주가에 영향을 주지 않는다(충격 0). 자리표는 newsTemplates.ts와 같고, 조사는 받침에 맞게 바뀐다.
import type { Biz } from './companyTraits';

/** 커뮤니티 사안 이름 (talk/restTalk.ts) */
export type RestKind = 'featpeople' | 'featfield' | 'featdeep' | 'featcity' | 'feathol' | 'weekahead' | 'weekrecap' | 'holnotice';

export interface CompanyFeature {
  h: string;
  b: string;
  kind: RestKind;
  need?: Biz[];
  avoid?: Biz[];
  /** 이름이 알려진 대표가 있는 회사만 */
  boss?: boolean;
}

export const COMPANY_FEATURES: CompanyFeature[] = [
  { h: '[인터뷰] {who} "실패한 첫 시제품이 아직 책상 위에 있다"', b: '{name} 초창기 이야기를 길게 꺼냈다. 새 사업 계획에는 답하지 않았다.', kind: 'featpeople', boss: true, avoid: ['gov', 'utility', 'mining'] },
  { h: '[인물] {name} 신입으로 들어와 {site} 책임자까지', b: '입사 28년 차 현장 책임자의 이야기다. "고장 소리만 들어도 어디인지 안다"고 말했다.', kind: 'featpeople', need: ['plant', 'mining'] },
  { h: '[인물] {name} 퇴직자들이 {city}에 차린 정비소', b: '은퇴한 기술자 여섯 명이 동네 기계를 무료로 고쳐 준다. 예약은 두 달 치가 찼다.', kind: 'featpeople', need: ['product', 'plant'] },
  { h: '[인터뷰] {name} 야간 근무 12년 차 "새벽 세 시가 제일 조용하다"', b: '{site}에서 밤을 지키는 직원의 하루를 따라갔다.', kind: 'featpeople' },
  { h: '[인물] {name} 연구원, 퇴근 뒤엔 동네 과학 교실 선생님', b: '주말마다 아이들에게 간단한 실험을 가르친다. 지금까지 300명 넘게 거쳐 갔다.', kind: 'featpeople', need: ['research', 'pharma', 'product'] },
  { h: '[현장] {name} {site}, 주말에도 불 켜진 교대 근무', b: '주말 근무조는 평일의 절반 인원으로 돌아간다. 식당 메뉴는 주말에 하나 더 나온다.', kind: 'featfield', need: ['plant'] },
  { h: '[현장] {name} {site} 견학 프로그램, 예약 한 달 치 마감', b: '한 달에 두 번 토요일에만 문을 연다. 회사는 회차를 늘릴지 검토한다.', kind: 'featfield', need: ['plant', 'research'] },
  { h: '[현장] {name} 고객센터의 주말… 가장 많은 질문은 "월요일에 되나요"', b: '주말 문의는 평일의 3분의 1 수준이다. 급한 장애는 당직 기술자가 바로 나간다.', kind: 'featfield', need: ['service', 'finance'] },
  { h: '[현장] 문 닫은 {site}, 주말엔 정비팀 시간', b: '평일에 세울 수 없는 설비를 점검한다. 월요일 새벽에 다시 돌린다.', kind: 'featfield', need: ['plant'], avoid: ['utility'] },
  { h: '[현장] {name} 채굴 현장의 식수는 어디서 오나', b: '하루 두 번 급수차가 들어간다. 물 재활용 설비는 지난해 두 배로 늘었다.', kind: 'featfield', need: ['mining'] },
  { h: '[기획] {name}와 {rival}, 같은 시장 다른 길', b: '두 회사의 연구 방향과 고객 구성을 비교했다. {name}는 {item}에, {rival}는 고객 폭을 넓히는 데 힘을 준다.', kind: 'featdeep', avoid: ['mining', 'gov'] },
  { h: '[기획] {item} 하나가 고객에게 가기까지', b: '{site}에서 시작해 검사와 포장, 운송까지 거치는 과정을 따라갔다.', kind: 'featdeep', need: ['product'], avoid: ['research'] },
  { h: '[기획] {name}의 가장 큰 고객은 누구인가', b: '{client} 쪽과 거래가 어떻게 시작됐는지 옛 계약과 당시 관계자 말을 모았다.', kind: 'featdeep' },
  { h: '[기획] 숫자로 본 {name}… 직원은 어디에 가장 많나', b: '본사와 다른 사업장의 인력 구성을 정리했다. 최근 3년은 연구직이 가장 많이 늘었다.', kind: 'featdeep', avoid: ['gov'] },
  { h: '[써 보니] {name} {item}, 한 달 써 본 사람들의 평가', b: '만족도는 성능에서 높고 수리 대기 시간에서 낮았다. 사용자 40명에게 물었다.', kind: 'featdeep', need: ['product'], avoid: ['research', 'pharma', 'defense'] },
  { h: '[기획] {name}에서 가장 오래된 특허는 무엇일까', b: '연합 특허청 기록을 뒤졌다. 지금 제품에도 그때 구조가 일부 남아 있다.', kind: 'featdeep', need: ['product', 'research'] },
  { h: '{name} 직원 봉사단, 주말 {city} 집수리 나서', b: '낡은 주택의 지붕과 배관을 고쳤다. 다음 달에는 학교 두 곳을 찾는다.', kind: 'featcity', avoid: ['gov'] },
  { h: '{name}, {city} 주민 초청 가족의 날 행사', b: '회사 마당을 열고 작은 전시와 체험 부스를 꾸렸다. 참가비는 지역 도서관에 기부한다.', kind: 'featcity', avoid: ['mining'] },
  { h: '{name} 사내 야구팀, 도시 직장인 리그 결승 진출', b: '9회 말 역전승을 거뒀다. 결승 상대는 {rival} 팀이다.', kind: 'featcity', avoid: ['mining'] },
  { h: '{name} 후원 {city} 청소년 로봇 대회 열려', b: '중고등학생 60팀이 구조 로봇으로 겨뤘다. 우승팀은 연합 본선에 나간다.', kind: 'featcity', need: ['product', 'research', 'defense'] },
];

export interface CityFeature {
  h: string;
  b: string;
  kind: RestKind;
  source: string;
}

export const CITY_FEATURES: CityFeature[] = [
  { h: '고담 옛 항만 창고, 주말 시장으로 다시 문 열어', b: '재건 구역 상인 80팀이 첫 주말 장사를 했다. 매주 토요일과 일요일에 연다.', kind: 'featcity', source: '고담 가제트' },
  { h: '뉴욕 센트럴 구역 야외 영화제, 비 예보에도 만석', b: '재건 이전 영화 네 편을 상영한다. 마지막 회차는 새벽에 끝난다.', kind: 'featcity', source: '데일리 뷰글' },
  { h: '나이트시티 재팬타운 야시장, 새벽까지 북적', b: '시 당국은 주말 동안 자가용 출입을 막고 셔틀을 늘렸다.', kind: 'featcity', source: 'N54 뉴스' },
  { h: '미드가르 7번가 주민들이 만든 벽화 거리 공개', b: '석 달 동안 주민 120명이 그렸다. 밤에는 조명을 켠다.', kind: 'featcity', source: '브리지스 카이랄 속보' },
  { h: '캐피털 노트 시티 배달부 마라톤, 3만 명 달렸다', b: '참가자들은 짐 5kg을 메고 뛴다. 완주율은 82%였다.', kind: 'featcity', source: '브리지스 카이랄 속보' },
  { h: '주말 도시 간 이동 늘어… 노트 시티 연결 도로 곳곳 정체', b: '연합 교통청은 일요일 저녁이 가장 붐빌 것으로 본다. 우회로 두 곳을 열었다.', kind: 'featcity', source: '브리지스 카이랄 속보' },
  { h: '하이포트 전망대, 궤도 엘리베이터 야간 조명 시작', b: '주말 밤마다 두 시간씩 케이블을 따라 불을 밝힌다.', kind: 'featcity', source: '외곽 성계 방송' },
  { h: '그레인 벨트 수확 축제, 올해 최고 호박은 410kg', b: '지난해 기록을 12kg 넘었다. 우승자는 씨앗을 이웃과 나누겠다고 했다.', kind: 'featcity', source: '브리지스 카이랄 속보' },
  { h: '라쿤시티 산악 구조대, 주말 등산객에 안개 주의 당부', b: '아크레이 산지 등산로 두 곳은 해가 지면 닫는다.', kind: 'featcity', source: '라쿤 타임스' },
  { h: '달 폰 브라운 주말 관광선, 두 달 만에 운항 재개', b: '하루 세 번 뜬다. 창가 좌석은 이미 다음 달까지 찼다.', kind: 'featcity', source: '외곽 성계 방송' },
  { h: '와칸다 비르닌 자나 직물 시장, 외국인 방문객 첫 개방', b: '하루 200명만 예약으로 받는다. 전통 염색 체험도 할 수 있다.', kind: 'featcity', source: '브리지스 카이랄 속보' },
  { h: '화성 거주민 합창단, 지구와 동시 공연… 시차는 14분', b: '지구 쪽 화면에는 14분 늦게 노래가 도착했다. 관객은 끝까지 자리를 지켰다.', kind: 'featcity', source: '외곽 성계 방송' },
  { h: '[기획] 도시 연합 식탁 물가, 5년 전과 비교해 보니', b: '같은 장바구니를 열두 도시에서 채워 봤다. 채소보다 운송비 차이가 컸다.', kind: 'featdeep', source: '데일리 뷰글' },
  { h: '[기획] 카이랄망이 닿지 않는 마을의 하루', b: '우편은 일주일에 한 번 배달부가 들고 온다. 주민은 41명이다.', kind: 'featfield', source: '브리지스 카이랄 속보' },
  { h: '[기획] 언옵테늄 한 상자가 지구에 오기까지 40일', b: '판도라 광구에서 하이포트까지 화물이 거치는 일곱 단계를 정리했다.', kind: 'featdeep', source: '외곽 성계 방송' },
  { h: '[기획] 비브라늄은 왜 와칸다에서만 나올까', b: '운석 충돌 가설과 최근 지질 조사 결과를 함께 살폈다.', kind: 'featdeep', source: '데일리 뷰글' },
  { h: '[기획] 옴닉 이웃과 산 지 10년… 재건 단지의 변화', b: '층간 소음 다툼은 줄고 공동 텃밭이 생겼다. 주민 회의에는 옴닉 대표도 나온다.', kind: 'featdeep', source: '브리지스 카이랄 속보' },
  { h: '[기획] 도시마다 다른 전기 요금, 이유는 발전 방식', b: '마황, 아크 원자로, 태양광 비중에 따라 요금이 두 배까지 벌어진다.', kind: 'featdeep', source: '데일리 뷰글' },
  { h: '[인물] 폐허에서 책을 줍는 사람… 고담 이동 도서관 20년', b: '재건 구역을 돌며 모은 책이 1만 권을 넘었다.', kind: 'featpeople', source: '고담 가제트' },
  { h: '[인물] 궤도 엘리베이터 케이블을 손으로 살피는 점검원', b: '기계 점검이 끝난 구간도 마지막에는 사람이 확인한다. 하루 작업 시간은 네 시간이다.', kind: 'featpeople', source: '외곽 성계 방송' },
  { h: '[인물] 국경 없는 배달부, 도시 40곳을 걸어서 이었다', b: '가장 무거웠던 짐은 피아노 부품이었다고 말했다.', kind: 'featpeople', source: '브리지스 카이랄 속보' },
  { h: '[현장] 새벽 도매시장, 도시 식량이 모이는 네 시간', b: '트럭 900대가 들어왔다 해 뜨기 전에 빠져나간다.', kind: 'featfield', source: 'N54 뉴스' },
  { h: '[현장] 일요일의 하이포트, 화물 대신 갈매기', b: '주말에는 하역량이 평일의 4분의 1로 준다. 부두 식당 세 곳만 문을 연다.', kind: 'featfield', source: '외곽 성계 방송' },
  { h: '[현장] 재건 구역 주말 목공 교실, 대기자 200명', b: '폐자재로 의자와 책장을 만든다. 완성품 절반은 새 입주민에게 간다.', kind: 'featfield', source: '고담 가제트' },
];

/** 휴장일(공휴일)에만 나오는 기사. {hol} 휴장일 이름 */
export const HOLIDAY_FEATURES: CityFeature[] = [
  { h: '{hol} 맞은 노트 시티, 관공서·학교 쉬어… 카이랄망은 정상 운영', b: '연합 기관 민원 창구는 다음 근무일에 다시 연다. 응급실과 대중교통은 쉬는 날 일정으로 돌아간다.', kind: 'feathol', source: '브리지스 카이랄 속보' },
  { h: '{hol} 이동 행렬… 도시 간 노선 표 대부분 매진', b: '연합 교통청은 임시 노선 60편을 더 넣었다. 돌아오는 길은 저녁이 가장 붐빈다.', kind: 'feathol', source: '데일리 뷰글' },
  { h: '{hol}에도 일하는 사람들… 당직 기술자의 점심', b: '발전소와 병원, 배달 거점의 당직자를 만났다. "남들 쉴 때 조용해서 좋다"는 답이 많았다.', kind: 'feathol', source: '고담 가제트' },
  { h: '{hol} 연휴 문 여는 병원·약국, 연합 보건청 안내', b: '도시별 당직 병원 목록은 카이랄망에서 찾을 수 있다.', kind: 'feathol', source: '연합 보건청' },
  { h: '사진으로 보는 {hol}, 도시마다 다른 풍경', b: '뉴욕, 고담, 나이트시티, 미드가르에서 보내온 사진을 모았다.', kind: 'feathol', source: '데일리 뷰글' },
  { h: '{hol} 휴일 전력 사용량, 평일보다 크게 줄 전망', b: '공장과 사무실이 쉬는 영향이다. 가정용 사용은 저녁에 몰린다.', kind: 'feathol', source: '연합 에너지청' },
];
