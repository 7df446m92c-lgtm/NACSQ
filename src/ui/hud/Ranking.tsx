// 실시간 순위 (토스 앱 순위 화면 구성): 거래대금 · 거래량 · 급상승 · 급하락 · 시가총액 · 거래 급증.
// 한 줄에 순위, 종목 로고, 이름, 현재가와 등락률. 순위 탭의 넓은 화면(1000px 이상)에서는 거래대금·거래량·시가총액·오늘 범위까지 표로 펼친다. 메인 화면 "실시간 차트"도 같은 목록을 쓴다.
import { useEffect, useRef, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import type { Quote } from '../../engine/engine';
import type { EngineView } from '../useEngine';
import { big, int, pp, price, tone } from '../format';
import { CompanyLogo } from '../components/CompanyLogo';
import { LogoEditor } from './LogoEditor';
import { useKept } from '../kept';
import { PageTop } from './Nav';

export type RankKey = 'cap' | 'value' | 'volume' | 'gain' | 'loss' | 'heat';
export const RANK_TABS: { k: RankKey; label: string; hint: string }[] = [
  { k: 'value', label: '거래대금', hint: '오늘 정규장·확장 시간 거래대금 합' },
  { k: 'volume', label: '거래량', hint: '오늘 거래된 주식 수' },
  { k: 'gain', label: '급상승', hint: '전일 종가 대비 상승률' },
  { k: 'loss', label: '급하락', hint: '전일 종가 대비 하락률' },
  { k: 'cap', label: '시가총액', hint: '실시간 시가총액 순' },
  { k: 'heat', label: '거래 급증', hint: '평소 대비 지금 거래가 몰리는 정도' },
];

const metric = (key: RankKey, q: Quote): number => {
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
  }
};

const subText = (key: RankKey, q: Quote) =>
  key === 'volume' ? `${int(q.volume)}주` : key === 'heat' ? `평소 ${q.heat.toFixed(1)}배` : key === 'cap' ? big(q.cap) : key === 'value' ? big(q.value) : null;

/** 순위 탭 줄 */
export function RankTabs({ value, set, tabs = RANK_TABS }: { value: RankKey; set: (k: RankKey) => void; tabs?: typeof RANK_TABS }) {
  return (
    <nav className="rk-tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.k} role="tab" aria-selected={value === t.k} className={value === t.k ? 'on' : ''} onClick={() => set(t.k)}>
          {t.label}
        </button>
      ))}
    </nav>
  );
}

/** 넓은 화면 표의 오른쪽 칸들. on = 이 순위에서 기준이 되는 칸 */
const COLS: { label: string; on?: RankKey[]; cls?: (q: Quote) => string; text: (q: Quote) => string }[] = [
  { label: '현재가', cls: () => 'px', text: (q) => price(q.price) },
  { label: '등락률', on: ['gain', 'loss'], cls: (q) => tone(q.chgPct), text: (q) => pp(q.chgPct) },
  { label: '거래대금', on: ['value'], text: (q) => big(q.value) },
  { label: '거래량', on: ['volume'], text: (q) => big(q.volume) },
  { label: '시가총액', on: ['cap'], text: (q) => big(q.cap) },
  { label: '평소 대비', on: ['heat'], text: (q) => `${q.heat.toFixed(1)}배` },
];

/** 오늘 최저가와 최고가 사이에서 지금 가격이 있는 자리 */
function DayRange({ q }: { q: Quote }) {
  const at = q.high > q.low ? Math.min(1, Math.max(0, (q.price - q.low) / (q.high - q.low))) : 0.5;
  return (
    <span className="rk-cell rk-range">
      <span className="rk-bar">
        <i style={{ left: `${at * 100}%` }} />
      </span>
      <span className="rk-ends">
        <span>{price(q.low)}</span>
        <span>{price(q.high)}</span>
      </span>
    </span>
  );
}

/** 순위 목록 (가격이 바뀐 줄은 잠깐 깜빡인다) */
export function RankList({ quotes, rankKey, open, limit, logo = 52, wide = false }: { quotes: Quote[]; rankKey: RankKey; open: (t: string) => void; limit?: number; logo?: number; wide?: boolean }) {
  const rows = [...quotes].sort((a, b) => metric(rankKey, b) - metric(rankKey, a)).slice(0, limit ?? quotes.length);
  const [flash, setFlash] = useState<Record<string, number>>({});
  const last = useRef<Record<string, number>>({});
  useEffect(() => {
    const f: Record<string, number> = {};
    for (const q of quotes) {
      const p = last.current[q.ticker];
      if (p !== undefined && p !== q.price) f[q.ticker] = q.price > p ? 1 : -1;
      last.current[q.ticker] = q.price;
    }
    setFlash(f);
  }, [quotes]);
  return (
    <div className={`rk-rows ${wide ? 'rk-wide' : ''}`}>
      {wide && (
        <div className="rk-head">
          <span>종목</span>
          {COLS.map((c) => (
            <span key={c.label} className={c.on?.includes(rankKey) ? 'on' : ''}>
              {c.label}
            </span>
          ))}
          <span className="rk-range">하루 최저 · 최고</span>
        </div>
      )}
      {rows.map((q, i) => {
        const c = COMPANIES[TICKER_INDEX[q.ticker]];
        const v = subText(rankKey, q);
        return (
          <div key={q.ticker} className="rk-row" onClick={() => open(q.ticker)}>
            <span className="rk-no">{i + 1}</span>
            <CompanyLogo ticker={q.ticker} size={logo} className="rk-logo" />
            <span className="rk-main">
              <b className="rk-name">
                {c.name}
                {q.halted && <span className="tag warn">정지</span>}
              </b>
              <span className="rk-px">
                <span className={flash[q.ticker] ? (flash[q.ticker] > 0 ? 'flash-up' : 'flash-down') : ''}>{price(q.price)} NUD</span> <em className={tone(q.chgPct)}>{pp(q.chgPct, 1)}</em>
                {v && <i className="rk-sub">{v}</i>}
              </span>
              {wide && (
                <span className="rk-cell rk-info">
                  {q.ticker} · {SECTORS[c.sector]}
                </span>
              )}
            </span>
            {wide &&
              COLS.map((x) => (
                <span key={x.label} className={`rk-cell ${x.cls?.(q) ?? ''} ${x.on?.includes(rankKey) ? 'on' : ''}`}>
                  {x.label === '현재가' ? <span className={flash[q.ticker] ? (flash[q.ticker] > 0 ? 'flash-up' : 'flash-down') : ''}>{x.text(q)}</span> : x.text(q)}
                </span>
              ))}
            {wide && <DayRange q={q} />}
          </div>
        );
      })}
    </div>
  );
}

export function Ranking({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [key, setKey] = useKept<RankKey>('rank.key', 'value');
  const [logoEdit, setLogoEdit] = useState(false);
  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="rank" title="실시간 순위" sub={`${snap.sessionLabel} · ${(snap.session === 'closed' ? RANK_TABS.find((t) => t.k === key)!.hint.replace('오늘', '마지막 거래일') : RANK_TABS.find((t) => t.k === key)!.hint)}`} />
      <section className="hud-panel rk-list">
        <RankTabs value={key} set={setKey} />
        <RankList quotes={snap.quotes} rankKey={key} open={open} wide />
        <button className="rk-logo-edit" onClick={() => setLogoEdit(true)}>
          종목 로고 바꾸기
        </button>
      </section>
      {logoEdit && <LogoEditor now={snap.now} close={() => setLogoEdit(false)} />}
    </div>
  );
}
