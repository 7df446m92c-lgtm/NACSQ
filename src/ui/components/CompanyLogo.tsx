// 종목 로고. 원작 회사들의 공식 로고는 원작사 상표·저작물이라 쓰지 않고, NUCA 세계관용으로 새로 그린 로고를 쓴다.
// 둥근 사각 타일 위에 회사 성격을 담은 기호 하나 (토스 앱 종목 아이콘 크기·모양 참고).
// 사용자가 앱에서 직접 고른 그림(로고 바꾸기)이 있으면 그걸 쓴다. 그 그림은 이 기기 안에만 저장된다 (logoStore.ts).
import { useEffect, useState } from 'react';
import { etfOf } from '../../engine/data/etfs';
import { EtfLogo } from '../etf/EtfLogo';
import { listingOf } from '../../engine/listings';
import { customLogo, onLogosChanged } from '../logoStore';

type Glyph = (fg: string, ac: string) => React.ReactNode;

const T = (s: string, size = 26, weight = 800, ls = -1) => (fg: string) => (
  <text x="32" y="33" textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight={weight} letterSpacing={ls} fill={fg} fontFamily="'Pretendard', 'Inter', system-ui, sans-serif">
    {s}
  </text>
);

const LOGOS: Record<string, { bg: string; fg: string; ac: string; g: Glyph }> = {
  // 아크 원자로: 빨강·금색 갑옷 색, 푸른 심
  STRK: { bg: '#7d1218', fg: '#f2c14e', ac: '#bfe9ff', g: (fg, ac) => (<><circle cx="32" cy="32" r="18" fill="none" stroke={fg} strokeWidth="3.5" /><circle cx="32" cy="32" r="11.5" fill="none" stroke={fg} strokeWidth="2" strokeDasharray="3.5 2.5" /><circle cx="32" cy="32" r="8" fill={ac} opacity="0.35" /><circle cx="32" cy="32" r="5.5" fill={ac} /></>) },
  // 행성과 궤도: 검정·금색 산업 개척
  WYLT: { bg: '#121212', fg: '#d8b45a', ac: '#d8b45a', g: (fg, ac) => (<><circle cx="32" cy="34" r="10.5" fill={fg} /><ellipse cx="32" cy="34" rx="22" ry="6.5" fill="none" stroke={ac} strokeWidth="2.5" transform="rotate(-16 32 34)" /><path d="M12 14 H24" stroke={ac} strokeWidth="2" /></>) },
  // 함선 선체 쐐기
  KUAT: { bg: '#2c3440', fg: '#dfe5ec', ac: '#8fa3b8', g: (fg, ac) => (<><path d="M10 40 L50 20 L54 26 L22 44 Z" fill={fg} /><path d="M22 44 L54 26 L54 32 L26 47 Z" fill={ac} /></>) },
  ARSK: { bg: '#0d0d0f', fg: '#e3262f', ac: '#f5f5f5', g: (fg, ac) => (<><circle cx="32" cy="32" r="19" fill={fg} /><path d="M22 42 L32 20 L42 42 M26 35 H38" fill="none" stroke={ac} strokeWidth="4" strokeLinejoin="round" /></>) },
  // 판도라의 떠 있는 산과 청록 광석
  RDA: { bg: '#0c3b40', fg: '#a7e8d8', ac: '#41f0ff', g: (fg, ac) => (<><path d="M12 30 L20 19 L31 21 L44 13 L53 25 L45 34 L22 35 Z" fill={fg} /><path d="M22 35 L28 46 L32 35 M37 35 L41 51 L44 34" fill={fg} opacity="0.75" /><path d="M29 25 L35 22 L39 27 L33 31 Z" fill={ac} /><circle cx="49" cy="44" r="2" fill={ac} /><circle cx="15" cy="42" r="1.5" fill={ac} /></>) },
  BRAY: { bg: '#0f5257', fg: '#d6fbff', ac: '#73e0ea', g: (fg, ac) => (<><circle cx="32" cy="32" r="16" fill="none" stroke={ac} strokeWidth="2.5" />{T('CB', 18, 800, 0)(fg)}</>) },
  // 흰·파랑·빨강·노랑 기동 병기 색
  ANHM: { bg: '#f3f6fb', fg: '#1d4fa3', ac: '#f0b400', g: (fg, ac) => (<><rect x="14" y="44" width="12" height="3.5" fill="#d62828" /><rect x="26" y="44" width="12" height="3.5" fill={ac} /><rect x="38" y="44" width="12" height="3.5" fill={fg} />{T('AE', 24, 900, 0)(fg)}</>) },
  // 각진 M
  MLTC: { bg: '#3b4228', fg: '#e6e9c8', ac: '#b5c06b', g: (fg) => (<path d="M12 46 V18 H20 L32 32 L44 18 H52 V46 H44 V30 L32 43 L20 30 V46 Z" fill={fg} />) },
  UMBR: { bg: '#ffffff', fg: '#c1121f', ac: '#c1121f', g: (fg) => (<path d="M18 16 H26 V36 A6 6 0 0 0 38 36 V16 H46 V36 A14 14 0 0 1 18 36 Z" fill={fg} />) },
  // 마황빛 번개
  SHRA: { bg: '#0e2a1d', fg: '#6dffa8', ac: '#6dffa8', g: (fg, ac) => (<><circle cx="32" cy="32" r="20" fill={ac} opacity="0.12" /><path d="M36 8 L16 36 H30 L26 56 L48 26 H34 Z" fill={fg} /></>) },
  // 신경망 마디, 붉은 중심
  CYDY: { bg: '#1c1f24', fg: '#9aa4b1', ac: '#ff3b3b', g: (fg, ac) => (<><path d="M18 20 L32 32 L46 20 M18 44 L32 32 L46 44 M32 32 V14" stroke={fg} strokeWidth="2.5" fill="none" /><circle cx="18" cy="20" r="3.5" fill={fg} /><circle cx="46" cy="20" r="3.5" fill={fg} /><circle cx="18" cy="44" r="3.5" fill={fg} /><circle cx="46" cy="44" r="3.5" fill={fg} /><circle cx="32" cy="14" r="3.5" fill={fg} /><circle cx="32" cy="32" r="8" fill={ac} opacity="0.3" /><circle cx="32" cy="32" r="5" fill={ac} /></>) },
  WAYN: { bg: '#24252a', fg: '#d9b45a', ac: '#d9b45a', g: (fg) => T('W', 32, 700, 0)(fg) },
  // 호박빛 계단 피라미드 본사
  TYRL: { bg: '#3b2412', fg: '#f0b85a', ac: '#ffe2a8', g: (fg, ac) => (<><path d="M10 50 H54 L48 42 H16 Z M17 41 H47 L42 34 H22 Z M23 33 H41 L37 26 H27 Z M28 25 H36 L32 16 Z" fill={fg} /><circle cx="32" cy="21" r="1.6" fill={ac} /></>) },
  // 초승달과 기지
  LUCH: { bg: '#2a1f45', fg: '#f6e3b4', ac: '#ff7a59', g: (fg, ac) => (<><path d="M38 12 A20 20 0 1 0 50 44 A16 16 0 1 1 38 12 Z" fill={fg} /><circle cx="44" cy="22" r="4" fill={ac} /></>) },
  // 잎
  BIOT: { bg: '#d9f2c4', fg: '#2f7a2b', ac: '#2f7a2b', g: (fg) => (<><path d="M16 46 C16 24 32 14 50 14 C50 34 38 48 16 46 Z" fill={fg} /><path d="M16 46 L40 24" stroke="#d9f2c4" strokeWidth="2.5" /></>) },
  ARQB: { bg: '#14213d', fg: '#e8edf7', ac: '#4cc9f0', g: (fg, ac) => (<><path d="M32 12 L52 50 H12 Z" fill="none" stroke={fg} strokeWidth="4.5" strokeLinejoin="round" /><rect x="22" y="38" width="20" height="4" fill={ac} /></>) },
  // 궤도 엘리베이터
  ORCA: { bg: '#e3f3ff', fg: '#0b5ea8', ac: '#38a3f1', g: (fg, ac) => (<><path d="M14 46 A18 18 0 0 1 50 46" fill={ac} /><rect x="30" y="10" width="4" height="36" fill={fg} /><circle cx="32" cy="12" r="4.5" fill={fg} /></>) },
  BALM: { bg: '#5c1414', fg: '#f2e6e6', ac: '#e0a040', g: (fg, ac) => (<><rect x="15" y="15" width="34" height="34" rx="4" fill="none" stroke={fg} strokeWidth="4" /><rect x="24" y="24" width="16" height="16" fill={ac} /></>) },
  // 도시 격자
  VISK: { bg: '#f28c28', fg: '#fff6ea', ac: '#fff6ea', g: (fg) => (<>{[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={14 + c * 13} y={14 + r * 13} width="10" height={r === 0 && c === 1 ? 36 : 10} rx="1.5" fill={fg} opacity={r === 0 && c === 1 ? 1 : 0.85} />))}</>) },
  OMNC: { bg: '#2b2d6e', fg: '#c9ccff', ac: '#8a8fff', g: (fg, ac) => (<><circle cx="32" cy="32" r="17" fill="none" stroke={ac} strokeWidth="3" /><circle cx="25" cy="32" r="3.5" fill={fg} /><circle cx="32" cy="32" r="3.5" fill={fg} /><circle cx="39" cy="32" r="3.5" fill={fg} /></>) },
  // 다리 아치: 도시와 도시를 잇는다
  BRGS: { bg: '#101418', fg: '#e8c872', ac: '#e8c872', g: (fg) => (<><path d="M10 42 Q32 12 54 42" fill="none" stroke={fg} strokeWidth="4" /><path d="M8 44 H56" stroke={fg} strokeWidth="3.5" /><path d="M20 30 V44 M32 26 V44 M44 30 V44" stroke={fg} strokeWidth="2" /></>) },
  // 조준선
  KTAO: { bg: '#d6452b', fg: '#fff1ec', ac: '#fff1ec', g: (fg) => (<><circle cx="32" cy="32" r="15" fill="none" stroke={fg} strokeWidth="3.5" /><circle cx="32" cy="32" r="4" fill={fg} /><path d="M32 10 V20 M32 44 V54 M10 32 H20 M44 32 H54" stroke={fg} strokeWidth="3.5" /></>) },
  DPHI: { bg: '#3d5a80', fg: '#e0fbfc', ac: '#98c1d9', g: (fg, ac) => (<><path d="M32 14 L52 48 H12 Z" fill={fg} /><path d="M32 28 L41 44 H23 Z" fill={ac} /></>) },
  VSKA: { bg: '#5e1a1d', fg: '#f1dede', ac: '#d9a441', g: (fg, ac) => (<><path d="M32 10 L50 17 V32 C50 44 41 51 32 54 C23 51 14 44 14 32 V17 Z" fill={fg} /><path d="M24 30 H40 M32 22 V44" stroke={ac} strokeWidth="4" /></>) },
  // 플라스크, 초록 화학
  OSCP: { bg: '#163d2a', fg: '#e4f7ea', ac: '#5bd17a', g: (fg, ac) => (<><path d="M26 12 H38 M28 12 V26 L16 48 A3 3 0 0 0 19 52 H45 A3 3 0 0 0 48 48 L36 26 V12" fill="none" stroke={fg} strokeWidth="3.5" strokeLinejoin="round" /><path d="M20 44 H44 L46.5 49 H17.5 Z" fill={ac} /></>) },
  BLKM: { bg: '#2f2f2f', fg: '#f5a623', ac: '#f5a623', g: (fg) => T('BM', 22, 900, 1)(fg) },
  TRAT: { bg: '#eaf7f4', fg: '#0f8b7a', ac: '#0f8b7a', g: (fg) => (<><circle cx="32" cy="32" r="18" fill={fg} /><path d="M32 22 V42 M22 32 H42" stroke="#eaf7f4" strokeWidth="6" strokeLinecap="round" /></>) },
  // 실험실 회색, 파랑·주황 고리
  APTS: { bg: '#eceef2', fg: '#2f8ae0', ac: '#f28a1d', g: (fg, ac) => (<><ellipse cx="24" cy="32" rx="8" ry="16" fill="none" stroke={fg} strokeWidth="4" /><ellipse cx="40" cy="32" rx="8" ry="16" fill="none" stroke={ac} strokeWidth="4" /></>) },
  // 이중 나선
  INGT: { bg: '#f5b700', fg: '#3a2a00', ac: '#3a2a00', g: (fg) => (<><path d="M22 10 C22 22 42 22 42 32 C42 42 22 42 22 54" fill="none" stroke={fg} strokeWidth="3.5" /><path d="M42 10 C42 22 22 22 22 32 C22 42 42 42 42 54" fill="none" stroke={fg} strokeWidth="3.5" /><path d="M25 16 H39 M25 48 H39 M28 32 H36" stroke={fg} strokeWidth="2.5" /></>) },
  // 자물쇠
  HELX: { bg: '#0d3b3a', fg: '#c8f2ec', ac: '#4fd1c5', g: (fg, ac) => (<><path d="M22 30 V23 A10 10 0 0 1 42 23 V30" fill="none" stroke={fg} strokeWidth="4" /><rect x="16" y="29" width="32" height="23" rx="4" fill={fg} /><circle cx="32" cy="39" r="3.5" fill={ac} /><rect x="30.5" y="40" width="3" height="7" fill={ac} /></>) },
};

export function CompanyLogo({ ticker, size = 44, className }: { ticker: string; size?: number; className?: string }) {
  const [img, setImg] = useState<string | undefined>(() => customLogo(ticker));
  useEffect(() => {
    setImg(customLogo(ticker));
    return onLogosChanged(() => setImg(customLogo(ticker)));
  }, [ticker]);
  if (img) return <img className={`co-logo co-img ${className ?? ''}`} src={img} width={size} height={size} alt={ticker} />;
  const etf = etfOf(ticker);
  if (etf) return <EtfLogo e={etf} size={size} className={className} />;
  const d = LOGOS[ticker];
  // 신규 상장사 로고는 상장 자료(listings/)에 함께 적는다
  const own = d ? undefined : listingOf(ticker)?.logo;
  return (
    <svg className={`co-logo ${className ?? ''}`} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={ticker}>
      <rect x="0.5" y="0.5" width="63" height="63" rx="16" fill={d?.bg ?? own?.bg ?? '#3a3f4b'} stroke="rgba(128,128,140,0.22)" />
      {d ? d.g(d.fg, d.ac) : own ? <g dangerouslySetInnerHTML={{ __html: own.svg }} /> : T(ticker.slice(0, 2), 22)('#fff')}
    </svg>
  );
}
