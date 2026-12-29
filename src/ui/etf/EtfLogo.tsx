// ETF 로고: 운용사 색 타일에 종류를 알려 주는 그림. 레버리지·인버스는 배수를 크게 쓴다
import type { EtfDef } from '../../engine/data/etfs';

const BG: Record<string, [string, string]> = {
  '노바 인덱스': ['#1f4fd8', '#cfe0ff'],
  '오버클럭 캐피털': ['#1d1d24', '#ffcf3f'],
  '테마 웍스': ['#0f8f7f', '#c9fff3'],
  '하이포트 자산운용': ['#d9591f', '#ffe3d1'],
};

export function EtfLogo({ e, size, className }: { e: EtfDef; size: number; className?: string }) {
  const [bg, ac] = BG[e.issuer] ?? ['#3a3f4b', '#ffffff'];
  const big = e.lev === 1 ? e.ticker : `${e.lev < 0 ? '−' : ''}${Math.abs(e.lev)}X`;
  return (
    <svg className={`co-logo ${className ?? ''}`} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={e.ticker}>
      <rect x="0.5" y="0.5" width="63" height="63" rx="16" fill={bg} stroke="rgba(128,128,140,0.22)" />
      <g fontFamily="'Pretendard', 'Inter', system-ui, sans-serif" textAnchor="middle" fontWeight="800">
        <text x="32" y={e.lev === 1 ? 31 : 33} fontSize={e.lev === 1 ? 19 : 24} letterSpacing="-0.8" fill={e.lev === 1 ? '#fff' : ac}>
          {big}
        </text>
        {e.lev === 1 ? (
          <path d="M16 48V43M26.500 48V40M37 48V42.500M47.500 48V37" stroke={ac} strokeWidth="5" strokeLinecap="round" />
        ) : (
          <text x="32" y="50" fontSize="13.500" letterSpacing="-0.2" fill="#fff">
            {e.ticker}
          </text>
        )}
      </g>
    </svg>
  );
}
