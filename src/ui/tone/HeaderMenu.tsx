// 위쪽 머리의 메뉴 버튼: 자주 쓰는 탭 줄에서 뺀 화면(실적 · ETF · 카이랄 네트워크 · 기관 공시 · 신규상장 · 매크로 · 리포트)과 설정을 모아 둔다.
import { useEffect, useRef, useState } from 'react';
import type { Page } from '../hud/Nav';
import { ICONS } from './icons';

const ITEMS: { k: Page; label: string; sub: string; hash: string }[] = [
  { k: 'earn', label: '실적', sub: '회사별 실적 발표와 어닝콜', hash: '#/earn' },
  { k: 'etf', label: 'ETF', sub: '지수, 레버리지, 업종, 테마 상품', hash: '#/etf' },
  { k: 'chiral', label: '카이랄 네트워크', sub: '기업 공급망과 경쟁 관계', hash: '#/chiral' },
  { k: 'inst', label: '기관 공시', sub: '큰손들의 분기별 보유 종목', hash: '#/inst' },
  { k: 'ipo', label: '신규상장', sub: '상장 일정과 공모 정보', hash: '#/ipo' },
  { k: 'macro', label: '매크로', sub: '시장을 움직이는 큰 사건', hash: '#/macro' },
  { k: 'brief', label: '리포트', sub: '매일 나오는 장 마감 정리', hash: '#/brief' },
  { k: 'set', label: '설정', sub: '화면, 기업 로고, 알림, 저장', hash: '#/set' },
];

export function HeaderMenu({ page }: { page: Page }) {
  const [on, setOn] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!on) return;
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOn(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOn(false);
      btn.current?.focus();
    };
    const close = () => setOn(false);
    document.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key);
    window.addEventListener('hashchange', close);
    return () => {
      document.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', key);
      window.removeEventListener('hashchange', close);
    };
  }, [on]);
  const here = ITEMS.some((x) => x.k === page);
  return (
    <div className="gm" ref={box}>
      <button ref={btn} className={`gm-btn ${on || here ? 'on' : ''}`} onClick={() => setOn(!on)} aria-expanded={on} aria-controls="gnb-menu" aria-label="메뉴">
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </button>
      {on && (
        <nav className="gm-pop" id="gnb-menu" aria-label="메뉴">
          {ITEMS.map((x) => (
            <a key={x.k} href={x.hash} className={page === x.k ? 'on' : ''} aria-current={page === x.k ? 'page' : undefined} onClick={() => setOn(false)}>
              <span className="gm-ico">{ICONS[x.k]}</span>
              <span className="gm-txt">
                <b>{x.label}</b>
                <i>{x.sub}</i>
              </span>
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}
