// 골라보기: 조건으로 종목 거르기 (산업 · 규모 · 오늘 등락 · 거래 열기 · VIB/UNO 노출)
import { useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX, type Exposure, type SectorCode } from '../../engine/data/companies';
import type { Quote } from '../../engine/engine';
import type { EngineView } from '../useEngine';
import { big, pp, price, tone } from '../format';
import { PageTop } from './Nav';

type Size = '' | 'large' | 'mid' | 'small';
type Move = '' | 'up3' | 'up' | 'down' | 'down3';
type Expo = '' | 'vibProd' | 'vibHigh' | 'unoProd' | 'unoHigh';
type Sort = 'cap' | 'chg' | 'value' | 'heat' | 'beta';

const T = 1e12;
const SIZE: { k: Size; label: string }[] = [
  { k: '', label: '전체' },
  { k: 'large', label: '대형 5조↑' },
  { k: 'mid', label: '중형 1~5조' },
  { k: 'small', label: '소형 1조↓' },
];
const MOVE: { k: Move; label: string }[] = [
  { k: '', label: '전체' },
  { k: 'up3', label: '+3% 이상' },
  { k: 'up', label: '오름' },
  { k: 'down', label: '내림' },
  { k: 'down3', label: '-3% 이하' },
];
const EXPO: { k: Expo; label: string }[] = [
  { k: '', label: '전체' },
  { k: 'vibProd', label: 'VIB 생산' },
  { k: 'vibHigh', label: 'VIB 많이 씀' },
  { k: 'unoProd', label: 'UNO 생산' },
  { k: 'unoHigh', label: 'UNO 많이 씀' },
];

const USED_SECTORS = (Object.keys(SECTORS) as SectorCode[]).filter((s) => COMPANIES.some((c) => c.sector === s));

const is = (e: Exposure, want: '생산' | '높음') => e === want;

export function Screener({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [sectors, setSectors] = useState<SectorCode[]>([]);
  const [size, setSize] = useState<Size>('');
  const [move, setMove] = useState<Move>('');
  const [expo, setExpo] = useState<Expo>('');
  const [hot, setHot] = useState(false);
  const [sort, setSort] = useState<Sort>('cap');
  const [asc, setAsc] = useState(false);

  const pass = (q: Quote) => {
    const c = COMPANIES[TICKER_INDEX[q.ticker]];
    if (sectors.length && !sectors.includes(c.sector) && !(c.sector2 && sectors.includes(c.sector2))) return false;
    if (size === 'large' && q.cap < 5 * T) return false;
    if (size === 'mid' && (q.cap < T || q.cap >= 5 * T)) return false;
    if (size === 'small' && q.cap >= T) return false;
    if (move === 'up3' && q.chgPct < 3) return false;
    if (move === 'up' && q.chgPct <= 0) return false;
    if (move === 'down' && q.chgPct >= 0) return false;
    if (move === 'down3' && q.chgPct > -3) return false;
    if (expo === 'vibProd' && !is(c.vib, '생산')) return false;
    if (expo === 'vibHigh' && !is(c.vib, '높음')) return false;
    if (expo === 'unoProd' && !is(c.uno, '생산')) return false;
    if (expo === 'unoHigh' && !is(c.uno, '높음')) return false;
    if (hot && q.heat < 2) return false;
    return true;
  };
  const val = (q: Quote) => {
    const c = COMPANIES[TICKER_INDEX[q.ticker]];
    return sort === 'cap' ? q.cap : sort === 'chg' ? q.chgPct : sort === 'value' ? q.value : sort === 'heat' ? q.heat : c.beta;
  };
  const rows = snap.quotes.filter(pass).sort((a, b) => (asc ? val(a) - val(b) : val(b) - val(a)));
  const toggleSector = (s: SectorCode) => setSectors(sectors.includes(s) ? sectors.filter((x) => x !== s) : [...sectors, s]);
  const reset = () => (setSectors([]), setSize(''), setMove(''), setExpo(''), setHot(false));
  const head = (k: Sort, label: string, cls = '') => (
    <button className={`r sortable ${cls} ${sort === k ? 'on' : ''}`} onClick={() => (sort === k ? setAsc(!asc) : (setSort(k), setAsc(false)))}>
      {label}
      {sort === k ? (asc ? ' ↑' : ' ↓') : ''}
    </button>
  );

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="screen" title="골라보기" sub={<>조건에 맞는 종목 {rows.length}개 / 전체 {snap.quotes.length}개</>} />
      <div className="screen-grid">
        <section className="hud-panel screen-filters">
          <h3>
            <b>//</b> 산업 <span>여러 개 고를 수 있어요</span>
          </h3>
          <div className="pill-row">
            {USED_SECTORS.map((s) => (
              <button key={s} className={sectors.includes(s) ? 'on' : ''} onClick={() => toggleSector(s)}>
                {SECTORS[s]}
              </button>
            ))}
          </div>
          <Pills title="규모" items={SIZE} v={size} set={setSize} />
          <Pills title="오늘 등락" items={MOVE} v={move} set={setMove} />
          <Pills title="원자재 노출" items={EXPO} v={expo} set={setExpo} />
          <h3>
            <b>//</b> 거래
          </h3>
          <div className="pill-row">
            <button className={hot ? 'on' : ''} onClick={() => setHot(!hot)}>
              지금 거래 몰림 (평소 2배↑)
            </button>
          </div>
          <button className="more" onClick={reset}>
            조건 초기화
          </button>
        </section>

        <section className="hud-panel rank-table screen-table">
          <div className="rt-row rt-head">
            <span>#</span>
            <span>종목</span>
            <span className="r">현재가</span>
            {head('chg', '등락률')}
            {head('value', '거래대금')}
            {head('cap', '시가총액')}
            {head('beta', '베타', 'hide-sm')}
          </div>
          {rows.map((q, i) => {
            const c = COMPANIES[TICKER_INDEX[q.ticker]];
            return (
              <div key={q.ticker} className="rt-row" onClick={() => open(q.ticker)}>
                <span className="mono rk">{i + 1}</span>
                <span className="nm">
                  <b>{c.name}</b>
                  <i className="mono dim">
                    {q.ticker} · {SECTORS[c.sector]}
                  </i>
                  {q.heat >= 2 && <span className="tag hot">🔥 {q.heat.toFixed(1)}배</span>}
                </span>
                <span className="mono r">{price(q.price)}</span>
                <span className={`mono r ${tone(q.chgPct)}`}>{pp(q.chgPct)}</span>
                <span className="mono r">{big(q.value)}</span>
                <span className="mono r">{big(q.cap)}</span>
                <span className="mono r hide-sm">{c.beta.toFixed(2)}</span>
              </div>
            );
          })}
          {!rows.length && <div className="empty">조건에 맞는 종목이 없어요. 조건을 조금 풀어 보세요.</div>}
        </section>
      </div>
    </div>
  );
}

function Pills<K extends string>({ title, items, v, set }: { title: string; items: { k: K; label: string }[]; v: K; set: (k: K) => void }) {
  return (
    <>
      <h3>
        <b>//</b> {title}
      </h3>
      <div className="pill-row">
        {items.map((it) => (
          <button key={it.k} className={v === it.k ? 'on' : ''} onClick={() => set(it.k)}>
            {it.label}
          </button>
        ))}
      </div>
    </>
  );
}
