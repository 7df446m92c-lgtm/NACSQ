// 마켓 리포트 탭 (#/brief): 매 거래일 정규장 마감 30분 뒤(한국 06:30 무렵) 발행되는 장 마감 리포트. 지난 리포트는 모두 남는다.
// 순서: 지난 리포트 목록 → 표지 → 오늘 장 요약(지수·업종·종목·원자재·금리) → 공포·탐욕/NVX → 대통령 피드 → 장중 타임라인 → 주요 소식 → 개별 기업 → 다음 거래일 일정
import { useEffect, useMemo, useState } from 'react';
import type { Brief as BriefData } from '../../engine/brief';
import type { BriefEntry } from '../../engine/engine';
import { PRESIDENT } from '../../engine/data/president';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import type { NewsItem } from '../../engine/types';
import type { CalEvent } from '../../engine/events';
import type { EngineView } from '../useEngine';
import { hm, pct, pp, price, tone } from '../format';
import { PageTop } from '../hud/Nav';
import { useOpenNews } from '../hud/NewsDetail';
import { KIND_LABEL } from '../hud/NuxCalendar';
import './brief.css';

const WD = ['일', '월', '화', '수', '목', '금', '토'];

function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${y}년 ${m}월 ${d}일 (${WD[w]})`;
}
const shortDay = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${m}/${d}`;
};

function Spark({ data, w = 260, h = 64 }: { data: number[]; w?: number; h?: number }) {
  if (data.length < 2) return <svg className="bf-spark" width={w} height={h} />;
  const lo = Math.min(...data);
  const hi = Math.max(...data);
  const y = (v: number) => h - 4 - ((v - lo) / Math.max(1e-9, hi - lo)) * (h - 8);
  const x = (k: number) => (k / (data.length - 1)) * w;
  const d = data.map((v, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const up = data[data.length - 1] >= data[0];
  return (
    <svg className={`bf-spark ${up ? 'up' : 'down'}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" width="100%" height={h}>
      <path d={`${d} L${w} ${h} L0 ${h} Z`} className="area" />
      <path d={d} className="line" />
    </svg>
  );
}

/** 공포·탐욕 반원 게이지 */
function Gauge({ score }: { score: number }) {
  const a = Math.PI * (1 - score / 100);
  const r = 70;
  const cx = 90;
  const cy = 86;
  const nx = cx + Math.cos(a) * (r - 8);
  const ny = cy - Math.sin(a) * (r - 8);
  const seg = (from: number, to: number, cls: string) => {
    const a0 = Math.PI * (1 - from / 100);
    const a1 = Math.PI * (1 - to / 100);
    return <path key={cls} className={`seg ${cls}`} d={`M${cx + Math.cos(a0) * r} ${cy - Math.sin(a0) * r} A${r} ${r} 0 0 1 ${cx + Math.cos(a1) * r} ${cy - Math.sin(a1) * r}`} />;
  };
  return (
    <svg className="bf-gauge" viewBox="0 0 180 100" width="180" height="100">
      {seg(0, 25, 'xf')}
      {seg(25, 45, 'f')}
      {seg(45, 55, 'n')}
      {seg(55, 75, 'g')}
      {seg(75, 100, 'xg')}
      <line x1={cx} y1={cy} x2={nx} y2={ny} className="needle" />
      <circle cx={cx} cy={cy} r="4" className="hub" />
      <text x={cx} y={cy - 22} className="score">
        {score}
      </text>
    </svg>
  );
}

function Sec({ icon, title, children, sub }: { icon: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="bf-sec">
      <h2>
        <span className="ic">{icon}</span> {title}
        {sub && <small>{sub}</small>}
      </h2>
      {children}
    </section>
  );
}

function Impacts({ n, open }: { n: NewsItem; open: (t: string) => void }) {
  const imp = Object.entries(n.impact)
    .filter(([t]) => t in TICKER_INDEX)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const wide = imp.length > 6;
  const idx = wide ? imp.reduce((s, [t, v]) => s + v * COMPANIES[TICKER_INDEX[t]].weight, 0) / 100 : null;
  return (
    <div className="bf-imp">
      {idx !== null && <span className={`chip ${tone(idx)}`}>지수 영향 {pct(idx / 100, 2)}</span>}
      {imp.slice(0, wide ? 3 : 4).map(([t, v]) => (
        <button key={t} className={`chip ${tone(v)}`} onClick={() => open(t)}>
          {t} {pct(v / 100, 1)}
        </button>
      ))}
      {n.impact.CL !== undefined && <span className={`chip ${tone(n.impact.CL)}`}>원유 {pct(n.impact.CL / 100, 1)}</span>}
      {n.impact.VIB !== undefined && <span className={`chip ${tone(n.impact.VIB)}`}>VIB {pct(n.impact.VIB / 100, 1)}</span>}
      {n.impact.UNO !== undefined && <span className={`chip ${tone(n.impact.UNO)}`}>UNO {pct(n.impact.UNO / 100, 1)}</span>}
    </div>
  );
}

const WD_SHORT = ['일', '월', '화', '수', '목', '금', '토'];
function evTime(e: CalEvent): string {
  const d = new Date(e.time + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD_SHORT[d.getUTCDay()]}) ${hm(e.time)}`;
}

export function Brief({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const openNews = useOpenNews();
  const [day, setDay] = useState<string | null>(null);
  const [data, setData] = useState<{ days: string[]; brief: BriefData | null; list: BriefEntry[] } | null>(null);
  const [allPast, setAllPast] = useState(false);
  const [who, setWho] = useState(false);
  // 새 리포트가 발행되면 목록이 바뀐다 (한 시간마다 확인)
  const hourKey = Math.floor(snap.now / 3600_000);

  useEffect(() => {
    let alive = true;
    eng.request({ kind: 'brief', day }).then((r) => {
      if (alive && r.kind === 'brief') setData({ days: r.days, brief: r.brief, list: r.list });
    });
    return () => {
      alive = false;
    };
  }, [day, hourKey, eng.request]);

  const b = data?.brief ?? null;
  const days = data?.days ?? [];
  const at = b ? days.indexOf(b.day) : -1;
  const newer = at > 0 ? days[at - 1] : null;
  const older = at >= 0 && at < days.length - 1 ? days[at + 1] : null;

  const maxSec = useMemo(() => (b ? Math.max(1, ...b.sectors.map((s) => Math.abs(s.chg))) : 1), [b]);

  return (
    <div className="hud page brief">
      <div className="hud-bg" aria-hidden />
      <PageTop page="brief" title="시장 리포트" sub={b ? `${shortDay(b.session)} 장 마감 리포트 · ${hm(b.publishedAt)} 발행` : '매 거래일 장 마감 30분 뒤 발행'} />

      <div className="bf-bar">
        <button disabled={!older} onClick={() => older && setDay(older)}>
          ← 이전
        </button>
        <select value={b?.day ?? ''} onChange={(e) => setDay(e.target.value)} aria-label="리포트 날짜">
          {days.map((d) => (
            <option key={d} value={d}>
              {dayLabel(d)}
            </option>
          ))}
        </select>
        <button disabled={!newer} onClick={() => newer && setDay(newer)}>
          다음 →
        </button>
      </div>

      {data && data.list.length > 0 && (
        <section className={`bf-archive ${allPast ? 'all' : ''}`}>
          <h2>
            지난 리포트 <small>{data.list.length}개 · 누르면 그날 리포트로</small>
          </h2>
          <ol>
            {(allPast ? data.list : data.list.slice(0, 8)).map((e) => (
              <li key={e.day}>
                <button className={e.day === b?.day ? 'on' : ''} onClick={() => (setDay(e.day), window.scrollTo(0, 0))}>
                  <span className="d">{dayLabel(e.day)}</span>
                  <span className="mono">
                    {price(e.close)} <em className={tone(e.chg)}>{pp(e.chg)}</em>
                  </span>
                  <span className="l">{e.line}</span>
                </button>
              </li>
            ))}
          </ol>
          {data.list.length > 8 && (
            <button className="bf-more" onClick={() => setAllPast(!allPast)}>
              {allPast ? '접기' : `전체 ${data.list.length}개 보기`}
            </button>
          )}
        </section>
      )}

      {!data && <div className="bf-empty">리포트를 불러오는 중…</div>}
      {data && !b && <div className="bf-empty">아직 발행된 리포트가 없습니다. 정규장이 끝나고 30분 뒤(한국 06:30 무렵, 서머타임엔 05:30)에 발행됩니다.</div>}
      {b && (
        <article className="bf-doc">
          <header className="bf-cover">
            <div>
              <div className="bf-kicker mono">NACSQ MARKET REPORT</div>
              <h1>장 마감 리포트</h1>
              <div className="bf-date">{dayLabel(b.day)}</div>
            </div>
            <div className="bf-cover-idx">
              <span className="dim small">{b.index.name}</span>
              <b className="mono">{price(b.index.close)}</b>
              <em className={`mono ${tone(b.index.chg)}`}>
                {pp(b.index.chg)} ({b.index.close - b.index.prev >= 0 ? '+' : ''}
                {price(b.index.close - b.index.prev)})
              </em>
            </div>
          </header>

          <div className="bf-summary">
            {b.summary.map((s, k) => (
              <p key={k}>{s}</p>
            ))}
          </div>

          <Sec icon="📊" title="오늘 장 요약" sub={`${shortDay(b.session)} 정규장`}>
            <div className="bf-grid3">
              <div className="bf-card">
                <h3>{b.index.name}</h3>
                <div className="bf-big mono">
                  {price(b.index.close)} <em className={tone(b.index.chg)}>{pp(b.index.chg)}</em>
                </div>
                <Spark data={b.index.spark} />
                <dl className="bf-kv mono">
                  <dt>시가</dt>
                  <dd>{price(b.index.open)}</dd>
                  <dt>고가</dt>
                  <dd>{price(b.index.high)}</dd>
                  <dt>저가</dt>
                  <dd>{price(b.index.low)}</dd>
                  <dt>52주 범위</dt>
                  <dd>
                    {price(b.index.lo52)} ~ {price(b.index.hi52)}
                  </dd>
                </dl>
              </div>
              <div className="bf-card">
                <h3>[원자재 · 금리]</h3>
                <ul className="bf-lines mono">
                  {b.oil && (
                    <li>
                      <span>원유 CL</span>
                      <b>{price(b.oil.close)}</b>
                      <em className={tone(b.oil.chg)}>{pp(b.oil.chg)}</em>
                    </li>
                  )}
                  <li>
                    <span>비브라늄 VIB</span>
                    <b>{price(b.vib.close)}</b>
                    <em className={tone(b.vib.chg)}>{pp(b.vib.chg)}</em>
                  </li>
                  <li>
                    <span>언옵테늄 UNO</span>
                    <b>{price(b.uno.close)}</b>
                    <em className={tone(b.uno.chg)}>{pp(b.uno.chg)}</em>
                  </li>
                  <li>
                    <span>연합준비은행 기준금리</span>
                    <b>{b.rate !== null ? `${b.rate.toFixed(2)}%` : '—'}</b>
                    <em />
                  </li>
                  <li>
                    <span>시장 폭 (상승/하락/보합)</span>
                    <b>
                      {b.breadth.up}/{b.breadth.down}/{b.breadth.flat}
                    </b>
                    <em />
                  </li>
                </ul>
                <h3 className="mt">[다음 경제 일정]</h3>
                <ul className="bf-sched mono">
                  {b.today.filter((e) => e.kind !== 'earnings').slice(0, 6).map((e) => (
                    <li key={e.id}>
                      <span>{evTime(e)}</span> - <span className={`ev-kind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span> {e.title}
                    </li>
                  ))}
                  {!b.today.some((e) => e.kind !== 'earnings') && <li className="dim">큰 일정 없음</li>}
                </ul>
              </div>
              <div className="bf-card">
                <h3>업종별 등락</h3>
                <ul className="bf-secbars">
                  {b.sectors.map((s) => (
                    <li key={s.code}>
                      <span className="nm">{s.name}</span>
                      <span className="bf-track">
                        <i className={tone(s.chg)} style={{ width: `${(Math.abs(s.chg) / maxSec) * 50}%`, [s.chg >= 0 ? 'left' : 'right']: '50%' }} />
                      </span>
                      <em className={`mono ${tone(s.chg)}`}>{pp(s.chg)}</em>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="bf-grid3">
              {(
                [
                  ['상승 상위', b.gainers],
                  ['하락 상위', b.losers],
                  ['거래대금 상위', b.active],
                ] as const
              ).map(([label, list]) => (
                <div className="bf-card" key={label}>
                  <h3>{label}</h3>
                  <ol className="bf-movers">
                    {list.map((m) => (
                      <li key={m.ticker}>
                        <button onClick={() => open(m.ticker)}>
                          <span>
                            {m.name} <i className="mono dim">{m.ticker}</i>
                          </span>
                          <b className="mono">{price(m.close)}</b>
                          <em className={`mono ${tone(m.chg)}`}>{pp(m.chg)}</em>
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </Sec>

          <Sec icon="🧭" title="공포·탐욕 · 변동성">
            <div className="bf-grid2">
              <div className="bf-card bf-fg">
                <h3>NUCA 공포·탐욕 지수</h3>
                <div className="bf-fg-row">
                  <Gauge score={b.fearGreed.score} />
                  <div>
                    <div className={`bf-fg-label s${Math.min(4, Math.floor(b.fearGreed.score / 20.01))}`}>{b.fearGreed.label}</div>
                    <div className="dim small">전일 {b.fearGreed.prev}</div>
                  </div>
                </div>
                <ul className="bf-parts small">
                  {b.fearGreed.parts.map((p) => (
                    <li key={p.k}>
                      <span>{p.k}</span>
                      <span className="bf-track">
                        <i style={{ width: `${p.v}%` }} />
                      </span>
                      <b className="mono">{p.v}</b>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="bf-card">
                <h3>NVX 변동성 지수</h3>
                <div className="bf-big mono">
                  {b.nvx.value.toFixed(2)} <em className={tone(b.nvx.value - b.nvx.prev)}>{pp((b.nvx.value / b.nvx.prev - 1) * 100)}</em>
                </div>
                <Spark data={b.nvx.series} h={90} />
                <p className="dim small">지수 20일 실현 변동성으로 계산한 NUCA판 공포 지수. 20을 넘으면 불안, 30을 넘으면 공포 구간으로 봅니다.</p>
              </div>
            </div>
          </Sec>

          <Sec icon="🏛️" title={`대통령·정상회의 · ${PRESIDENT.call}`} sub={PRESIDENT.office}>
            <div className="bf-pres-head">
              <div className="bf-pres-av">BS</div>
              <div>
                <b>{PRESIDENT.title} {PRESIDENT.name}</b>
                <div className="dim small">
                  직전 리포트 뒤 소식 {b.president.posts.length}건 · 지지율 {b.president.approval?.toFixed(0) ?? '-'}% · 진행 중인 일 {b.president.pending?.length ?? 0}건
                </div>
              </div>
              <button className="bf-who" onClick={() => setWho(!who)}>
                {who ? '접기' : '어떤 사람?'}
              </button>
            </div>
            {who && (
              <div className="bf-card bf-who-card small">
                <p>
                  <b>경력</b> {PRESIDENT.career}. {PRESIDENT.terms}. {PRESIDENT.party}.
                </p>
                <p>
                  <b>말투</b> {PRESIDENT.style}. 구호는 "{PRESIDENT.slogan}".
                </p>
                <p>
                  <b>시장에 끼치는 영향</b> SNS 없이 성명·연설로만 말하고, 발표한 정책은 대부분 실행합니다. 그래서 발표 날 업종이 크게 움직이고, 몇 주 뒤 연합의회 표결은 반응이 작습니다(부결되면 되돌림). 카이랄망 확장 발표는 브리지스·인프라주를, 특허장청 감사 지시는 해당 기업을 움직입니다. 호모 데멘스 테러와 건강 이상설이 드물게 시장 전체를 흔듭니다. 금리는 연합준비은행({PRESIDENT.chair} 의장)에 맡기고 말하지 않습니다.</p>
                <p>
                  <b>건강</b> {PRESIDENT.health}.
                </p>
                <ul>
                  {PRESIDENT.slang.map((s) => (
                    <li key={s.k}>
                      <b>{s.k}</b> {s.v}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {b.president.posts.length === 0 && <div className="bf-empty small">이번 리포트 기간에 대통령 발표가 없습니다.</div>}
            <div className="bf-posts">
              {b.president.posts.map((n) => (
                <div key={n.id} className={`bf-post imp-${n.importance}`}>
                  <div className="bf-post-top small">
                    <b>{n.source.split(' · ')[0]}</b> <span className="dim">{shortDayOf(n.time)} {hm(n.time)}</span>
                  </div>
                  <button className="bf-post-text" onClick={() => openNews(n)}>
                    {n.post ?? n.body}
                  </button>
                  <Impacts n={n} open={open} />
                </div>
              ))}
            </div>
          </Sec>

          <Sec icon="🕘" title="타임라인" sub="지난 리포트 이후 · 한국 시각">
            <ul className="bf-tl">
              {b.timeline.map((n) => (
                <li key={n.id} className={`c-${n.category} imp-${n.importance}`}>
                  <span className="t mono">{hm(n.time)}</span>
                  <button onClick={() => openNews(n)}>
                    {n.certainty === '루머' && <i className="tag">카더라</i>}
                    {n.importance >= 3 && n.certainty !== '루머' && <i className="tag hot">속보</i>}
                    {n.category === 'politics' && <i className="tag pres">대통령</i>}
                    {n.headline.replace('[루머] ', '')}
                  </button>
                </li>
              ))}
              {!b.timeline.length && <li className="dim">조용한 밤이었습니다.</li>}
            </ul>
          </Sec>

          <Sec icon="📣" title="주요 소식">
            <div className="bf-news">
              {b.top.map((n) => (
                <article key={n.id} className="bf-card bf-story">
                  <div className="dim small">
                    {n.source} · {shortDayOf(n.time)} {hm(n.time)}
                  </div>
                  <h3>
                    <button onClick={() => openNews(n)}>
                      {n.certainty === '루머' && <i className="tag">카더라</i>}
                      {n.headline.replace('[루머] ', '')}
                    </button>
                  </h3>
                  <ul>
                    {(n.post ? [n.post] : n.body.split(/(?<=[.다])\s+/))
                      .filter(Boolean)
                      .slice(0, 4)
                      .map((s, k) => (
                        <li key={k}>{s}</li>
                      ))}
                  </ul>
                  <Impacts n={n} open={open} />
                </article>
              ))}
              {!b.top.length && <div className="bf-empty small">큰 소식이 없었습니다.</div>}
            </div>
          </Sec>

          <div className="bf-grid2">
            <Sec icon="🏢" title="개별 기업">
              <ul className="bf-co">
                {b.companies.map((c) => (
                  <li key={c.ticker}>
                    <button className="tk" onClick={() => open(c.ticker)}>
                      {c.name}({c.ticker})
                    </button>
                    {c.items.map((x, k) => (
                      <span key={k}>
                        {k > 0 && ' / '}
                        {x.headline}
                        {x.rumor && <i className="dim"> (카더라)</i>}
                      </span>
                    ))}
                  </li>
                ))}
                {!b.companies.length && <li className="dim">눈에 띄는 기업 소식이 없었습니다.</li>}
              </ul>
            </Sec>
            <Sec icon="⛏️" title="원자재 소식">
              <ul className="bf-co">
                {b.commodity.map((n) => (
                  <li key={n.id}>
                    <button className="plain" onClick={() => openNews(n)}>
                      ▪ {n.headline.replace('[루머] ', '')}
                    </button>
                  </li>
                ))}
                {!b.commodity.length && <li className="dim">원자재 쪽은 조용했습니다.</li>}
              </ul>
            </Sec>
          </div>

          <Sec icon="📅" title="다가오는 일정" sub={`다음 거래일 ${dayLabel(b.next)}까지 · 한국 시각`}>
            <div className="bf-grid2">
              <div className="bf-card">
                <h3>다음 거래일 마감까지</h3>
                <ul className="bf-today">
                  {b.today.map((e) => (
                    <li key={e.id} className={`imp-${e.importance}`}>
                      <span className="t mono">{evTime(e)}</span>
                      <span className={`ev-kind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
                      <span className="nm">
                        {e.kind === 'earnings' ? `${COMPANIES[TICKER_INDEX[e.tickers[0]]]?.name ?? e.tickers[0]} (${e.tickers[0]}) ${e.timing === 'BMO' ? '장 시작 전' : '장 마감 뒤'}` : e.title}
                      </span>
                      <span className="stars">{'★'.repeat(e.importance)}</span>
                    </li>
                  ))}
                  {!b.today.length && <li className="dim">일정 없음</li>}
                </ul>
              </div>
              <div className="bf-card">
                <h3>이번 주 핵심 일정</h3>
                <dl className="bf-week">
                  {b.week.map((g) => (
                    <div key={g.label}>
                      <dt>{g.label}</dt>
                      <dd>{g.items.slice(0, 10).join(', ')}{g.items.length > 10 ? ` 외 ${g.items.length - 10}` : ''}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </Sec>
          <footer className="bf-foot dim small">by NACSQ · 이 리포트는 NUCA 가상 시장 엔진이 만든 자료이며 실제 투자 정보가 아닙니다.</footer>
        </article>
      )}
    </div>
  );
}

function shortDayOf(t: number): string {
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}
