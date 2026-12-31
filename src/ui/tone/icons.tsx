// 메뉴 버튼에 쓰는 아이콘
import type { ReactNode } from 'react';

/* ── 토스 아이콘처럼 둥글고 꽉 찬 색 도형 ── */
export const ICONS: Record<string, ReactNode> = {
  fut: (
    <svg viewBox="0 0 40 40">
      <rect x="4" y="6" width="32" height="28" rx="7" fill="#3182f6" />
      <path d="M12 26v-9M20 29V12M28 24v-7" stroke="#cfe2ff" strokeWidth="2" strokeLinecap="round" />
      <rect x="10" y="17" width="4" height="7" rx="1" fill="#fff" />
      <rect x="18" y="14" width="4" height="11" rx="1" fill="#fff" />
      <rect x="26" y="18" width="4" height="5" rx="1" fill="#fff" />
    </svg>
  ),
  bond: (
    <svg viewBox="0 0 40 40">
      <rect x="3" y="8" width="34" height="24" rx="5" fill="#ffc342" />
      <rect x="6" y="11" width="28" height="18" rx="3" fill="#ffd979" />
      <circle cx="20" cy="18" r="5" fill="#f0941e" />
      <path d="M16.5 22l-1.5 6 5-2.5 5 2.5-1.5-6" fill="#f0941e" />
      <circle cx="20" cy="18" r="2.5" fill="#ffd979" />
    </svg>
  ),
  vib: (
    <svg viewBox="0 0 40 40">
      <path d="M20 4 33 13 29 33H11L7 13Z" fill="#8b5cf6" />
      <path d="M20 4 26 15 20 33 14 15Z" fill="#b69cff" />
      <path d="M7 13h26L26 15H14Z" fill="#d6c8ff" />
    </svg>
  ),
  oil: (
    <svg viewBox="0 0 40 40">
      <path d="M20 4C14 13 9 19 9 25a11 11 0 0 0 22 0c0-6-5-12-11-21Z" fill="#333d4b" />
      <path d="M15 25a5 5 0 0 0 5 5" stroke="#8b95a1" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </svg>
  ),
  map: (
    <svg viewBox="0 0 40 40">
      <rect x="4" y="5" width="18" height="17" rx="4" fill="#f04452" />
      <rect x="24" y="5" width="12" height="10" rx="3" fill="#ff8c96" />
      <rect x="24" y="17" width="12" height="18" rx="3" fill="#3182f6" />
      <rect x="4" y="24" width="18" height="11" rx="3" fill="#90c2ff" />
    </svg>
  ),
  chiral: (
    <svg viewBox="0 0 40 40">
      <path d="M10 12 20 20 30 10M20 20 12 30M20 20l10 9" fill="none" stroke="#2fb67c" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="20" cy="20" r="6" fill="#1fa463" />
      <circle cx="10" cy="12" r="4" fill="#5fd39b" />
      <circle cx="30" cy="10" r="4" fill="#5fd39b" />
      <circle cx="12" cy="30" r="4" fill="#5fd39b" />
      <circle cx="30" cy="29" r="4" fill="#5fd39b" />
    </svg>
  ),
  cal: (
    <svg viewBox="0 0 40 40">
      <rect x="5" y="7" width="30" height="28" rx="6" fill="#e5e8eb" />
      <path d="M5 13a6 6 0 0 1 6-6h18a6 6 0 0 1 6 6v3H5Z" fill="#f04452" />
      <path d="M13 4v6M27 4v6" stroke="#6b7684" strokeWidth="2.6" strokeLinecap="round" />
      <text x="20" y="30" textAnchor="middle" fontSize="12" fontWeight="800" fill="#333d4b" fontFamily="Pretendard, system-ui">21</text>
    </svg>
  ),
  macro: (
    <svg viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="15" fill="#21b8d6" />
      <path d="M11 13c4 1 5 4 8 4s2 4 5 5 1 6-2 7M27 9c-1 3 1 5 4 5" stroke="#bff2fb" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </svg>
  ),
  ipo: (
    <svg viewBox="0 0 40 40">
      <rect x="5" y="5" width="30" height="30" rx="9" fill="#8b5cf6" />
      <path d="M12 26 18 19l4 4 7-9" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M23 13h6.5v6.5" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  ),
  earn: (
    <svg viewBox="0 0 40 40">
      <rect x="4" y="5" width="32" height="30" rx="8" fill="#1fa463" />
      <rect x="10" y="20" width="5" height="9" rx="1.5" fill="#a5e6c5" />
      <rect x="17.500" y="15" width="5" height="14" rx="1.5" fill="#d6f6e5" />
      <rect x="25" y="10" width="5" height="19" rx="1.5" fill="#fff" />
    </svg>
  ),
  etf: (
    <svg viewBox="0 0 40 40">
      <path d="M20 4a16 16 0 1 0 16 16H20z" fill="#3182f6" />
      <path d="M24 3v13h13A14 14 0 0 0 24 3z" fill="#ffc342" />
      <path d="M20 20 8.700 31.300A16 16 0 0 0 20 36z" fill="#9cc6ff" />
    </svg>
  ),
  inst: (
    <svg viewBox="0 0 40 40">
      <path d="M4 15 20 5l16 10v3H4z" fill="#3f6ea8" />
      <path d="M8 20h5v10H8zM17.5 20h5v10h-5zM27 20h5v10h-5z" fill="#7ba4d8" />
      <rect x="4" y="31" width="32" height="5" rx="1.5" fill="#3f6ea8" />
    </svg>
  ),
  set: (
    <svg viewBox="0 0 40 40">
      <g fill="#8b95a1">
        <circle cx="20" cy="20" r="12" />
        {[0, 45, 90, 135].map((a) => (
          <rect key={a} x="16.5" y="4" width="7" height="32" rx="2.5" transform={`rotate(${a} 20 20)`} />
        ))}
      </g>
      <circle cx="20" cy="20" r="5.5" fill="#fff" />
    </svg>
  ),
  brief: (
    <svg viewBox="0 0 40 40">
      <rect x="8" y="4" width="24" height="32" rx="5" fill="#ff8a3d" />
      <rect x="12" y="10" width="16" height="3" rx="1.5" fill="#fff" />
      <rect x="12" y="16" width="12" height="3" rx="1.5" fill="#ffd2b0" />
      <path d="M12 30l5-5 4 3 7-7" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  ),
};
