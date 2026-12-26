// 기관 표시: 유형마다 색과 그림이 다른 둥근 아이콘. 상장사는 종목 로고를 쓴다.
import type { ReactNode } from 'react';
import type { InstType } from '../../engine/data/institutions';
import { CompanyLogo } from '../components/CompanyLogo';

const bank = <path d="M8 17 20 10l12 7v2H8zM11 21h3v7h-3zM18.5 21h3v7h-3zM26 21h3v7h-3zM8 30h24v2.5H8z" />;
const bars = <path d="M10 22h5v9h-5zM17.5 16h5v15h-5zM25 10h5v21h-5z" />;
const shield = <path d="M20 8l11 4v8c0 7-5 11-11 13C14 31 9 27 9 20v-8z" />;
const ICON: Record<Exclude<InstType, '상장사'>, [string, ReactNode]> = {
  패시브: ['#3182f6', <path key="p" d="M20 8a12 12 0 1 0 12 12H20zM23 7v10h10A11 11 0 0 0 23 7z" />],
  연기금: ['#0ca678', shield],
  운용사: ['#8b5cf6', bars],
  국부펀드: ['#d9861a', <path key="g" d="M13 8h2.5v25H13zM17 10h15l-4 5.5 4 5.5H17z" />],
  가치투자: ['#5c8a2f', <path key="v" d="M18.7 33V21C11 21 9 16 9 11c6 0 10 2.5 11 8 1-7 5-10 11-10 0 8-4 13-9.7 13v11z" />],
  은행: ['#3f6ea8', bank],
  마켓메이커: ['#12a5b5', <path key="m" d="M9 14h16v-5l7 7-7 7v-5H9zM31 26H15v-4l-7 6 7 6v-4h16z" />],
  퀀트: ['#5b5fc7', <path key="q" d="M22 7 10 22h8l-2 11 13-16h-8z" />],
  행동주의: ['#e0592a', <path key="a" d="M9 17v7h5l12 6V11l-12 6zM28.5 16v9a4.5 4.5 0 0 0 0-9z" />],
  헤지펀드: ['#7a5195', <path key="h" d="M20 8 32 20 20 32 8 20zM20 14l-6 6 6 6 6-6z" fillRule="evenodd" />],
  공매도: ['#c92a3a', <path key="s" d="m8 13 3-3 8 8 4-4 6.5 6.500V16H33v12H21v-3.500h5.500L23 21l-4 4z" />],
  '가문 자산': ['#8a5a3c', <path key="f" d="M9 13l6 5 5-9 5 9 6-5-2.5 14h-17zM11.5 29h17v2.500h-17z" />],
  ETF: ['#2f9ec4', <path key="e" d="M20 8 33 14.5 20 21 7 14.500zM10 19l10 5 10-5 3 1.500L20 27 7 20.500zM10 25l10 5 10-5 3 1.500L20 33 7 26.500z" />],
  재단: ['#c2558b', <path key="w" d="M20 32C8 24 8 18 8 16a6 6 0 0 1 12-2 6 6 0 0 1 12 2c0 2 0 8-12 16z" />],
  '대학 기금': ['#4263a8', <path key="u" d="M20 9 35 16 20 23 5 16zM11 21l9 4.3 9-4.300v6c-5 4.5-13 4.5-18 0z" />],
};

export function InstIcon({ id, type, size = 40 }: { id: string; type: InstType; size?: number }) {
  if (type === '상장사') return <CompanyLogo ticker={id} size={size} />;
  const [color, shape] = ICON[type];
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden style={{ flex: 'none' }}>
      <circle cx="20" cy="20" r="20" fill={color} />
      <g fill="#fff" transform="translate(4 4) scale(.8)">
        {shape}
      </g>
    </svg>
  );
}
