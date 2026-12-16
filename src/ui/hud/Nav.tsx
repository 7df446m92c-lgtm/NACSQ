// 위쪽 탭 (토스증권처럼 홈 · 순위 · 히트맵 · 골라보기 · 커뮤니티 · 캘린더)
import type { ReactNode } from 'react';
export type Page = 'main' | 'rank' | 'map' | 'screen' | 'nux' | 'cal' | 'stock';

const TABS: { k: Exclude<Page, 'stock'>; label: string; hash: string }[] = [
  { k: 'main', label: '홈', hash: '#/' },
  { k: 'rank', label: '실시간 순위', hash: '#/rank' },
  { k: 'map', label: '히트맵', hash: '#/map' },
  { k: 'screen', label: '골라보기', hash: '#/screen' },
  { k: 'nux', label: 'NUX Space', hash: '#/nux' },
  { k: 'cal', label: '캘린더', hash: '#/cal' },
];

export function Nav({ page }: { page: Page }) {
  return (
    <nav className="hud-nav" aria-label="화면">
      {TABS.map((t) => (
        <a key={t.k} href={t.hash} className={page === t.k ? 'on' : ''}>
          {t.label}
        </a>
      ))}
    </nav>
  );
}

/** 페이지 머리 (제목 + 탭) */
export function PageTop({ page, title, sub }: { page: Page; title: string; sub: ReactNode }) {
  return (
    <header className="page-top">
      <a className="tm-brand" href="#/">
        <span className="tm-logo">N</span>
      </a>
      <div className="page-top-title">
        <div className="hud-logo small-logo">{title}</div>
        <div className="hud-online">
          <i /> {sub}
        </div>
      </div>
      <Nav page={page} />
    </header>
  );
}
