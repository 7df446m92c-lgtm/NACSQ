// 위쪽 탭 (토스증권처럼 홈 · Chiral Network · 순위 · 히트맵 · 골라보기 · 뉴스 · 커뮤니티 · 캘린더 · 매크로 · 리포트)
import { useEffect, type ReactNode } from 'react';
import { applyTheme, useTheme } from '../toss/prefs';
export type Page = 'main' | 'chiral' | 'rank' | 'map' | 'screen' | 'news' | 'nux' | 'cal' | 'brief' | 'macro' | 'stock';

const TABS: { k: Exclude<Page, 'stock'>; label: string; hash: string }[] = [
  { k: 'main', label: '홈', hash: '#/' },
  { k: 'chiral', label: 'Chiral Network', hash: '#/chiral' },
  { k: 'rank', label: '실시간 순위', hash: '#/rank' },
  { k: 'map', label: '히트맵', hash: '#/map' },
  { k: 'screen', label: '골라보기', hash: '#/screen' },
  { k: 'news', label: '뉴스', hash: '#/news' },
  { k: 'nux', label: '커뮤니티', hash: '#/nux' },
  { k: 'cal', label: '캘린더', hash: '#/cal' },
  { k: 'macro', label: '매크로', hash: '#/macro' },
  { k: 'brief', label: '리포트', hash: '#/brief' },
];

export function Nav({ page }: { page: Page }) {
  return (
    <nav className="hud-nav" aria-label="화면">
      {TABS.map((t) => (
        <a key={t.k} href={t.hash} className={page === t.k ? 'on' : ''}>
          {t.label}
        </a>
      ))}
      <ThemeToggle />
    </nav>
  );
}

/** 밝은/어두운 모드 전환 (모든 화면 한 번에) */
export function ThemeToggle() {
  const [theme, setTheme] = useTheme();
  useEffect(() => applyTheme(theme), [theme]);
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className={`theme-toggle ${theme}`}
      onClick={() => setTheme(next)}
      aria-label={next === 'light' ? '밝은 화면으로' : '어두운 화면으로'}
      title={next === 'light' ? '밝은 화면으로' : '어두운 화면으로'}
    >
      <span className="tt-track">
        <span className="tt-knob">
          {theme === 'dark' ? (
            <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4.5" fill="currentColor" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          )}
        </span>
      </span>
      <span className="tt-label">{theme === 'dark' ? '다크' : '라이트'}</span>
    </button>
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
