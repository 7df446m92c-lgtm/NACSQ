// NACSQ 로고: 터미널 톤의 어두운 타일 위에 흰 N, N의 오른쪽 기둥은 주황 양봉 캔들(몸통 + 꼬리).
// 거래소 로고처럼 한 글자 + 기호 하나로 간결하게. 작은 크기(16px)에서도 N과 캔들이 읽힌다.
export function NacsqMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="NACSQ">
      <rect x="1" y="1" width="62" height="62" rx="13" fill="#17121f" stroke="#3a2e4c" strokeWidth="2" />
      <path d="M14 47V17h8l19 23v7h-5L22 30v17z" fill="#f4f0fa" />
      <path d="M46 10v44" stroke="#ff8a3d" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="41" y="17" width="10" height="30" rx="1.5" fill="#ff8a3d" />
    </svg>
  );
}
