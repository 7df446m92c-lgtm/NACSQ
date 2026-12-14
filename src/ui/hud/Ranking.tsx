// 실시간 순위: 시가총액 · 거래대금 · 거래량 · 급상승 · 급하락 · 거래 급증 · 커뮤니티 화제
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import type { Quote } from '../../engine/engine';
import type { EngineView } from '../useEngine';
import { big, int, pp, price, tone } from '../format';
import { PageTop } from './Nav';

type Key = 'cap' | 'value' | 'volume' | 'gain' | 'loss' | 'heat' | 'talk';
const TABS: { k: Key; label: string; hint: string }[] = [
  { k: 'cap', label: '시가총액', hint: '실시간 시가총액 순' },
  { k: 'value', label: '거래대금', hint: '오늘 정규장·확장 시간 거래대금 합' },
  { k: 'volume', label: '거래량', hint: '오늘 거래된 주식 수' },
  { k: 'gain', label: '급상승', hint: '전일 종가 대비 상승률' },
  { k: 'loss', label: '급하락', hint: '전일 종가 대비 하락률' },
  { k: 'heat', label: '거래 급증', hint: '평소 대비 지금 거래가 몰리는 정도' },
  { k: 'talk', label: '커뮤니티 화제', hint: '최근 1시간 NUX Space 글 수' },
];

export function Ranking({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [key, setKey] = useState<Key>('cap');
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

  // 순위 변동: 1분 전 순위와 비교
  const prev = useRef<{ key: Key; at: number; rank: Record<string, number>; shown: Record<string, number> }>({ key, at: 0, rank: {}, shown: {} });
  const now = snap.now;
  const cur: Record<string, number> = Object.fromEntries(rows.map((q, i) => [q.ticker, i]));
  if (prev.current.key !== key) prev.current = { key, at: now, rank: cur, shown: cur };
  else if (now - prev.current.at >= 60_000) prev.current = { key, at: now, rank: cur, shown: prev.current.rank };
  const base = prev.current.shown;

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

  const showVal = (q: Quote) =>
    key === 'volume' ? `${int(q.volume)}주` : key === 'heat' ? `평소 ${q.heat.toFixed(1)}배` : key === 'talk' ? `글 ${talk[q.ticker] ?? 0}개` : big(q.value);

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="rank" title="실시간 순위" sub={`${snap.sessionLabel} · ${TABS.find((t) => t.k === key)!.hint}`} />
      <div className="rank-tabs">
        {TABS.map((t) => (
          <button key={t.k} className={key === t.k ? 'on' : ''} onClick={() => setKey(t.k)}>
            {t.label}
          </button>
        ))}
      </div>
      <section className="hud-panel rank-table">
        <div className="rt-row rt-head">
          <span>순위</span>
          <span>종목</span>
          <span className="r">현재가</span>
          <span className="r">등락률</span>
          <span className="r">{key === 'volume' ? '거래량' : key === 'heat' ? '거래 열기' : key === 'talk' ? '화제' : '거래대금'}</span>
          <span className="r">시가총액</span>
          <span className="hide-sm">산업</span>
        </div>
        {rows.map((q, i) => {
          const c = COMPANIES[TICKER_INDEX[q.ticker]];
          const d = (base[q.ticker] ?? i) - i;
          return (
            <div key={q.ticker} className="rt-row" onClick={() => open(q.ticker)}>
              <span className="mono rk">
                {i + 1}
                {d !== 0 && <em className={d > 0 ? 'up' : 'down'}>{d > 0 ? `▲${d}` : `▼${-d}`}</em>}
              </span>
              <span className="nm">
                <b>{c.name}</b>
                <i className="mono dim">{q.ticker}</i>
                {q.halted && <span className="tag warn">정지</span>}
              </span>
              <span className={`mono r ${flash[q.ticker] ? (flash[q.ticker] > 0 ? 'flash-up' : 'flash-down') : ''}`}>{price(q.price)}</span>
              <span className={`mono r ${tone(q.chgPct)}`}>{pp(q.chgPct)}</span>
              <span className="mono r">{showVal(q)}</span>
              <span className="mono r">{big(q.cap)}</span>
              <span className="dim hide-sm">{SECTORS[c.sector]}</span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
