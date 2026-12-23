// 기업 개요 탭: 영문 이름(30개사 보고서 법인명), 대표 인물(세계관 기획서 9장), 짧은 회사 소개.
// 원작이 경영진을 정하지 않은 곳은 leader를 비워 둔다.
import { listingTable } from '../listings';

export interface Profile {
  en: string;
  leader?: string;
  about: string;
}

export const PROFILES: Record<string, Profile> = {
  STRK: { en: 'Stark Industries', leader: '페퍼 포츠 CEO · 토니 스타크 창업자', about: '아크 원자로로 도시 전력망을 바꾼 에너지·기술 기업. 원래 무기 회사였지만 지금은 원자로 구독 매출이 방산을 넘어섰고, 수트와 자동화 기술도 판다.' },
  WYLT: { en: 'Weyland-Yutani Corporation', about: '대기 정화기와 외계 식민지 건설, 인조인간을 만드는 우주 개척 대기업. "더 나은 세상을 만든다"를 내걸지만 LV-426을 둘러싼 의혹이 따라다닌다.' },
  KUAT: { en: 'Kuat Drive Yards', leader: '오넨 쿠앗 3세 회장', about: '궤도 조선소에서 연합 함대와 하이퍼드라이브 선박을 짓는 조선사. 수주 잔고가 많고, 외곽 성계 긴장이 커질수록 주문이 몰린다.' },
  ARSK: { en: 'Arasaka Corporation', leader: '사부로 아라사카 회장', about: '보안·은행·제조를 아우르는 가문 지배 대기업. 나이트시티 금융의 중심이고, 밀리테크와는 오랜 앙숙이다.' },
  RDA: { en: 'Resources Development Administration', about: '판도라에서 언옵테늄을 독점 채굴하는 자원 개발 회사. UNO 가격이 곧 실적이고, 판도라 현지 정세가 가장 큰 변수다.' },
  BRAY: { en: 'Clovis Bray', about: '화성과 유로파에 연구 기지를 둔 첨단 연구 기업. 엑소 의식 이식과 워마인드, 합성 초전도체 연구로 알려져 있다.' },
  ANHM: { en: 'Anaheim Electronics, Inc.', leader: '멜라니 휴 카바인 회장', about: '기동 병기와 전자 부품을 만드는 달·지구 양쪽 기반 제조사. 어느 진영에든 파는 장사꾼이라는 평을 듣는다.' },
  MLTC: { en: 'Militech International Armaments', about: '연합군 최대 조달업체. 소화기부터 차량까지 지상군 장비를 대고, 정계와의 인맥이 두텁다.' },
  UMBR: { en: 'Umbrella Corporation', leader: '오즈웰 스펜서 창업자', about: '의약품과 백신 1위 제약사. 라쿤시티를 특허장 도시로 두고 있으며, 뒤로는 생물무기 연구 의혹이 끊이지 않는다.' },
  SHRA: { en: 'Shinra Electric Power Company', leader: '루퍼스 신라 부사장', about: '미드가르를 중심으로 마황 전력을 공급하는 전력 회사. 배당이 높은 가치주지만 아크 원자로에 점점 밀리고 있다.' },
  CYDY: { en: 'Cyberdyne Systems Corporation', leader: '마일스 다이슨 연구 책임자', about: '신경망 칩과 국방 AI를 만드는 기술 기업. 성장 기대가 큰 만큼 AI 안전 논란에도 민감하다.' },
  WAYN: { en: 'Wayne Enterprises', leader: '루시우스 폭스 CEO · 브루스 웨인 지배주주', about: '고담 재건과 응용과학을 맡은 종합 기업. 사업이 넓게 퍼져 있어 주가 변동이 작은 방어주로 꼽힌다.' },
  TYRL: { en: 'Tyrell Corporation', leader: '엘든 타이렐 창업자', about: '넥서스 리플리컨트를 만드는 생명공학 기업. 대정전 이후 규제를 받으며 다시 일어서는 중이다.' },
  LUCH: { en: 'Lucheng Interstellar', about: '달 기지와 화성 테라포밍(레드 프로미스)을 하는 우주 개척 기업. 개척 일정이 주가를 크게 흔드는 성장주다.' },
  BIOT: { en: 'Biotechnica', leader: '마르타 벨라스케스 CEO', about: '유전자 곡물과 CHOOH2 연료를 만드는 농업·바이오 기업. 식량과 연료 수요를 함께 탄다.' },
  ARQB: { en: 'Arquebus Corporation', about: '에너지 무장 AC와 코랄 연구로 성장한 방산 기업. 루비콘 3 소식에 가장 크게 움직인다.' },
  ORCA: { en: 'Orca Aerospace Company', leader: '이산 레예스 설립자·CEO', about: '태평양 궤도 엘리베이터를 운영하고 UNO 화물을 하역하는 우주 물류 기업. 비전은 크고 일정은 자주 늦어진다.' },
  BALM: { en: 'Balam Industries', about: '실탄 무장과 중장갑 AC를 만드는 방산 기업. 코랄 경쟁에서 아르카부스에 밀리는 중이다.' },
  VISK: { en: 'Vishkar Corporation', leader: '시메트라 수석 건축가', about: '하드라이트 건축으로 계획도시를 짓는 건설 기업. NUCA 재건 예산과 함께 움직인다.' },
  OMNC: { en: 'Omnica Corporation', about: '옴닉과 옴니움 자동화 설비를 만드는 회사. 옴닉 사태 뒤 해산됐다가 감독신탁 아래 재상장했다.' },
  BRGS: { en: 'Bridges', leader: '다이하드맨 국장', about: '카이랄 네트워크로 도시 사이 물류를 잇는 반관반민 기업. 연합 정부가 지분 51%를 갖고 있다.' },
  KANG: { en: 'Kang Tao', leader: '천웨이란 회장', about: '스마트 무기와 유도탄을 만드는 방산 기업. 수출을 공격적으로 늘리며 아라사카·밀리테크를 도발한다.' },
  DPHI: { en: 'Delphi Corporation', leader: '토비아스 렌 CEO', about: '달 소재 프린팅과 M4 워커를 만드는 달 기반 제조사. 발표는 짧고 건조한 편이다.' },
  VSKA: { en: 'Volskaya Industries', leader: '카탸 볼스카야 CEO', about: '스뱌토고르 방어 기체와 중공업 설비를 만드는 기업. 옴닉 위협이 커질 때마다 주문이 늘어난다.' },
  OSCP: { en: 'Oscorp Industries', leader: '노먼 오스본 대표', about: '화학·생명공학 기업. 지배주주의 독단 경영이 늘 할인 요인이다.' },
  BLKM: { en: 'Black Mesa', about: '이론·응용 물리를 연구하는 연구 기업. 연합 정부가 특별주를 갖고 있다.' },
  TRAT: { en: 'Trauma Team International', leader: '아이린 오코너 CEO', about: '회원제로 운영하는 무장 구급 서비스 기업. "플래티넘 회원은 3분 안에"가 대표 문구다.' },
  APTS: { en: 'Aperture Science, Inc.', leader: '케이브 존슨 창업자', about: '포털 장치와 실험 시설을 운영하는 연구 기업. 변동성이 크고 사고 소식에 약하다.' },
  INGT: { en: 'International Genetic Technologies', leader: '존 해먼드 창업자', about: '멸종 생물 복원과 클론 배양 기술을 가진 생명공학 기업. 이슬라 누블라 시설 소식에 민감하다.' },
  HELX: { en: 'Helix Security International', about: '격리 시설 방호와 위험 통제를 맡는 보안 기업. 재난이 커질수록 수요가 는다.' },
  // 신규 상장사 (listings/)
  ...listingTable((l) => l.profile),
};
