// 실시간 순위 (토스 앱 순위 화면 구성): 거래대금 · 거래량 · 급상승 · 급하락 · 인기(커뮤니티 화제) · 시가총액 · 거래 급증.
// 한 줄에 순위, 종목 로고, 이름, 현재가와 등락률, 관심 하트. 3위 아래에 커뮤니티 새 글 급상승 카드.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import type { Quote } from '../../engine/engine';
import type { EngineView } from '../useEngine';
import { big, int, pp, price, tone } from '../format';
import { CompanyLogo } from '../components/CompanyLogo';
import { LogoEditor } from './LogoEditor';
import { shortName } from '../../engine/data/nicknames';
import { PageTop } from './Nav';

type Key = 'cap' | 'value' | 'volume' | 'gain' | 'loss' | 'heat' | 'talk';
const TABS: { k: Key; label: string; hint: string }[] = [
  { k: 'value', label: '거래대금', hint: '오늘 정규장·확장 시간 거래대금 합' },
  { k: 'volume', label: '거래량', hint: '오늘 거래된 주식 수' },
  { k: 'gain', label: '급상승', hint: '전일 종가 대비 상승률' },
  { k: 'loss', label: '급하락', hint: '전일 종가 대비 하락률' },
  { k: 'talk', label: '인기', hint: '최근 1시간 커뮤니티 글 수' },
  { k: 'cap', label: '시가총액', hint: '실시간 시가총액 순' },
  { k: 'heat', label: '거래 급증', hint: '평소 대비 지금 거래가 몰리는 정도' },
];

const WATCH_KEY = 'nacsq-watch';
function loadWatch(): Set<string> {
  try {
    const a = JSON.parse(localStorage.getItem(WATCH_KEY) ?? '[]');
    return new Set(Array.isArray(a) ? a.map(String) : []);
  } catch {
    return new Set();
  }
}

export function Ranking({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [key, setKey] = useState<Key>('value');
  const [watch, setWatch] = useState<Set<string>>(loadWatch);
  const [logoEdit, setLogoEdit] = useState(false);
  const toggleWatch = (t: string) => {
    const w = new Set(watch);
    if (w.has(t)) w.delete(t);
    else w.add(t);
    setWatch(w);
    try {
      localStorage.setItem(WATCH_KEY, JSON.stringify([...w]));
    } catch {
      /* 저장 못 해도 화면에서는 유지 */
    }
  };
  const talk = useMemo(() => {
    const since = snap.now - 3600_000;
    const c: Record<string, number> = {};
    for (const p of eng.posts) {
      if (p.time < since) break;
      if (p.ticker) c[p.ticker] = (c[p.ticker] ?? 0) + 1;
    }
    return c;
  }, [eng.posts, Math.floor(snap.now / 15_000)]);

  const metric = (q: Quote): number => {
    switch (key) {
      case 'cap':
        return q.cap;
      case 'value':
        return q.value;
      case 'volume':
        return q.volume;
      case 'gain':
        return q.chgPct;
      case 'loss':
        return -q.chgPct;
      case 'heat':
        return q.heat;
      case 'talk':
        return talk[q.ticker] ?? 0;
    }
  };
  const rows = [...snap.quotes].sort((a, b) => metric(b) - metric(a));

  const [flash, setFlash] = useState<Record<string, number>>({});
  const last = useRef<Record<string, number>>({});
  useEffect(() => {
    const f: Record<string, number> = {};
    for (const q of snap.quotes) {
      const p = last.current[q.ticker];
      if (p !== undefined && p !== q.price) f[q.ticker] = q.price > p ? 1 : -1;
      last.current[q.ticker] = q.price;
    }
    setFlash(f);
  }, [snap.now]);

  // 커뮤니티 새 글이 가장 많이 붙는 종목
  const hot = Object.entries(talk).sort((a, b) => b[1] - a[1])[0];
  const hotCo = hot && hot[1] >= 3 ? COMPANIES[TICKER_INDEX[hot[0]]] : undefined;
  const sub = (q: Quote) => (key === 'volume' ? `${int(q.volume)}주` : key === 'heat' ? `평소 ${q.heat.toFixed(1)}배` : key === 'talk' ? `글 ${talk[q.ticker] ?? 0}개` : key === 'cap' ? big(q.cap) : key === 'value' ? big(q.value) : null);

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="rank" title="실시간 순위" sub={`${snap.sessionLabel} · ${TABS.find((t) => t.k === key)!.hint}`} />
      <section className="hud-panel rk-list">
        <nav className="rk-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.k} role="tab" aria-selected={key === t.k} className={key === t.k ? 'on' : ''} onClick={() => setKey(t.k)}>
              {t.label}
            </button>
          ))}
        </nav>
        {rows.map((q, i) => {
          const c = COMPANIES[TICKER_INDEX[q.ticker]];
          const on = watch.has(q.ticker);
          const v = sub(q);
          return (
            <div key={q.ticker}>
              <div className="rk-row" onClick={() => open(q.ticker)}>
                <span className="rk-no">{i + 1}</span>
                <CompanyLogo ticker={q.ticker} size={52} className="rk-logo" />
                <span className="rk-main">
                  <b className="rk-name">
                    {c.name}
                    {q.halted && <span className="tag warn">정지</span>}
                  </b>
                  <span className="rk-px">
                    <span className={flash[q.ticker] ? (flash[q.ticker] > 0 ? 'flash-up' : 'flash-down') : ''}>{price(q.price)} NUD</span> <em className={tone(q.chgPct)}>{pp(q.chgPct, 1)}</em>
                    {v && <i className="rk-sub">{v}</i>}
                  </span>
                </span>
                <button
                  className={`rk-heart ${on ? 'on' : ''}`}
                  aria-label={on ? `${c.name} 관심 해제` : `${c.name} 관심 추가`}
                  aria-pressed={on}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleWatch(q.ticker);
                  }}
                >
                  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden>
                    <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.1 5.3 3 1.7-1.9 3.2-3 5.3-3 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" />
                  </svg>
                </button>
              </div>
              {i === 2 && hotCo && (
                <button className="rk-hot" onClick={() => open(hotCo.ticker)}>
                  <span className="rk-fire" aria-hidden>
                    <svg viewBox="0 0 24 24" width="30" height="30">
                      <path d="M12 2c1 3.5 5.5 6 5.5 11.5A5.5 5.5 0 0 1 12 19a5.5 5.5 0 0 1-5.5-5.5c0-2.6 1.4-4.2 2.6-5.6.3 1.6 1 2.6 2 3.1C11.4 8.6 11 5 12 2z" fill="#ff4d5e" />
                      <path d="M12 12.5c1 1.3 2.3 2 2.3 3.6a2.3 2.3 0 0 1-4.6 0c0-1.2.8-2 2.3-3.6z" fill="#ff9aa3" />
                    </svg>
                  </span>
                  <span className="rk-hot-t">
                    <b>사람들이 많이 얘기하고 있어요</b>
                    <i>{shortName(hotCo.ticker, hotCo.name)} 커뮤니티 새 글 급상승</i>
                  </span>
                  <span className="rk-chev" aria-hidden>
                    ›
                  </span>
                </button>
              )}
            </div>
          );
        })}
        <button className="rk-logo-edit" onClick={() => setLogoEdit(true)}>
          종목 로고 바꾸기
        </button>
      </section>
      {logoEdit && <LogoEditor close={() => setLogoEdit(false)} />}
    </div>
  );
}
