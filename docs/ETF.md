# ETF

`src/engine/data/etfs.ts`에 상품을 한 개씩 적으면 목록(`#/etf`), 종목 화면(`#/s/티커`), 검색, 관심 종목, 가격 알림에 자동으로 나옵니다. 가격은 `src/engine/etf.ts`가 기초자산에서 계산합니다. 시장 상태에 저장하지 않으므로 상품을 더하거나 고쳐도 `WORLD.version`을 올리지 않습니다.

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
- ETF 거래는 종목이나 지수를 움직이지 않습니다

## 새 ETF 추가

1. `data/etfs.ts`의 `ETFS`에 넣습니다. `track`이 기초자산입니다: `index`, `stock`, `basket`(업종·테마·동일가중·시총 상위·배당), `fut`, `bond`, `nvx`, `call`
2. `price`는 2026-12-14 종가입니다. 과거 차트는 여기에 맞춰집니다
3. 상장된 회사의 티커와 겹치지 않게 하고 `npx vitest run tests/etf.test.ts`를 돌립니다

아직 없는 것: NACSQ 100 ETF(상장사 100곳이 되어 지수가 출범하면 추가), 달러 ETF NUDX(달러 지수가 엔진에 없음).
