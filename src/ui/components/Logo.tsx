// NACSQ 로고: 금색 홀로그램 지구(경선·위선) 위에 상승 시세선으로 그린 N.
// N의 오른쪽 기둥이 지구 밖으로 솟는 화살표가 되어 장기 우상향 시장을 뜻한다.
import { useId } from 'react';

export function NacsqMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="NACSQ">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#c8892a" />
          <stop offset="0.55" stopColor="#f5b942" />
          <stop offset="1" stopColor="#ffe6a3" />
        </linearGradient>
        <radialGradient id={`b${id}`} cx="0.5" cy="0.42" r="0.62">
          <stop offset="0" stopColor="#2a1d08" />
          <stop offset="1" stopColor="#0b0810" />
        </radialGradient>
      </defs>
      <rect x="1" y="1" width="62" height="62" rx="14" fill={`url(#b${id})`} />
      {/* 홀로그램 지구 */}
      <g fill="none" stroke="#f5b942" strokeOpacity="0.38" strokeWidth="1.4">
        <circle cx="32" cy="32" r="23" />
        <ellipse cx="32" cy="32" rx="10.5" ry="23" />
        <path d="M9.8 24h44.4M9.8 40h44.4" />
      </g>
      <circle cx="32" cy="32" r="23" fill="none" stroke={`url(#g${id})`} strokeWidth="2" strokeDasharray="108 36" strokeDashoffset="-20" />
      {/* N + 솟는 화살표 */}
      <path d="M20 45V22l23 23V12" fill="none" stroke={`url(#g${id})`} strokeWidth="5.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M36.5 17.5 43 10.5l6.5 7" fill="none" stroke="#ffe6a3" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
