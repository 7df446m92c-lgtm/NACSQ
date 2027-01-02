// 세계 사건 종류별 아이콘. 메뉴 아이콘(tone/icons.tsx)처럼 둥글고 꽉 찬 색 도형
import type { ReactNode } from 'react';
import type { ArcView } from '../../engine/macro';

const S = { stroke: '#fff', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;

const ART: Record<ArcView['kind'], { bg: string; art: ReactNode }> = {
  호황: { bg: '#f59f00', art: <path d="M10 28l7-8 5 4 8-11M24 13h6v6" {...S} /> },
  폭락: { bg: '#4e5968', art: <path d="M10 12l7 8 5-4 8 11M24 27h6v-6" {...S} /> },
  전쟁: { bg: '#f04452', art: <path d="M12 12l16 16M28 12 12 28M10 24l6 6M30 24l-6 6" {...S} /> },
  재난: { bg: '#ff8a3d', art: (<><path d="M20 10 31 29H9Z" {...S} /><path d="M20 17v5" {...S} /><circle cx="20" cy="26" r="1.5" fill="#fff" /></>) },
  기업: { bg: '#6b7684', art: <path d="M11 30V14l9-4v20M20 17h9v13M8.5 30h23M15 17v0M15 22v0M24.5 22v0" {...S} /> },
  기계: { bg: '#8b5cf6', art: (<><rect x="11" y="14" width="18" height="14" rx="5" {...S} /><path d="M20 14v-4" {...S} /><circle cx="16.5" cy="21" r="1.8" fill="#fff" /><circle cx="23.5" cy="21" r="1.8" fill="#fff" /></>) },
  자원: { bg: '#12b886', art: <path d="M20 9l9 8-9 14-9-14ZM11 17h18" {...S} /> },
  정치: { bg: '#3182f6', art: <path d="M10 17 20 10l10 7ZM13 21v6M20 21v6M27 21v6M10 30.5h20" {...S} /> },
};

export function ArcIcon({ kind, size = 44, off }: { kind: ArcView['kind']; size?: number; off?: boolean }) {
  const { bg, art } = ART[kind];
  return (
    <svg className="mc-icon" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" style={off ? { filter: 'grayscale(1)', opacity: 0.55 } : undefined}>
      <rect width="40" height="40" rx="12" fill={bg} />
      {art}
    </svg>
  );
}
