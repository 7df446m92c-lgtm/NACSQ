// NACSQ 로고: 사려는 쪽(파랑)과 팔려는 쪽(빨강)이 만나 거래가 이루어지는 자리. 겹친 곳은 남색이다.
// 배경 타일 없이 밝은 화면과 어두운 화면에 그대로 올린다. 빨강·파랑은 로고 색이라 등락 색 설정을 따르지 않는다.
// 모양을 바꾸면 public/의 icon.svg, apple-touch-icon.png(180px)와 desktop/build/icon.png(512px)도 함께 바꾼다.
import { useId } from 'react';

const BID = 'M5 27C5 14.3 14.3 5 27 5h6a5 5 0 0 1 5 5v28a16.5 16.5 0 0 1-33 0Z';
const ASK = 'M59 37c0 12.7-9.3 22-22 22h-6a5 5 0 0 1-5-5V26a16.5 16.5 0 0 1 33 0Z';

export function NacsqMark({ size = 32, className }: { size?: number; className?: string }) {
  const clip = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="NACSQ">
      <defs>
        <clipPath id={clip}>
          <path d={BID} />
        </clipPath>
      </defs>
      <path className="nq-bid" d={BID} fill="#3182f6" />
      <path className="nq-ask" d={ASK} fill="#ff5b5b" />
      <g className="nq-meet" clipPath={`url(#${clip})`}>
        <path d={ASK} fill="#23307a" />
      </g>
    </svg>
  );
}
