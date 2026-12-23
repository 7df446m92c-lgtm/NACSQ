// 모든 화면 위쪽 머리 (토스증권 PC 웹처럼): 로고 · 탭 글자 · 오른쪽에 장 상태·시각 · 종목 검색 · 밝은/어두운 화면.
// 종목 검색은 돋보기나 키보드 "/"로 연다. 이름·티커·별명 어느 것으로도 찾는다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { NICKS } from '../../engine/data/nicknames';
import type { EngineView } from '../useEngine';
import { countdown, pp, price, tone } from '../format';
import { NacsqMark } from '../components/Logo';
import { CompanyLogo } from '../components/CompanyLogo';
import { ThemeToggle, type Page } from '../hud/Nav';

const TABS: { k: Exclude<Page, 'stock'>; label: string; hash: string }[] = [
  { k: 'rank', label: '실시간 순위', hash: '#/rank' },
  { k: 'news', label: '뉴스', hash: '#/news' },
  { k: 'nux', label: '커뮤니티', hash: '#/nux' },
  { k: 'map', label: '히트맵', hash: '#/map' },
  { k: 'chiral', label: '카이랄 네트워크', hash: '#/chiral' },
  { k: 'cal', label: '캘린더', hash: '#/cal' },
  { k: 'ipo', label: '신규상장', hash: '#/ipo' },
  { k: 'macro', label: '매크로', hash: '#/macro' },
  { k: 'brief', label: '리포트', hash: '#/brief' },
];

export function SiteHeader({ eng, page, open }: { eng: EngineView; page: Page; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [search, setSearch] = useState(false);
  const left = snap.sessionEnd - snap.now;
  const kst = new Date(snap.now + 9 * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key === '/' && !(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable))) {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  return (
    <header className="gnb">
      <div className="gnb-in">
        <a className="gnb-brand" href="#/" aria-label="NACSQ 홈">
          <NacsqMark size={28} />
          <b>NACSQ</b>
        </a>
        <nav className="gnb-tabs" aria-label="화면">
          {TABS.map((t) => (
            <a key={t.k} href={t.hash} className={page === t.k ? 'on' : ''} aria-current={page === t.k ? 'page' : undefined}>
              {t.label}
            </a>
          ))}
        </nav>
        <div className="gnb-right">
          <span className={`gnb-session s-${snap.session}`} title="NACSQ 장 상태 · 한국 시각">
            <i />
            {snap.sessionLabel}
            {left > 0 && snap.session !== 'closed' && <em className="tnum"> {countdown(left)}</em>}
            <span className="gnb-clock tnum">
              {pad(kst.getUTCHours())}:{pad(kst.getUTCMinutes())}
            </span>
          </span>
          <button className="gnb-search" onClick={() => setSearch(true)} aria-label="종목 검색">
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
              <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
              <path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
            <span className="gnb-search-hint">
              <kbd>/</kbd> 를 눌러 검색하세요
            </span>
          </button>
          <ThemeToggle />
        </div>
      </div>
      {search && <StockSearch eng={eng} close={() => setSearch(false)} open={open} />}
    </header>
  );
}

/** 종목 검색 창 */
function StockSearch({ eng, close, open }: { eng: EngineView; close: () => void; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/\s+/g, '');
    const all = COMPANIES.map((c) => c.ticker);
    if (!s) return [...snap.quotes].sort((a, b) => b.value - a.value).map((x) => x.ticker).slice(0, 8);
    return all.filter((t) => {
      const c = COMPANIES[TICKER_INDEX[t]];
      return [c.ticker, c.name, NICKS[t] ?? ''].some((x) => x.toLowerCase().replace(/\s+/g, '').includes(s));
    });
  }, [q, snap.quotes]);
  const go = (t: string) => {
    close();
    open(t);
  };
  return (
    <div className="srch-back" onMouseDown={close}>
      <div className="srch" role="dialog" aria-label="종목 검색" onMouseDown={(e) => e.stopPropagation()}>
        <div className="srch-input">
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
            <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
            <path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
          <input
            ref={input}
            value={q}
            placeholder="종목 이름이나 티커를 검색하세요"
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') close();
              else if (e.key === 'ArrowDown') (e.preventDefault(), setSel((v) => Math.min(list.length - 1, v + 1)));
              else if (e.key === 'ArrowUp') (e.preventDefault(), setSel((v) => Math.max(0, v - 1)));
              else if (e.key === 'Enter' && list[sel]) go(list[sel]);
            }}
          />
          <button className="srch-x" onClick={close} aria-label="닫기">
            닫기
          </button>
        </div>
        <div className="srch-cap">{q.trim() ? `검색 결과 ${list.length}개` : '지금 거래가 많은 종목'}</div>
        <ul className="srch-list">
          {list.map((t, i) => {
            const c = COMPANIES[TICKER_INDEX[t]];
            const x = snap.quotes[TICKER_INDEX[t]];
            return (
              <li key={t} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => go(t)}>
                <CompanyLogo ticker={t} size={36} />
                <span className="srch-name">
                  <b>{c.name}</b>
                  <i>
                    {t} · {SECTORS[c.sector]}
                  </i>
                </span>
                <span className="srch-px tnum">
                  {price(x.price)}
                  <em className={tone(x.chgPct)}>{pp(x.chgPct, 1)}</em>
                </span>
              </li>
            );
          })}
          {!list.length && <li className="srch-empty">찾는 종목이 없어요</li>}
        </ul>
      </div>
    </div>
  );
}
