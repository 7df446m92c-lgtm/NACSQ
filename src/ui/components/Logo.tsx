// NACSQ 로고: 시세를 말해 주는 파란 말풍선이자 알파벳 Q. 안의 두 막대는 높이가 다른 매수·매도 호가다.
// 배경 타일 없이 밝은 화면과 어두운 화면에 그대로 올린다. 모양을 바꾸면 public/의 icon.svg, apple-touch-icon.png(180px)와 desktop/build/icon.png(512px)도 함께 바꾼다.
import { useId } from 'react';

export function NacsqMark({ size = 32, className }: { size?: number; className?: string }) {
  const g = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="NACSQ">
      <defs>
        <linearGradient id={g} x1=".1" y1="0" x2=".6" y2="1">
          <stop stopColor="#4a9bff" />
          <stop offset="1" stopColor="#1f6cf0" />
        </linearGradient>
      </defs>
      <g className="nq-body">
        <path d="M31 5C16.1 5 4 16.9 4 31.5S16.1 58 31 58h23.5c3.8 0 5.7-4.5 3.1-7.2L54 47c2.6-4.3 4-9.7 4-15.5C58 16.9 45.9 5 31 5Z" fill={`url(#${g})`} />
        <rect className="nq-bid" x="20" y="25" width="8.5" height="19" rx="4.25" fill="#fff" />
        <rect className="nq-ask" x="34" y="18" width="8.5" height="19" rx="4.25" fill="#fff" />
      </g>
    </svg>
  );
}
