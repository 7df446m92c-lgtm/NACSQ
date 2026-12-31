// 모든 화면 위쪽 머리 (토스증권 PC 웹처럼): 로고 · 탭 글자 · 오른쪽에 밝은/어두운 화면 · 장 상태·시각 · 종목 검색 · 메뉴 버튼 (PC와 모바일이 같은 순서).
// 종목 검색은 돋보기나 키보드 "/"로 연다. 이름·티커·별명 어느 것으로도 찾는다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_COMPANIES, ALL_INDEX, COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { ETFS, etfOf } from '../../engine/data/etfs';
import { holidayNow } from '../../engine/calendar';
import { upcomingListings } from '../../engine/listings';
import { NICKS } from '../../engine/data/nicknames';
import type { EngineView } from '../useEngine';
import { COMMODITIES, commodityOf, commodityQuote, findCommodities, openCommodity } from '../commodity';
import { SOON, isSoon, nameOf, quoteOf } from '../quotes';
import { countdown, pp, price, tone } from '../format';
import { NacsqMark } from '../components/Logo';
import { CompanyLogo } from '../components/CompanyLogo';
import { ThemeToggle, type Page } from '../hud/Nav';
import { HeaderMenu } from './HeaderMenu';

// 순서: 시장(첫 화면) → 시세(순위 · 히트맵) → 정보(뉴스 · 실적 · 캘린더) → 커뮤니티. 설정의 시작 화면 목록과 맞춘다
const TABS: { k: Exclude<Page, 'stock'>; label: string; hash: string }[] = [
  { k: 'main', label: '시장', hash: '#/' },
  { k: 'rank', label: '실시간 순위', hash: '#/rank' },
  { k: 'map', label: '히트맵', hash: '#/map' },
  { k: 'news', label: '뉴스', hash: '#/news' },
  { k: 'earn', label: '실적', hash: '#/earn' },
  { k: 'cal', label: '캘린더', hash: '#/cal' },
  { k: 'nux', label: '커뮤니티', hash: '#/nux' },
];

export function SiteHeader({ eng, page, open }: { eng: EngineView; page: Page; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [search, setSearch] = useState(false);
  const left = snap.sessionEnd - snap.now;
  const holiday = snap.session === 'closed' ? holidayNow(snap.now) : null;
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
    <header className={`gnb ${page === 'stock' ? 'on-stock' : ''}`}>
      <div className="gnb-in">
        <a className="gnb-brand" href="#/" aria-label="NACSQ 홈">
          <NacsqMark size={28} />
          <b>NACSQ</b>
        </a>
        <nav className="gnb-tabs" aria-label="화면">
          {TABS.map((t) => (
            <a key={t.k} href={t.hash} className={page === t.k ? 'on' : ''} aria-current={page === t.k ? 'page' : undefined} onClick={() => page === t.k && window.scrollTo({ top: 0, behavior: 'smooth' })}>
              {t.label}
            </a>
          ))}
        </nav>
        <div className="gnb-right">
          <ThemeToggle />
          <span className={`gnb-session s-${snap.session}`} title="NACSQ 장 상태 · 한국 시각">
            <i />
            {holiday ? `휴장 · ${holiday}` : snap.sessionLabel}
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
          <HeaderMenu page={page} />
        </div>
      </div>
      {search && <StockSearch eng={eng} close={() => setSearch(false)} open={open} />}
    </header>
  );
}

type Hit = { kind: 'stock' | 'etf' | 'soon' | 'cm'; id: string };

/** 검색 창: 상장 종목, ETF, 상장 예정 회사, 원자재 */
function StockSearch({ eng, close, open }: { eng: EngineView; close: () => void; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/\s+/g, '');
    const cm = (xs: typeof COMMODITIES): Hit[] => xs.map((c) => ({ kind: 'cm', id: c.key }));
    const soon = upcomingListings(snap.now).map((l) => l.company).filter((c) => !(c.ticker in TICKER_INDEX));
    const asSoon = (xs: typeof soon): Hit[] => xs.map((c) => ({ kind: 'soon', id: c.ticker }));
    if (!s) return [...[...snap.quotes].sort((a, b) => b.value - a.value).slice(0, 8).map((x): Hit => ({ kind: 'stock', id: x.ticker })), ...asSoon(soon), ...cm(COMMODITIES)];
    const match = (c: { ticker: string; name: string }) => [c.ticker, c.name, NICKS[c.ticker] ?? ''].some((x) => x.toLowerCase().replace(/\s+/g, '').includes(s));
    return [...COMPANIES.filter(match).map((c): Hit => ({ kind: 'stock', id: c.ticker })), ...asSoon(soon.filter(match)), ...ETFS.filter((e) => match(e) || 'etf'.startsWith(s) || e.target.toLowerCase().replace(/\s+/g, '').includes(s)).map((e): Hit => ({ kind: 'etf', id: e.ticker })), ...cm(findCommodities(q))];
  }, [q, snap.quotes]);
  const go = (h: Hit) => {
    close();
    if (h.kind === 'cm') openCommodity(h.id as 'CL');
    else open(h.id);
  };
  return (
    <div className="srch-back" onMouseDown={close}>
      <div className="srch" role="dialog" aria-label="종목·ETF·원자재 검색" onMouseDown={(e) => e.stopPropagation()}>
        <div className="srch-input">
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
            <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
            <path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
          <input
            ref={input}
            value={q}
            placeholder="종목, ETF, 원자재를 검색하세요"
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
        <div className="srch-cap">{q.trim() ? `검색 결과 ${list.length}개` : '지금 거래가 많은 종목 · 상장 예정 · 원자재'}</div>
        <ul className="srch-list">
          {list.map((h, i) => {
            const c = h.kind === 'cm' || h.kind === 'etf' ? null : ALL_COMPANIES[ALL_INDEX[h.id]];
            const x = h.kind === 'cm' ? commodityQuote(snap, h.id as 'CL') : h.kind === 'soon' || isSoon(h.id, snap.now) ? null : quoteOf(snap, h.id);
            return (
              <li key={h.id} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => go(h)}>
                {h.kind !== 'cm' ? <CompanyLogo ticker={h.id} size={36} /> : <CommodityMark id={h.id} />}
                <span className="srch-name">
                  <b>{h.kind === 'cm' ? commodityOf(h.id)!.name : nameOf(h.id)}</b>
                  <i>
                    {h.id} · {c ? SECTORS[c.sector] : h.kind === 'etf' ? etfOf(h.id)!.line : '원자재'}
                  </i>
                </span>
                <span className="srch-px tnum">
                  {x ? (
                    <>
                      {price(x.price)}
                      <em className={tone(x.chgPct)}>{pp(x.chgPct, 1)}</em>
                    </>
                  ) : (
                    <em>{h.kind === 'etf' ? SOON : '상장 예정'}</em>
                  )}
                </span>
              </li>
            );
          })}
          {!list.length && <li className="srch-empty">찾는 종목, ETF, 원자재가 없어요</li>}
        </ul>
      </div>
    </div>
  );
}

/** 원자재 표시: 로고 자리에 넣는 육각형 */
function CommodityMark({ id }: { id: string }) {
  const c = commodityOf(id)!;
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden style={{ flex: 'none' }}>
      <path d="M18 2.5 31.5 10.2v15.6L18 33.5 4.5 25.8V10.2Z" fill={c.color} />
      <text x="18" y="22" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">
        {id}
      </text>
    </svg>
  );
}
