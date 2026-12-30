# ETF

`src/engine/data/etfs.ts`에 상품을 한 개씩 적으면 목록(`#/etf`), 종목 화면(`#/s/티커`), 검색, 관심 종목, 가격 알림에 자동으로 나옵니다. 가격은 `src/engine/etf.ts`가 기초자산에서 계산합니다. 가격은 시장 상태에 저장하지 않습니다. 다만 출시한 뒤에는 순자산(`aumT`)과 배수(`lev`)가 마감 전 종목 흐름과 기사에 쓰이므로, 이 값을 고치거나 배수 상품을 더하면 `WORLD.version`을 올립니다.

## 새해 출시

NACSQ에는 2027년 전까지 ETF가 없습니다. 새해 기념으로 29종이 한꺼번에 나옵니다. 날짜와 크기는 `src/engine/etfPlan.ts`, 기사와 주가 영향은 `src/engine/etfNews.ts`, 커뮤니티 대본은 `src/engine/talk/etfTalk.ts`에 있습니다.

| 한국 시각 | 일 |
|---|---|
| 12월 31일 22:00 | 거래소 발표. 이때부터 달력에 첫 거래일이 보입니다 |
| 12월 31일 22:50 ~ 1월 1일 03:50 | 노바 보수, 오버클럭 배수 상품, NSEC 위험 안내, 테마 구성 종목 |
| 1월 2일 0:00 · 1월 3일 21:00 | 투자 공부 기사 · 하루 전 안내 |
| 1월 4일 23:30 | 첫 거래 (정규장만). 데이마켓·프리마켓은 다음 거래일부터 |
| 1월 5일 · 9일, 매달 말 | 거래대금 결과. 숫자는 화면의 ETF 거래대금과 같은 식입니다 |
| 3월 20일 06:00 | 첫 정기 변경 |

- 기준가(`price`)는 12월 31일 종가 때의 순자산가치입니다. 출시 전 화면은 기준가, 출시일, 담을 종목만 보여 주는 미리 보기입니다. 시장 참여자(기사·커뮤니티·달력)는 발표 뒤에 압니다
- 순자산은 `aumT`의 10%로 시작해 1년쯤 걸려 채워집니다. 거래대금은 첫날 주식 거래대금의 15% 안팎, 자리를 잡으면 3분의 1쯤입니다
- 주가 영향: 발표 때 전 종목에 +0.35%, 단일 종목 상품의 기초 종목인 스타크 +1.0%·사이버다인 +1.6%, 테마에 담길 작은 회사 +0.5~1.2%의 충격이 들어가고 며칠에 걸쳐 절반을 되돌립니다. 출시일에는 전 종목 +0.25%, 스타크 -0.5%·사이버다인 -0.8%입니다
- 배수 ETF는 정규장 마지막 30분에 그날 등락과 같은 방향으로 종목을 사고팝니다(배수 × (배수 − 1) × 순자산 × 등락). 한 종목의 하루 거래대금 15%를 넘지 않고, 움직인 값의 절반은 다음 날 되돌립니다. 출시하고 석 달 동안 한 종목에 0.5%를 넘지 않았습니다

## 상품과 참고한 미국 ETF

현실 티커는 화면에 내보내지 않습니다.

| 종류 | 티커 | 이름 | 참고 |
|---|---|---|---|
| 지수 | NACQ | 노바 NACSQ 컴포지트 ETF | VOO, QQQ |
| 지수 | NEQL | 노바 NACSQ 동일가중 ETF | RSP |
| 레버리지 | NACU · NACL | 오버클럭 NACSQ 2배 · 3배 ETF | QLD · TQQQ |
| 레버리지 | NACS · NACD | 오버클럭 NACSQ 인버스 · 3배 인버스 ETF | PSQ · SQQQ |
| 레버리지 | TEKL | 오버클럭 기술주 3배 ETF | SOXL |
| 레버리지 | STRL · CYDL | 오버클럭 스타크(STRK) · 사이버다인(CYDY) 2X ETF | NVDL 같은 단일 종목 2배 |
| 업종 | XTEC · XSPC · XDEF · XNRG · XBIO · XCIV | 노바 ○○ 섹터 ETF 6종 | XLK 등 SPDR 업종 ETF |
| 테마 | ROBX | 테마웍스 로봇·인조인간 ETF | BOTZ |
| 테마 | MECH | 테마웍스 기동병기 ETF | 방산 테마 ETF |
| 테마 | RBLD | 테마웍스 재건 인프라 ETF | PAVE |
| 테마 | XENO | 테마웍스 외계 개척 ETF | URA, 우주 테마 ETF |
| 테마 | MEGA | 테마웍스 메가코프 TOP10 ETF | 초대형주 ETF |
| 배당·채권 | NDIV | 노바 NUCA 배당주 ETF | SCHD |
| 배당·채권 | NACY | 하이포트 NACSQ 프리미엄 인컴 ETF | JEPQ, QYLD |
| 배당·채권 | NTEN | 노바 연합 국채 10년 ETF | IEF, TLT |
| 원자재·변동성 | VIBE · UNOB · OILN | 하이포트 비브라늄 · 언옵테늄 · 원유 선물 ETF | USO |
| 원자재·변동성 | VIBL · UNOL | 오버클럭 비브라늄 · 언옵테늄 2X ETF | 원자재 2배 ETF |
| 원자재·변동성 | NVXY | 오버클럭 NVX 단기선물 ETF | VXX |

자료에서 확인한 값(2026년): TQQQ 0.82%·약 373억 달러, SOXL 0.75%, QQQ 0.20%, BOTZ 0.68%, PAVE 0.47%, URA 0.69%, SCHD 0.06%·분배율 약 3.3%, JEPQ 0.35%, QYLD 0.60%. 나머지(XLK, RSP, SQQQ, NVDL, USO, VXX, TLT 등)는 출처로 확인하지 않은 대략의 값을 참고했습니다. 순자산은 NACSQ 시장 크기에 맞게 정한 창작 값입니다.

- 레버리지: https://www.etf.com/sections/news/leveraged-etfs-2026-how-they-work-best-funds-and-risks-you-cant-ignore
- 로봇: https://www.globalxetfs.com/funds/botz
- 대형 지수: https://www.etf.com/sections/features/10-biggest-etfs-us
- 테마: https://www.etf.com/sections/news/top-thematic-etfs-best-funds-theme-investing-2026
- 배당: https://www.etf.com/sections/etf-basics/schd-vs-jepi-dividend-growth-or-monthly-income
- 커버드콜: https://www.etf.com/sections/news/what-covered-call-etf

## 티커 짓는 법

미국 ETF처럼 기초 종목이나 지수의 앞 글자를 남기고 끝 글자로 방향을 나타냅니다. 숫자는 넣지 않습니다.

| 끝 글자 | 뜻 | 미국 예 | NACSQ |
|---|---|---|---|
| L | Long. 배수로 오름에 건다 | NVDA → NVDL, TSLA → TSLL, SPXL, SOXL | STRK → STRL, CYDY → CYDL, NACL(3배), TEKL(3배), VIBL, UNOL |
| U | Ultra·Up. 2배 | NVDU, AAPU, PALU | NACU(2배) |
| S | Short. 내림에 건다 | TSLS(−1배), SOXS(−3배) | NACS(−1배) |
| D | Down. 내림에 건다 | AAPD(−1배), NVD(−2배) | NACD(−3배) |
| X로 시작 | 업종 ETF | XLK, XLE | XTEC, XDEF 등 |

- 근거: https://direxion.com/single-stock-leveraged-etfs , https://www.proshares.com/our-etfs/find-leveraged-and-inverse-etfs , https://www.etf.com/sections/features/guide-leveraged-and-inverse-etfs
- 배수까지 정해진 글자는 없습니다. 같은 S가 −1배(TSLS)와 −3배(SOXS)에 모두 쓰입니다. 배수는 이름과 아이콘으로 알려 줍니다

## 이름과 아이콘

- 이름은 토스증권처럼 "운용사 + 상품 + ETF"로 짓습니다. 지수·업종 레버리지는 "3배", 인버스는 "3배 인버스", 단일 종목은 "회사(티커) 2X"를 붙입니다. 목록에서는 티커를 위에, 이름을 아래에 둡니다
- 아이콘은 운용사 색 타일에 흰 기호 하나입니다(`src/ui/etf/EtfLogo.tsx`의 `ART`). 레버리지·인버스는 배수 글자(3x, 인버스, 인버스 3x)만 쓰고, 색은 기초자산마다 `LEV_BG`에서 정합니다. `ART`에 없으면 티커 글자가 나옵니다

## 계산 규칙

- 오늘 가격 = 전 거래일 종가 × (1 + 배수 × 기초자산의 하루 수익률) × (1 − 하루 비용). 비용은 보수, 배수를 맞추는 이자, 선물을 갈아타는 비용입니다
- 레버리지는 매일 배수를 다시 맞추므로 오르내림이 반복되면 손실이 쌓입니다
- 종목 묶음은 3·6·9·12월 셋째 금요일 마감 뒤 비중을 다시 맞춥니다. 새 상장사는 63거래일이 지난 뒤 정기 변경부터 들어갑니다. 상장 전 회사는 구성 종목에 나오지 않습니다
- 가격과 수익률은 분배금을 뺀 값입니다. 분배율은 상품정보에만 나옵니다
- 순자산가치와 시장 가격의 차이(괴리)는 만들지 않습니다
- 배수 ETF의 마감 전 매매만 종목을 움직입니다. 나머지 ETF 거래는 움직이지 않습니다

## 새 ETF 추가

1. `data/etfs.ts`의 `ETFS`에 넣습니다. `track`이 기초자산입니다: `index`, `stock`, `basket`(업종·테마·동일가중·시총 상위·배당), `fut`, `bond`, `nvx`, `call`
2. `price`는 출시 기준가입니다. 지금은 모든 상품의 출시일이 같습니다. 나중에 따로 내려면 `etfPlan.ts`의 날짜를 상품마다 두도록 바꿉니다
3. 상장된 회사의 티커와 겹치지 않게 하고 `npx vitest run tests/etf.test.ts tests/etfLaunch.test.ts`를 돌립니다

아직 없는 것: NACSQ 100 ETF(상장사 100곳이 되어 지수가 출범하면 추가), 달러 ETF NUDX(달러 지수가 엔진에 없음).
