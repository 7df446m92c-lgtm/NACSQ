// 종목 정보 (토스증권 종목 상세 구성 참고): 투자 지표 · 실적 · 애널리스트 의견 · 기업 개요 · 일정 · 관련 종목
import { listingOf, upcomingListings } from '../../engine/listings';
import { useRegularRange } from '../toss/regularRange';
import { ipoTimes } from '../../engine/listings/schedule';
import { VENUES } from '../../engine/listings/venues';
import { PROFILES } from '../../engine/data/profiles';
import { useMemo, useState } from 'react';
import { ALL_COMPANIES, ALL_INDEX, COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { EARN_STYLE } from '../../engine/data/earningsStyle';
import { RELATIONS, type RelType } from '../../engine/data/world';
import { eventsBetween, upcomingFor } from '../../engine/events';
import type { Quote } from '../../engine/engine';
import type { EarnFig, NewsItem } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { big, hm, pp, price, tone } from '../format';
import { fundamentals } from './fundamentals';
import { EarnLatest } from './EarnLatest';
import { KIND_LABEL } from './NuxCalendar';
import { Holders } from '../inst/Holders';
import { useOpenNews } from './NewsDetail';

const REL: Record<RelType, string> = {
  competition: '경쟁사',
  supplier: '공급사',
  logistics: '물류',
  credit: '금융',
  substitution: '대체재',
  customer: '고객사',
  risk_demand: '위기 수요',
};

type Tab = 'metric' | 'earn' | 'holders' | 'analyst' | 'about';
const TABS: { k: Tab; label: string }[] = [
  { k: 'metric', label: '투자 지표' },
  { k: 'earn', label: '실적' },
  { k: 'holders', label: '기관' },
  { k: 'analyst', label: '애널리스트 의견' },
  { k: 'about', label: '기업 개요' },
];

const untilText = (ms: number) => (ms > 86400_000 ? `${Math.floor(ms / 86400_000)}일 뒤` : ms > 3600_000 ? `${Math.floor(ms / 3600_000)}시간 뒤` : `${Math.max(1, Math.ceil(ms / 60_000))}분 뒤`);
const PROGRAM = { new: '첫 프로그램 승인', stop: '중단', off: '중단', resume: '재개', on: '' } as const;
/** 2027-01-28 → RE27.1.28 */
const reDay = (key: string) => `RE${key.split('-').map((x, i) => Number(x) - (i ? 0 : 2000)).join('.')}`;
/** 앞 분기와 견준 증감. 적자가 끼면 비율이 뜻을 잃으므로 말로 쓴다 */
const growth = (cur: number, prev?: number) =>
  !prev
    ? undefined
    : prev > 0 && cur >= 0
      ? { dir: cur - prev, text: pp((cur / prev - 1) * 100, 1) }
      : { dir: cur - prev, text: cur >= 0 ? '흑자 전환' : prev > 0 ? '적자 전환' : cur > prev ? '적자 축소' : '적자 확대' };
const pct = (v: number, d = 1) => (Number.isFinite(v) ? `${(v * 100).toFixed(d)}%` : '—');
const x = (v: number) => (Number.isFinite(v) && v > 0 ? `${v.toFixed(1)}배` : '—');

export function StockInfo({ eng, q, news, open }: { eng: EngineView; q: Quote; news: NewsItem[]; open: (t: string) => void }) {
  const snap = eng.snap!;
  const openNews = useOpenNews();
  const c = COMPANIES[TICKER_INDEX[q.ticker]];
  const shares = q.cap / q.price;
  const [tab, setTab] = useState<Tab>('metric');
  const [earnKey, setEarnKey] = useState<'revenue' | 'op' | 'net'>('revenue');
  const f = useMemo(() => fundamentals(q.ticker, q.price, q.fair, shares, snap.now), [q.ticker, Math.round(q.price * 10), Math.round(q.fair * 10), Math.floor(snap.now / 86400_000)]);

  // 1일·52주 범위와 시가 (차트와 같은 정규장 기준)
  const reg = useRegularRange(eng.request, q, snap.session);

  const listing = listingOf(q.ticker);
  // 주관사 보고서 금지 기간에는 아직 애널리스트 의견이 없다
  const quiet = listing && ipoTimes(listing).quiet > snap.now;

  const capRank = [...snap.quotes].sort((a, b) => b.cap - a.cap).findIndex((o) => o.ticker === q.ticker) + 1;
  const upcoming = useMemo(() => [...upcomingFor(q.ticker, snap.now), ...snap.egms.filter((e) => e.tickers[0] === q.ticker)].sort((x, y) => x.time - y.time).slice(0, 4), [q.ticker, Math.floor(snap.now / 60_000)]);
  const pastEarn = news.filter((n) => n.eventPhase === 'result' && n.eventId?.startsWith(`earn-${q.ticker}-`)).slice(0, 4);
  // 발표한 바로 그 순간부터 실적 탭이 새 분기로 바뀐다
  const lastEv = pastEarn[0] ? eventsBetween(pastEarn[0].time - 60_000, pastEarn[0].time + 60_000).find((e) => e.id === pastEarn[0].eventId) : undefined;
  const nextEarn = upcomingFor(q.ticker, snap.now).find((e) => e.kind === 'earnings');
  const soon = new Set(upcomingListings(snap.now).map((l) => l.company.ticker));
  const rels = RELATIONS.filter((r) => r.from === q.ticker || r.to === q.ticker).map((r) => ({ other: r.from === q.ticker ? r.to : r.from, type: r.type }));
  const peers = snap.quotes.filter((o) => o.ticker !== q.ticker && COMPANIES[TICKER_INDEX[o.ticker]].sector === c.sector).sort((a, b) => b.cap - a.cap);

  const at = (r: { hi: number; lo: number }) => (r.hi > r.lo ? Math.min(1, Math.max(0, (reg.price - r.lo) / (r.hi - r.lo))) : 0.5);
  // 발표한 분기는 기사와 같은 숫자로, 아직 발표하지 않은 분기는 뺀다
  const qs = useMemo(() => {
    const known = new Map<string, EarnFig>();
    for (const n of pastEarn) for (const g of n.report ? [n.report.cur, n.report.prev, n.report.yoy] : []) if (!known.has(g.q)) known.set(g.q, g);
    const waiting = new Set(upcomingFor(q.ticker, snap.now).filter((e) => e.kind === 'earnings').map((e) => e.quarter));
    // 기사에 없는 옛 분기는 발표한 숫자와 규모를 맞춘다 (안 맞추면 분기 사이가 크게 튄다)
    const both = f.quarters.filter((v) => known.has(v.label));
    const fit = (own: (v: (typeof both)[number]) => number, told: (g: EarnFig) => number) => {
      const k = both.reduce((a, v) => a + told(known.get(v.label)!), 0) / both.reduce((a, v) => a + own(v), 0);
      return Number.isFinite(k) && k > 0 ? k : 1;
    };
    const kr = fit((v) => v.revenue, (g) => g.rev * 1e8);
    const ko = fit((v) => v.op, (g) => g.op * 1e8);
    const kn = fit((v) => v.net, (g) => g.eps * shares);
    return f.quarters
      .filter((v) => !waiting.has(v.label))
      .map((v) => {
        const g = known.get(v.label);
        return g ? { label: v.label, revenue: g.rev * 1e8, op: g.op * 1e8, net: g.eps * shares } : { label: v.label, revenue: v.revenue * kr, op: v.op * ko, net: v.net * kn };
      });
  }, [f, pastEarn, upcoming, shares]);
  // 발표한 분기 배당이 있으면 그 금액으로
  const paid = pastEarn[0]?.report?.dps;
  const dps = paid ? paid[0] * (pastEarn[0].report!.half ? 2 : 4) : f.dps;
  const special = pastEarn[0]?.report?.special;
  const style = EARN_STYLE[q.ticker];
  const program = pastEarn[0]?.report?.program;
  const bought = pastEarn[0]?.report?.bought;
  const ttm = (k: 'revenue' | 'op' | 'net') => qs.slice(-4).reduce((s, v) => s + v[k], 0);
  // 실적을 한 번이라도 발표했으면 투자 지표도 그 숫자로
  const told = pastEarn.some((n) => n.report);
  const eps = told ? ttm('net') / shares : f.eps;
  const roe = told ? eps / f.bps : f.roe;
  const psr = told ? q.cap / ttm('revenue') : f.psr;
  const opMargin = told ? ttm('op') / ttm('revenue') : f.opMargin;
  const netMargin = told ? ttm('net') / ttm('revenue') : f.netMargin;
  const qmax = Math.max(...qs.map((v) => Math.abs(v[earnKey])));
  const a = f.analysts;
  const upside = a.target / q.price - 1;

  return (
    <>
      <section className="hud-panel si-price">
        <h3>
          시세
        </h3>
        <div className="si-range">
          <span className="dim small">1일</span>
          <span className="mono small down">{price(reg.day.lo)}</span>
          <div className="si-bar">
            <i style={{ left: `${at(reg.day) * 100}%` }} />
          </div>
          <span className="mono small up">{price(reg.day.hi)}</span>
        </div>
        <div className="si-range">
          <span className="dim small">52주</span>
          <span className="mono small down">{price(reg.year.lo)}</span>
          <div className="si-bar">
            <i style={{ left: `${at(reg.year) * 100}%` }} />
          </div>
          <span className="mono small up">{price(reg.year.hi)}</span>
        </div>
        <dl className="si-grid">
          <Row k="시가" v={price(reg.open)} />
          <Row k="전일 종가" v={price(q.prev)} />
          <Row k="거래량" v={`${q.volume.toLocaleString('en-US')}주`} />
          <Row k="거래대금" v={big(q.value)} />
          <Row k="시가총액" v={`${big(q.cap)} · ${capRank}위`} />
          <Row k="매수 / 매도 호가" v={`${price(q.bid)} / ${price(q.ask)}`} />
        </dl>
      </section>

      <section className="hud-panel si-main">
        <div className="si-tabs">
          {TABS.map((t) => (
            <button key={t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'metric' && (
          <div className="si-metrics">
            <Group title="가치평가">
              <Row k="PER" v={eps > 0 ? x(q.price / eps) : '적자'} hint="주가 ÷ 주당순이익" />
              <Row k="PBR" v={x(f.pbr)} hint="주가 ÷ 주당순자산" />
              <Row k="PSR" v={x(psr)} hint="시가총액 ÷ 매출" />
            </Group>
            <Group title="수익">
              <Row k="EPS" v={`${price(eps)} NUD`} />
              <Row k="BPS" v={`${price(f.bps)} NUD`} />
              <Row k="ROE" v={pct(roe, 1)} />
            </Group>
            <Group title="주주환원">
              <Row k="배당수익률" v={dps > 0 ? pct(dps / q.price, 2) : '배당 없음'} />
              <Row k="주당 배당금" v={dps > 0 ? `${price(dps)} NUD` : '—'} />
              <Row k="배당성향" v={dps > 0 ? pct(dps / eps, dps / eps < 0.1 ? 1 : 0) : '—'} />
              {dps > 0 && <Row k="배당 주기" v={style?.ret === 'semi' ? '반기' : '분기'} />}
              {special ? <Row k="특별배당" v={`${price(special)} NUD`} hint="1회성" /> : null}
              <Row k="자사주 매입" v={program && program !== 'on' ? PROGRAM[program] + (bought ? ` · ${big(bought * 1e8)}` : '') : !style?.buyback && !program ? '없음' : bought === undefined ? '실적 발표 때 공개' : bought ? big(bought * 1e8) : '최근 분기 없음'} />
            </Group>
            <Group title="재무 건전성">
              <Row k="영업이익률" v={pct(opMargin, 1)} />
              <Row k="순이익률" v={pct(netMargin, 1)} />
              <Row k="부채비율" v={pct(f.debtRatio, 0)} />
            </Group>
          </div>
        )}

        {tab === 'earn' && (
          <div className="si-earn">
            {nextEarn && (
              <p className="si-next small">
                <b>{nextEarn.quarter!.replace('Q', '분기')} 실적</b> {untilText(nextEarn.time - snap.now)} 발표 <span className="dim">예상 EPS {price(q.cons.eps)} · 매출 {big(q.cons.rev * 1e8)}</span>
              </p>
            )}
            {pastEarn[0]?.report && lastEv && <EarnLatest n={pastEarn[0]} ev={lastEv} seed={eng.seed ?? 0} now={snap.now} open={() => openNews(pastEarn[0])} />}
            <a className="ipo-link" href={`#/earn/${q.ticker}`}>
              <span>
                <b>실적과 어닝콜 자세히 보기</b>
                <i>실적 상세, 어닝콜 내용, 그동안 보도된 이슈</i>
              </span>
              ›
            </a>
            <div className="seg">
              {(['revenue', 'op', 'net'] as const).map((k) => (
                <button key={k} className={earnKey === k ? 'on' : ''} onClick={() => setEarnKey(k)}>
                  {k === 'revenue' ? '매출' : k === 'op' ? '영업이익' : '순이익'}
                </button>
              ))}
            </div>
            <div className="si-bars">
              {qs.map((v, k) => {
                const prev = qs[k - 1]?.[earnKey];
                const g = growth(v[earnKey], prev);
                return (
                  <div key={v.label} className="si-col">
                    <span className="mono small">{big(v[earnKey])}</span>
                    <div className="si-colbar">
                      <i style={{ height: `${(Math.abs(v[earnKey]) / qmax) * 100}%` }} className={k === qs.length - 1 ? 'last' : ''} />
                    </div>
                    <span className="dim small">{v.label}</span>
                    {/* 견줄 앞 분기가 없어도 줄은 남겨야 막대 바닥이 나란하다 */}
                    <em className={`mono small ${g ? tone(g.dir) : 'dim'}`}>{g ? g.text : '-'}</em>
                  </div>
                );
              })}
            </div>
            <dl className="si-grid one">
              <Row k="최근 4분기 매출" v={big(ttm('revenue'))} />
              <Row k="최근 4분기 영업이익" v={big(ttm('op'))} />
              <Row k="최근 4분기 순이익" v={big(ttm('net'))} />
            </dl>
            {pastEarn.length > 0 && (
              <>
                <h4 className="si-sub">지난 실적 발표 뒤 주가</h4>
                <ul className="upcoming">
                  {pastEarn.map((n) => (
                    <li key={n.id} className="link" onClick={() => openNews(n)}>
                      <span className={`mono ${tone(n.impact[q.ticker] ?? 0)}`}>{pp(n.impact[q.ticker] ?? 0, 1)}</span>
                      <span className="hl">{n.headline}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {tab === 'holders' && <Holders eng={eng} ticker={q.ticker} name={c.name} />}

        {tab === 'analyst' && quiet && <p className="dim">상장한 지 25일이 지나야 증권사 분석이 나와요.</p>}
        {tab === 'analyst' && !quiet && (
          <div className="si-analyst">
            <div className="si-target">
              <div>
                <span className="dim small">목표 주가 (평균)</span>
                <b className="mono">{price(a.target)}</b>
                <em className={`mono ${tone(upside)}`}>현재가 대비 {pp(upside * 100, 1)}</em>
              </div>
              <div className="dim small">
                최고 {price(a.high)} · 최저 {price(a.low)} · 애널리스트 {a.n}명
              </div>
            </div>
            <div className="si-opinion">
              <div className="si-stack">
                <i className="buy" style={{ flex: a.buy }} />
                <i className="hold" style={{ flex: a.hold }} />
                <i className="sell" style={{ flex: a.sell }} />
              </div>
              <div className="small si-legend">
                <span>
                  <i className="buy" /> 매수 {a.buy}
                </span>
                <span>
                  <i className="hold" /> 보유 {a.hold}
                </span>
                <span>
                  <i className="sell" /> 매도 {a.sell}
                </span>
              </div>
            </div>
            <p className="dim small">애널리스트 목표가는 실적이 나올 때마다 바뀌어요. 투자 판단은 직접 해 주세요.</p>
          </div>
        )}

        {tab === 'about' && (
          <div className="si-about">
            <div className="si-name">
              <b>{c.name}</b>
              <span>{PROFILES[c.ticker]?.en ?? c.ticker}</span>
            </div>
            <p className="si-desc">{PROFILES[c.ticker]?.about ?? c.role}</p>
            <dl className="si-grid">
              <Row k="영문명" v={PROFILES[c.ticker]?.en ?? '—'} />
              <Row k="티커" v={`${c.ticker} · NACSQ`} />
              <Row k="주요 사업" v={c.role.split('. ')[0]} />
              {PROFILES[c.ticker]?.leader && <Row k="대표 인물" v={PROFILES[c.ticker]!.leader!} />}
              <Row k="산업" v={[SECTORS[c.sector], c.sector2 ? SECTORS[c.sector2] : ''].filter(Boolean).join(' · ')} />
              <Row k="본사" v={c.home} />
              <Row k="상장일" v={reDay(c.listed)} />
              {listing?.transfer && <Row k="이전 거래소" v={`${VENUES[listing.transfer.venue].name} (${reDay(listing.transfer.since)}부터)`} />}
              <Row k="발행주식 수" v={`${big(shares)}주`} />
              <Row k="임직원" v={listing?.s1.facts.find(([k]) => k === '임직원')?.[1] ?? `${f.employees.toLocaleString('en-US')}명`} />
              <Row k="시가총액 순위" v={`NACSQ ${capRank}위`} />
            </dl>
            {listing && (
              <a className="ipo-link" href={`#/ipo/${c.ticker}`}>
                <span>
                  <b>기업 상세정보</b>
                  <i>사업, 재무, 주주, 위험 요인과 상장 기록</i>
                </span>
                ›
              </a>
            )}
          </div>
        )}
      </section>

      <section className="hud-panel si-sched">
        <h3>
          다가오는 일정
        </h3>
        <ul className="upcoming">
          {upcoming.map((e) => (
            <li key={e.id}>
              <span className="mono dim">
                {new Date(e.time + 9 * 3600_000).getUTCMonth() + 1}/{new Date(e.time + 9 * 3600_000).getUTCDate()} {hm(e.time)}
              </span>
              <span className={`ev-kind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
              <span className="hl">
                {e.title}
                {e.timing && <em className="dim"> · {e.timing === 'BMO' ? '장 전' : '장 후'}</em>}
              </span>
            </li>
          ))}
          {!upcoming.length && <li className="dim">4개월 안에 잡힌 일정이 없어요</li>}
        </ul>
      </section>

      {(rels.length > 0 || peers.length > 0) && (
        <section className="hud-panel si-peers">
          <h3>
            함께 보면 좋은 종목
          </h3>
          <div className="si-peer-list">
            {[...rels.map((r) => ({ t: r.other, why: REL[r.type] })), ...peers.slice(0, 4).map((p) => ({ t: p.ticker, why: '같은 산업' }))]
              .filter((v, k, arr) => arr.findIndex((o) => o.t === v.t) === k && (v.t in TICKER_INDEX || soon.has(v.t)))
              .slice(0, 8)
              .map(({ t, why }) => {
                const oq = snap.quotes[TICKER_INDEX[t]];
                if (!oq)
                  return (
                    <button key={t} className="si-peer" onClick={() => open(t)}>
                      <span className="dim small">{why}</span>
                      <b>{ALL_COMPANIES[ALL_INDEX[t]].name}</b>
                      <span className="small dim">상장 예정</span>
                    </button>
                  );
                return (
                  <button key={t} className="si-peer" onClick={() => open(t)}>
                    <span className="dim small">{why}</span>
                    <b>{COMPANIES[TICKER_INDEX[t]].name}</b>
                    <span className="mono small">
                      {price(oq.price)} <em className={tone(oq.chgPct)}>{pp(oq.chgPct)}</em>
                    </span>
                  </button>
                );
              })}
          </div>
        </section>
      )}
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="si-group">
      <h4>{title}</h4>
      <dl className="si-grid one">{children}</dl>
    </div>
  );
}

function Row({ k, v, hint }: { k: string; v: string; hint?: string }) {
  return (
    <>
      <dt title={hint}>{k}</dt>
      <dd className="mono">{v}</dd>
    </>
  );
}
