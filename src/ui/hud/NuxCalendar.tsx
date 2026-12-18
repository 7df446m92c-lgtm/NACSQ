// NUX Calendar: 실적 발표·경제 지표·금리 결정·기업 행사·업종 박람회·원자재 일정 (한국 시각)
import { useMemo, useState } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { MACRO, epsConsensus, eventsBetween, macroConsensus, revenueConsensus, type CalEvent, type EventKind } from '../../engine/events';
import type { NewsItem } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { hm, int } from '../format';
import { PageTop } from './Nav';
import { useArchive } from './useArchive';
import { useOpenNews } from './NewsDetail';

const DAY = 86400_000;
const KST = 9 * 3600_000;
const WD = ['일', '월', '화', '수', '목', '금', '토'];

export const KIND_LABEL: Record<EventKind, string> = {
  earnings: '실적',
  macro: '경제지표',
  rate: '금리',
  minutes: '금리',
  company: '기업행사',
  conference: '박람회',
  commodity: '원자재',
  president: '대통령',
  summit: '정상회의',
};
const FILTERS: { k: string; label: string; kinds: EventKind[] }[] = [
  { k: 'earnings', label: '실적', kinds: ['earnings'] },
  { k: 'macro', label: '경제지표', kinds: ['macro'] },
  { k: 'rate', label: '금리', kinds: ['rate', 'minutes'] },
  { k: 'company', label: '기업행사·박람회', kinds: ['company', 'conference'] },
  { k: 'commodity', label: '원자재', kinds: ['commodity'] },
  { k: 'president', label: '대통령 일정', kinds: ['president'] },
  { k: 'summit', label: '정상회의', kinds: ['summit'] },
];

/** 한국 날짜 0시 (UTC ms) */
function kstMidnight(t: number): number {
  return Math.floor((t + KST) / DAY) * DAY - KST;
}
function kstDate(t: number): Date {
  return new Date(t + KST);
}
function monthOf(t: number): { y: number; m: number } {
  const d = kstDate(t);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
}
function mondayOf(t: number): number {
  const d = kstMidnight(t);
  const w = kstDate(d).getUTCDay();
  return d - ((w + 6) % 7) * DAY;
}

type EvNews = { preview?: NewsItem; result?: NewsItem; call?: NewsItem; calls?: NewsItem[] };
export function useEventNews(eng: EngineView): Map<string, EvNews> {
  const { news } = useArchive(eng, null, 3000);
  return useMemo(() => {
    const m = new Map<string, EvNews>();
    for (const n of news) {
      if (!n.eventId) continue;
      const e = m.get(n.eventId) ?? {};
      if (n.eventPhase === 'preview') e.preview ??= n;
      else if (n.eventPhase === 'call') {
        e.call ??= n;
        (e.calls ??= []).push(n);
      }
      else e.result ??= n;
      m.set(n.eventId, e);
    }
    return m;
  }, [news]);
}

export function NuxCalendar({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [week, setWeekRaw] = useState(() => mondayOf(snap.now));
  // 왼쪽 달력에 보이는 달은 따로 둔다. 주(週)에서 달을 거꾸로 구하면 월말·월초가 걸친 주에서 지난달·다음달 단추가 같은 달에 머문다
  const [month, setMonth] = useState(() => monthOf(mondayOf(snap.now) + 3 * DAY));
  const setWeek = (w: number) => {
    setWeekRaw(w);
    setMonth(monthOf(w + 3 * DAY));
  };
  const goMonth = (delta: number) => {
    const y = Math.floor((month.y * 12 + month.m + delta) / 12);
    const m = (((month.m + delta) % 12) + 12) % 12;
    setMonth({ y, m });
    const first = Date.UTC(y, m, 1) - KST;
    const now = kstMidnight(snap.now);
    const end = Date.UTC(y, m + 1, 1) - KST;
    // 이번 달이면 오늘이 든 주, 아니면 그 달 1일이 든 주
    setWeekRaw(mondayOf(now >= first && now < end ? now : first));
  };
  const [on, setOn] = useState<Record<string, boolean>>({ earnings: true, macro: true, rate: true, company: true, commodity: true, president: true, summit: true });
  const [ticker, setTicker] = useState('');
  const [minor, setMinor] = useState(false);
  const evNews = useEventNews(eng);

  const kinds = new Set(FILTERS.filter((f) => on[f.k]).flatMap((f) => f.kinds));
  const filt = (e: CalEvent) => kinds.has(e.kind) && (!ticker || e.tickers.includes(ticker)) && (minor || e.importance >= 2);
  const events = useMemo(() => eventsBetween(week, week + 7 * DAY), [week]).filter(filt);

  // 월 보기 (이번 주가 속한 달)
  const md = new Date(Date.UTC(month.y, month.m, 1));
  const monthStart = Date.UTC(month.y, month.m, 1) - KST;
  const monthEnd = Date.UTC(month.y, month.m + 1, 1) - KST;
  const monthEvents = useMemo(() => eventsBetween(monthStart, monthEnd), [monthStart]).filter(filt);
  const gridStart = mondayOf(monthStart);
  const cells = Math.ceil((monthEnd - gridStart) / DAY / 7) * 7;
  const today = kstMidnight(snap.now);

  const byDay = new Map<number, CalEvent[]>();
  for (const e of events) {
    const d = kstMidnight(e.time);
    byDay.set(d, [...(byDay.get(d) ?? []), e]);
  }
  const monthCount = new Map<number, { n: number; earn: number; big: number }>();
  for (const e of monthEvents) {
    const d = kstMidnight(e.time);
    const c = monthCount.get(d) ?? { n: 0, earn: 0, big: 0 };
    c.n++;
    if (e.kind === 'earnings') c.earn++;
    if (e.importance >= 3) c.big++;
    monthCount.set(d, c);
  }

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="cal" title="캘린더" sub={<>모든 시각은 한국 시각 · 실적 시즌은 1·4·7·10월</>} />

      <div className="cal-grid">
        <aside className="cal-side">
          <section className="hud-panel">
            <h3>
              <b>//</b> {md.getUTCFullYear()}년 {md.getUTCMonth() + 1}월 <span>RE{md.getUTCFullYear() - 2000}</span>
            </h3>
            <div className="month">
              {['월', '화', '수', '목', '금', '토', '일'].map((w) => (
                <b key={w}>{w}</b>
              ))}
              {Array.from({ length: cells }, (_, k) => {
                const d = gridStart + k * DAY;
                const inMonth = d >= monthStart && d < monthEnd;
                const c = monthCount.get(d);
                const inWeek = d >= week && d < week + 7 * DAY;
                return (
                  <button key={k} className={`mday ${inMonth ? '' : 'out'} ${inWeek ? 'wk' : ''} ${d === today ? 'today' : ''}`} onClick={() => {
                      setWeekRaw(mondayOf(d));
                      if (!inMonth) setMonth(monthOf(d));
                    }}>
                    {kstDate(d).getUTCDate()}
                    {c && (
                      <i className={c.big ? 'big' : c.earn ? 'earn' : ''} title={`일정 ${c.n}개`}>
                        {c.earn ? c.earn : '•'}
                      </i>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="month-nav">
              <button onClick={() => goMonth(-1)}>← 지난달</button>
              <button onClick={() => setWeek(mondayOf(snap.now))}>오늘</button>
              <button onClick={() => goMonth(1)}>다음달 →</button>
            </div>
          </section>
          <section className="hud-panel">
            <h3>
              <b>//</b> 보기
            </h3>
            <div className="cal-filters">
              {FILTERS.map((f) => (
                <label key={f.k}>
                  <input type="checkbox" checked={on[f.k]} onChange={(e) => setOn({ ...on, [f.k]: e.target.checked })} /> {f.label}
                </label>
              ))}
              <label>
                <input type="checkbox" checked={minor} onChange={(e) => setMinor(e.target.checked)} /> 작은 지표도 (실업수당·심리지수)
              </label>
              <select value={ticker} onChange={(e) => setTicker(e.target.value)} aria-label="종목">
                <option value="">전체 종목</option>
                {COMPANIES.map((c) => (
                  <option key={c.ticker} value={c.ticker}>
                    {c.ticker} {c.name}
                  </option>
                ))}
              </select>
            </div>
          </section>
          <p className="dim small nux-note">실적은 금융 → 군수·인프라 → AI·우주 → 바이오·에너지 → 연구 순서로 2~3주에 걸쳐 나와요. 장 시작 전(BMO)은 한국 밤 9시, 장 마감 뒤(AMC)는 새벽 6시쯤.</p>
        </aside>

        <section className="cal-week">
          <div className="week-nav">
            <button onClick={() => setWeek(week - 7 * DAY)}>← 지난주</button>
            <b>
              {kstDate(week).getUTCMonth() + 1}/{kstDate(week).getUTCDate()} ~ {kstDate(week + 6 * DAY).getUTCMonth() + 1}/{kstDate(week + 6 * DAY).getUTCDate()}
            </b>
            <button onClick={() => setWeek(mondayOf(snap.now))}>이번 주</button>
            <button onClick={() => setWeek(week + 7 * DAY)}>다음 주 →</button>
          </div>
          {Array.from({ length: 7 }, (_, k) => {
            const d = week + k * DAY;
            const list = byDay.get(d) ?? [];
            const dd = kstDate(d);
            return (
              <div key={k} className={`cal-day ${d === today ? 'today' : ''}`}>
                <div className="cal-date">
                  <b>
                    {dd.getUTCMonth() + 1}/{dd.getUTCDate()}
                  </b>{' '}
                  <span className={dd.getUTCDay() === 0 ? 'up' : dd.getUTCDay() === 6 ? 'down' : 'dim'}>({WD[dd.getUTCDay()]})</span>
                  {d === today && <span className="tag">오늘</span>}
                </div>
                {list.length ? (
                  <ul>
                    {list.map((e) => (
                      <EventRow key={e.id} e={e} eng={eng} info={evNews.get(e.id)} open={open} />
                    ))}
                  </ul>
                ) : (
                  <div className="dim small cal-empty">일정 없음</div>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}

/** 어닝콜 두 번(가이던스·질의응답)의 충격 합. 같은 일정의 call 기사를 모두 더한다 */
function sumCall(info: EvNews | undefined, t: string): number {
  return (info?.calls ?? []).reduce((a, n) => a + (n.impact[t] ?? 0), 0);
}

function EventRow({ e, eng, info, open }: { e: CalEvent; eng: EngineView; info?: EvNews; open: (t: string) => void }) {
  const snap = eng.snap!;
  const openNews = useOpenNews();
  const done = e.time <= snap.now;
  const res = info?.result;
  let expect: string | null = null;
  if (e.kind === 'earnings') {
    const q = snap.quotes[TICKER_INDEX[e.tickers[0]]];
    expect = `예상 EPS ${epsConsensus(e.tickers[0], q.prev).toFixed(2)} · 매출 ${int(revenueConsensus(e.tickers[0], q.prev))}억`;
  } else if (e.kind === 'macro' && e.code) {
    const m = MACRO[e.code];
    expect = `예상 ${macroConsensus(eng.seed ?? 0, e).toFixed(1)}${m.unit}`;
  } else if (e.kind === 'rate' && info?.preview) {
    expect = info.preview.headline.replace(/^내일 연합준비은행 금리 결정… /, '');
  }
  const call = info?.call;
  // 실적은 발표 반응과 어닝콜 반응을 더한 값
  const move = res && e.tickers.length === 1 ? (res.impact[e.tickers[0]] ?? 0) + (e.kind === 'earnings' ? sumCall(info, e.tickers[0]) : 0) : undefined;
  return (
    <li className={`ev k-${e.kind} imp-${e.importance} ${done ? 'done' : ''}`}>
      <span className="mono ev-time">{hm(e.time)}</span>
      <span className={`ev-kind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
      <div className="ev-main">
        <div className="ev-title">
          {e.title}
          {e.timing && <em className="dim"> · {e.timing === 'BMO' ? '장 전' : '장 후'}</em>}
          {e.sector && e.kind === 'conference' && <em className="dim"> · {SECTORS[e.sector]}</em>}
        </div>
        <div className="small dim">
          {res ? (
            <button className="ev-news" onClick={() => openNews(res)}>
              {res.headline} ›
            </button>
          ) : (
            `${e.detail}${expect ? ` · ${expect}` : ''}`
          )}
        </div>
        {call && (
          <div className="small dim">
            <button className="ev-news" onClick={() => openNews(call)}>
              {call.headline} ›
            </button>
          </div>
        )}
        {e.tickers.length > 0 && e.tickers.length <= 8 && (
          <div className="ev-tk">
            {e.tickers.map((t) => (
              <button key={t} className="chip" onClick={() => open(t)}>
                {t}
              </button>
            ))}
            {move !== undefined && <span className={`mono ${move > 0 ? 'up' : move < 0 ? 'down' : ''}`}> 주가 충격 {move > 0 ? '+' : ''}{move.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </li>
  );
}
