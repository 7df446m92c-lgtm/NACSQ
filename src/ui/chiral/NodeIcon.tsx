// 원자재·비상장 세력 아이콘. 회사는 둥근 사각 로고(CompanyLogo), 나머지는 동그란 아이콘이라 모양으로 구분된다.
import type { ReactNode } from 'react';
import { CompanyLogo } from '../components/CompanyLogo';
import type { GNode } from './ChiralGraph';

const ICONS: Record<string, { bg: string; g: ReactNode }> = {
  VIB: {
    bg: '#efe7ff',
    g: (
      <>
        <path d="M32 14 47 24 42 48H22L17 24Z" fill="#8b5cf6" />
        <path d="M32 14 38 26 32 48 26 26Z" fill="#c4b0ff" />
      </>
    ),
  },
  UNO: {
    bg: '#dff7f8',
    g: (
      <>
        <path d="M14 40 22 24 34 18 48 28 50 40 38 48 22 47Z" fill="#17a7b5" />
        <path d="M22 24 34 18 38 32 26 36Z" fill="#8fe3ea" />
      </>
    ),
  },
  CL: {
    bg: '#e5e8eb',
    g: (
      <>
        <path d="M32 12C25 23 19 30 19 37a13 13 0 0 0 26 0c0-7-6-14-13-25Z" fill="#333d4b" />
        <path d="M26 37a6 6 0 0 0 6 6" stroke="#8b95a1" strokeWidth="3" strokeLinecap="round" fill="none" />
      </>
    ),
  },
  CRL: {
    bg: '#ffe6e8',
    g: (
      <>
        <path d="M32 50V22M32 38 21 28V20M32 34 43 25V17M21 28 15 25M43 25 49 23" stroke="#f04452" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </>
    ),
  },
  MAKO: {
    bg: '#dcf8e6',
    g: (
      <>
        <path d="M35 11 18 36H30L27 53 46 27H34Z" fill="#12b866" />
      </>
    ),
  },
  CHR: {
    bg: '#fff1d2',
    g: (
      <>
        <path d="M24 50 17 32 24 18 31 32Z" fill="#f0a020" />
        <path d="M38 50 30 28 39 13 48 28Z" fill="#ffc342" />
      </>
    ),
  },
  REG: {
    bg: '#e9edf2',
    g: (
      <>
        <circle cx="32" cy="32" r="18" fill="#a9b4c0" />
        <circle cx="26" cy="27" r="4.5" fill="#8593a2" />
        <circle cx="38" cy="36" r="5.5" fill="#8593a2" />
        <circle cx="37" cy="22" r="2.5" fill="#8593a2" />
      </>
    ),
  },
  GEN: {
    bg: '#e3f7d8',
    g: (
      <>
        <path d="M32 51V32" stroke="#3f9a34" strokeWidth="4" strokeLinecap="round" />
        <path d="M32 36C18 36 14 27 14 18 26 18 32 25 32 36Z" fill="#56b848" />
        <path d="M32 32C32 21 39 15 50 15 50 26 44 32 32 32Z" fill="#8ed67f" />
      </>
    ),
  },
  'X:WAKANDA': {
    bg: '#e8f3ff',
    g: (
      <>
        <rect x="15" y="26" width="34" height="22" rx="4" fill="#3182f6" />
        <path d="M15 34H49M26 26V48M38 26V48" stroke="#90c2ff" strokeWidth="3" />
        <path d="M32 13V24M27 19 32 13 37 19" stroke="#1b64da" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  'X:OILCO': {
    bg: '#e8f3ff',
    g: (
      <>
        <path d="M18 48H46M24 48 30 18H34L40 48M26 38H38M28 28H36" stroke="#1b64da" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </>
    ),
  },
  'X:NUCA': {
    bg: '#e8f3ff',
    g: (
      <>
        <path d="M13 27 32 14 51 27Z" fill="#1b64da" />
        <path d="M19 30V44M28 30V44M36 30V44M45 30V44" stroke="#3182f6" strokeWidth="5" />
        <rect x="13" y="44" width="38" height="6" rx="1.5" fill="#1b64da" />
      </>
    ),
  },
  'X:REPUBLIC': {
    bg: '#e8f3ff',
    g: (
      <>
        <path d="M32 11 50 50 32 43 14 50Z" fill="#3182f6" />
        <path d="M32 11V43L14 50Z" fill="#90c2ff" />
      </>
    ),
  },
  'X:CIS': {
    bg: '#e8f3ff',
    g: (
      <>
        <circle cx="32" cy="32" r="10" fill="#1b64da" />
        <g fill="#3182f6">
        <circle cx="32" cy="14" r="4.5" />
        <circle cx="48" cy="41" r="4.5" />
        <circle cx="16" cy="41" r="4.5" />
        </g>
        <circle cx="32" cy="32" r="18" fill="none" stroke="#90c2ff" strokeWidth="2" />
      </>
    ),
  },
  'X:CITY': {
    bg: '#e8f3ff',
    g: (
      <>
        <rect x="15" y="29" width="13" height="20" rx="2" fill="#90c2ff" />
        <rect x="25" y="16" width="15" height="33" rx="2" fill="#3182f6" />
        <rect x="38" y="25" width="12" height="24" rx="2" fill="#1b64da" />
        <path d="M30 23H35M30 30H35M30 37H35" stroke="#fff" strokeWidth="2.5" />
      </>
    ),
  },
  'X:FRAGILE': {
    bg: '#e8f3ff',
    g: (
      <>
        <path d="M32 14 49 23V42L32 51 15 42V23Z" fill="#3182f6" />
        <path d="M15 23 32 32 49 23M32 32V51" stroke="#cfe5ff" strokeWidth="3" fill="none" />
      </>
    ),
  },
};

export function NodeIcon({ node, size }: { node: GNode; size: number }) {
  if (node.kind === 'stock') return <CompanyLogo ticker={node.id} size={size} />;
  const d = ICONS[node.id];
  return (
    <svg className="cf-icon" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={node.name}>
      <circle cx="32" cy="32" r="32" fill={d?.bg ?? '#e8f3ff'} />
      {d?.g}
    </svg>
  );
}
