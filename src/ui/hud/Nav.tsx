// 위쪽 탭: 메인 · NUX Space · NUX Calendar
export type Page = 'main' | 'nux' | 'cal' | 'stock';

const TABS: { k: Exclude<Page, 'stock'>; label: string; hash: string }[] = [
  { k: 'main', label: 'MARKET', hash: '#/' },
  { k: 'nux', label: 'NUX Space', hash: '#/nux' },
  { k: 'cal', label: 'NUX Calendar', hash: '#/cal' },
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
