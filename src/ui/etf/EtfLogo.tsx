// ETF 아이콘 (토스증권 ETF 아이콘 구성 참고): 운용사 색 타일에 흰 기호 하나.
//  - 지수를 담으면 지수 이름, 분배금을 주면 돈주머니, 업종·테마·원자재는 그것을 나타내는 그림
//  - 단일 종목 상품은 그 회사 로고
//  - 레버리지·인버스는 오른쪽 아래에 배수 배지
import type { ReactNode } from 'react';
import type { EtfDef } from '../../engine/data/etfs';
import { CompanyLogo } from '../components/CompanyLogo';

/** 운용사 색 */
const BG: Record<string, string> = {
  '노바 인덱스': '#d12f36',
  '오버클럭 캐피털': '#23262f',
  '테마 웍스': '#173f8a',
  '하이포트 자산운용': '#1c7a66',
};

const FONT = "'Pretendard', 'Inter', system-ui, sans-serif";
const two = (a: string, b: string) => (
  <g fill="#fff" fontFamily={FONT} fontWeight="700" textAnchor="middle" letterSpacing="-0.6">
    <text x="32" y="29" fontSize={a.length > 4 ? 14.5 : 16}>
      {a}
    </text>
    <text x="32" y="47" fontSize="16">
      {b}
    </text>
  </g>
);
/** 배지가 붙는 지수 상품: 배지에 가리지 않게 한 줄만 쓴다 */
const NACSQ = (
  <text x="32" y="34" fontSize="15" letterSpacing="-0.6" fill="#fff" fontFamily={FONT} fontWeight="700" textAnchor="middle">
    NACSQ
  </text>
);
/** 선으로 그리는 그림 */
const line = (d: string, w = 4) => <path d={d} fill="none" stroke="#fff" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
const fill = (d: string) => <path d={d} fill="#fff" fillRule="evenodd" />;

/** 돈주머니. 가운데 글자는 NUD 기호 */
const bag = (bg: string) => (
  <>
    {fill('M24 13h16l-4 8h-8zM27 23h10c9 5 14 12 14 19 0 7-5 10-12 10H25c-7 0-12-3-12-10 0-7 5-14 14-19z')}
    <path d="M26 45V32l12 13V32M22 38.500h20" fill="none" stroke={bg} strokeWidth="3.200" strokeLinecap="round" strokeLinejoin="round" />
  </>
);
const chip = (
  <>
    <rect x="19" y="19" width="26" height="26" rx="5" fill="none" stroke="#fff" strokeWidth="4" />
    <rect x="27" y="27" width="10" height="10" rx="2" fill="#fff" />
    {line('M26 12v5M38 12v5M26 47v5M38 47v5M12 26h5M12 38h5M47 26h5M47 38h5', 3.6)}
  </>
);
const crystal = fill('M32 10 46 25 32 54 18 25zM32 17 25 26h14z');

const ART: Record<string, (bg: string) => ReactNode> = {
  NACQ: () => two('NACSQ', '종합'),
  NEQL: () => two('동일', '가중'),
  NAC2: () => NACSQ,
  NAC3: () => NACSQ,
  NACS: () => NACSQ,
  NACD: () => NACSQ,
  TEC3: () => chip,
  XTEC: () => chip,
  // 로켓
  XSPC: () => fill('M32 9c8 6 11 14 11 22l6 8v9l-9-5H24l-9 5v-9l6-8c0-8 3-16 11-22zM32 23a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM27 46h10l-5 10z'),
  // 방패
  XDEF: () => fill('M32 10l18 6v14c0 12-7 20-18 25-11-5-18-13-18-25V16zM32 18v28c7-4 11-9 11-17v-7z'),
  // 번개
  XNRG: () => fill('M36 9 16 36h13l-3 19 22-28H34z'),
  // 십자
  XBIO: () => fill('M25 12h14v13h13v14H39v13H25V39H12V25h13z'),
  // 건물
  XCIV: () => fill('M12 52V28h12v24zM27 52V12h14v40zM44 52V22h9v30zM31 18v4h6v-4zM31 27v4h6v-4zM31 36v4h6v-4z'),
  // 로봇 얼굴
  ROBX: () => fill('M30 10h4v8h10c4 0 6 2 6 6v20c0 4-2 6-6 6H20c-4 0-6-2-6-6V24c0-4 2-6 6-6h10zM24 27a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM40 27a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM24 40v4h16v-4zM9 28h3v12H9zM52 28h3v12h-3z'),
  // 뿔 달린 기동병기 머리
  MECH: () => fill('M32 24 12 10l12 18-6 6v10l8 9h12l8-9V34l-6-6 12-18zM22 35l8 4v4l-8-3zM42 35l-8 4v4l8-3z'),
  // 크레인
  RBLD: () => line('M22 52V13M14 52h16M12 20h40M22 13l22 7M44 20v12M39 33h10v9H39z'),
  // 고리 행성
  XENO: () => (
    <>
      <circle cx="32" cy="32" r="12.500" fill="#fff" />
      <ellipse cx="32" cy="32" rx="23" ry="7" fill="none" stroke="#fff" strokeWidth="3.600" transform="rotate(-22 32 32)" />
    </>
  ),
  MEGA: () => two('TOP', '10'),
  NDIV: bag,
  NACY: bag,
  NT10: () => two('국채', '10년'),
  VIBE: () => crystal,
  VIB2: () => crystal,
  // 떠 있는 결정 조각
  UNOB: () => fill('M30 9 42 22 30 40 18 22zM46 31l7 8-7 11-7-11zM19 39l6 6-6 9-6-9z'),
  UNO2: () => fill('M30 9 42 22 30 40 18 22zM46 31l7 8-7 11-7-11zM19 39l6 6-6 9-6-9z'),
  // 기름방울
  OILN: () => fill('M32 9c9 12 15 19 15 28a15 15 0 0 1-30 0c0-9 6-16 15-28zM24 37c0 5 3 8 8 9v-4c-2-1-4-2-4-5z'),
  NVXY: () => line('M10 35h9l6-17 9 30 8-24 4 11h8', 4.6),
};

export function EtfLogo({ e, size, className }: { e: EtfDef; size: number; className?: string }) {
  const bg = BG[e.issuer] ?? '#3a3f4b';
  const own = e.track.t === 'stock' ? e.track.ticker : null;
  return (
    <span className={`etf-logo ${className ?? ''}`} style={{ width: size, height: size }} role="img" aria-label={e.ticker}>
      {own ? (
        <CompanyLogo ticker={own} size={size} />
      ) : (
        <svg className="co-logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden>
          <rect x="0.5" y="0.5" width="63" height="63" rx="16" fill={bg} stroke="rgba(128,128,140,0.22)" />
          {ART[e.ticker]?.(bg) ?? two(e.ticker.slice(0, 2), e.ticker.slice(2))}
        </svg>
      )}
      {e.lev !== 1 && (
        <b className={e.lev < 0 ? 'inv' : ''} style={{ fontSize: Math.max(9, size * 0.25) }}>
          {e.lev < 0 ? '−' : ''}
          {Math.abs(e.lev)}X
        </b>
      )}
    </span>
  );
}
