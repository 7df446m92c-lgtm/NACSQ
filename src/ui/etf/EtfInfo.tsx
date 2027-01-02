// ETF 종목 화면의 구성 종목 탭과 상품정보 탭
import { useEffect, useState } from 'react';
import { ETFS, isNew, levLabel, type EtfDef } from '../../engine/data/etfs';
import type { EtfQuote, EtfReturn, EtfView } from '../../engine/etf';
import { isEtfNews } from '../../engine/etfNews';
import { isMajorNews } from '../../engine/newsLevel';
import type { NewsItem, Post } from '../../engine/types';
import { CompanyLogo } from '../components/CompanyLogo';
import { COMMODITIES } from '../commodity';
import { big, pct, pp, price, tone } from '../format';
import { SOON, isSoon, nameOf, quoteOf } from '../quotes';
import type { EngineView } from '../useEngine';
import './etf.css';

/** 구성 종목과 수익률. 1분에 한 번 다시 받는다 */
export function useEtfView(eng: EngineView, ticker: string | null): EtfView | null {
  const [got, setGot] = useState<EtfView | null>(null);
  const minute = Math.floor(eng.snap!.now / 60_000);
  useEffect(() => {
    if (!ticker) return;
    let alive = true;
    void eng.request({ kind: 'etf', ticker }).then((r) => alive && r.kind === 'etf' && setGot(r.view));
    return () => {
      alive = false;
    };
  }, [ticker, minute, eng.request]);
  return got && got.ticker === ticker ? got : null;
}

const RATE = /국채|금리|연준|연합준비은행/;
/** 이 ETF와 관련 있는 기사·글을 고른다. 출시를 다룬 기사는 이름이 나온 상품이면 어디서나 보인다 */
export function etfTopic(e: EtfDef, view: EtfView | null): { news: (n: NewsItem) => boolean; post: (p: Post) => boolean } {
  const base = baseTopic(e, view);
  const mine = (n: NewsItem) => isEtfNews(n.story?.kind) && ((isNew(e) ? WIDE : ALL_WIDE).has(n.story!.kind!) || `${n.headline} ${n.body}`.includes(e.ticker));
  return { news: (n) => mine(n) || (!isEtfNews(n.story?.kind) && base.news(n)), post: (p) => p.text.includes(e.ticker) || (!p.text.includes('ETF') && base.post(p)) };
}
/** 모든 ETF를 다룬 기사와, 새로 나온 상품을 함께 다룬 기사 */
const ALL_WIDE = new Set(['etfmonth']);
const WIDE = new Set(['etfann', 'etfstudy', 'etfeve', 'etfday', 'etfwrap', 'etfmonth']);

function baseTopic(e: EtfDef, view: EtfView | null): { news: (n: NewsItem) => boolean; post: (p: Post) => boolean } {
  const tr = e.track;
  const named = (p: Post) => p.text.includes(e.ticker);
  if (tr.t === 'fut' || tr.t === 'bond') {
    const re = tr.t === 'bond' ? RATE : COMMODITIES.find((c) => c.fut === tr.key)!.talk;
    return { news: (n) => re.test(n.headline), post: (p) => named(p) || re.test(p.text) };
  }
  if (tr.t === 'stock' || (tr.t === 'basket' && tr.pick.by !== 'equal' && tr.pick.by !== 'top')) {
    const own = new Set((view?.holdings ?? []).slice(0, 10).map((h) => h.ticker));
    return { news: (n) => n.tickers.some((t) => own.has(t)), post: (p) => named(p) || (!!p.ticker && own.has(p.ticker)) };
  }
  return { news: (n) => n.category === 'macro' || /^정규장 마감/.test(n.headline) || (isMajorNews(n) && n.category !== 'society' && !/(급등|급락)$/.test(n.headline)), post: (p) => named(p) || !p.ticker };
}

export function EtfHoldings({ eng, e, view, open }: { eng: EngineView; e: EtfDef; view: EtfView | null; open: (t: string) => void }) {
  const [all, setAll] = useState(false);
  if (!view) return <div className="ts-empty">구성 종목을 불러오는 중…</div>;
  const list = all ? view.holdings : view.holdings.slice(0, 10);
  const top = view.holdings[0]?.weight ?? 1;
  const md = (d: string) => d.replaceAll('-', '.');
  return (
    <section className="ts-card">
      <h3 className="ts-h3">구성 종목 {view.holdings.length}개</h3>
      <p className="ei-note">
        {e.lev !== 1 && '선물과 스왑으로 따라가는 종목이에요. '}
        {e.track.t === 'basket' ? (view.rebalanced ? `${md(view.rebalanced)}에 비중을 맞췄고, 다음 정기 변경은 ${md(view.next!)}이에요.` : '출시할 때 담을 종목이에요. 비중은 12월 31일 종가로 확정해요.') : e.track.t === 'stock' ? '이 종목 하나만 따라가요.' : 'NACSQ Composite의 지금 비중이에요. 한 종목은 정기 변경 때 10%까지만 담아요.'}
      </p>
      <ul className="ei-hold">
        {list.map((h) => {
          const q = quoteOf(eng.snap!, h.ticker);
          return (
            <li key={h.ticker}>
              <button onClick={() => open(h.ticker)}>
                <CompanyLogo ticker={h.ticker} size={38} />
                <span className="ei-name">
                  <b>{nameOf(h.ticker)}</b>
                  <span className="ei-bar">
                    <i style={{ width: `${(h.weight / top) * 100}%` }} />
                  </span>
                </span>
                <span className="ei-w ts-num">
                  <b>{(h.weight * 100).toFixed(1)}%</b>
                  {q && <em className={tone(q.chgPct)}>{pp(q.chgPct)}</em>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {view.holdings.length > 10 && (
        <button className="ei-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? '접기' : `${view.holdings.length - 10}개 더 보기`}
        </button>
      )}
    </section>
  );
}

const SPAN: Record<EtfReturn['key'], string> = { '1w': '1주', '1m': '1달', '3m': '3달', '1y': '1년', '5y': '5년', all: '상장 이후' };

export function EtfInfo({ e, q, view }: { e: EtfDef; q: EtfQuote; view: EtfView | null }) {
  const lev = levLabel(e);
  const same = e.lev === 1 && (e.track.t === 'index' || e.track.t === 'basket');
  // 배수대로 나오지 않는 것은 한 달은 지나야 눈에 보인다
  const y = view && (view.returns.find((r) => r.key === '1y') ?? (view.returns.some((r) => r.key === '1m') ? view.returns.find((r) => r.key === 'all') : undefined));
  const kv: [string, string][] = [
    ['운용사', e.issuer],
    ['따라가는 것', e.target],
    ...(lev ? ([['배수', `하루 수익률의 ${e.lev}배`]] as [string, string][]) : []),
    [q.listed ? '순자산' : '시작 순자산', `${big(q.aum)} NUD`],
    ['총보수', `연 ${(e.fee * 100).toFixed(2)}%`],
    ['분배금', e.pays],
    ...(view && view.yield > 0 ? ([[isNew(e) ? '예상 분배율' : '분배율', `연 ${(view.yield * 100).toFixed(1)}%`]] as [string, string][]) : []),
    ...(isNew(e) ? ([['출시 기준가', `${price(e.price)} NUD`]] as [string, string][]) : []),
    [isNew(e) ? '출시일' : '상장일', e.since.replaceAll('-', '.')],
  ];
  return (
    <>
      <section className="ts-card">
        <h3 className="ts-h3">어떤 ETF인가요?</h3>
        {e.about.map((t) => (
          <p key={t} className="ei-about">
            {t}
          </p>
        ))}
        {lev && !y && (
          <div className="ei-warn">
            <b>배수는 하루 등락에만 맞춰요</b>
            <p>지수가 100에서 90으로 내렸다가 100으로 돌아와도, 3배 상품은 100에서 70을 거쳐 93.3까지만 돌아와요. 오르내림이 반복되면 손실이 쌓여요.</p>
          </div>
        )}
        {lev && y && (
          <div className="ei-warn">
            <b>길게 보면 배수대로 나오지 않아요</b>
            <p>
              {y.key === '1y' ? '지난 1년 동안' : '출시한 뒤로'} 기초자산은 {pct(y.base, 1)} 움직였어요. {Math.abs(e.lev)}배라면 {pct(y.base * e.lev, 1)}여야 하지만 실제로는 {pct(y.etf, 1)}예요. 배수를 매일 다시 맞추기 때문이에요.
            </p>
          </div>
        )}
      </section>
      <section className="ts-card">
        <h3 className="ts-h3">상품 정보</h3>
        <dl className="ts-kv ei-kv">
          {kv.map(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={`${k}v`}>{v}</dd>])}
        </dl>
      </section>
      {view && view.returns.length > 0 && (
        <section className="ts-card">
          <h3 className="ts-h3">수익률</h3>
          <table className="ts-table">
            <thead>
              <tr>
                <th>기간</th>
                <th>{e.ticker}</th>
                {!same && <th>기초자산</th>}
              </tr>
            </thead>
            <tbody>
              {view.returns.map((r) => (
                <tr key={r.key}>
                  <td className="ts-sub">{SPAN[r.key]}</td>
                  <td className={`ts-num ${tone(r.etf)}`}>{pct(r.etf, 1)}</td>
                  {!same && <td className={`ts-num ${tone(r.base)}`}>{pct(r.base, 1)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="ei-note">지금 가격 기준이고 분배금은 넣지 않았어요.</p>
        </section>
      )}
    </>
  );
}

/** 지수·선물 화면 아래: 이 지수를 따라가는 ETF */
export function EtfLinks({ eng, id }: { eng: EngineView; id: string }) {
  const list = ETFS.filter(({ track: t, ticker }) => (id === 'INDEX' || id === 'NQ' ? t.t === 'index' || ticker === 'NACY' : id === 'NVX' ? t.t === 'nvx' : (t.t === 'fut' || t.t === 'bond') && t.key === id));
  if (!list.length) return null;
  return (
    <div className="ixe">
      <h2>이 지표를 따라가는 ETF</h2>
      <ul>
        {list.map((e) => {
          const q = quoteOf(eng.snap!, e.ticker)!;
          return (
            <li key={e.ticker}>
              <a href={`#/s/${e.ticker}`}>
                <CompanyLogo ticker={e.ticker} size={36} />
                <b>{e.name}</b>
                <span className="tnum">
                  {isSoon(e.ticker, eng.snap!.now) ? <em className="soon">{SOON}</em> : <>{price(q.price)} <em className={tone(q.chgPct)}>{pp(q.chgPct)}</em></>}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 출시 전 차트 자리: 언제 어떤 값으로 시작하는지 */
export function EtfSoon({ e }: { e: EtfDef }) {
  return (
    <section className="ts-card ei-soon">
      <span className="ei-when">{SOON}</span>
      <h3>기준가 {price(e.price)} NUD에서 시작해요</h3>
      <p>1월 4일 월요일 밤 11시 30분, 정규장이 열리면 첫 거래를 시작해요. 차트도 그때부터 그려져요.</p>
    </section>
  );
}
