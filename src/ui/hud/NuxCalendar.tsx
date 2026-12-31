// 캘린더: 휴장·조기 폐장, 실적 발표·경제 지표·금리 결정·기업 행사·업종 박람회·원자재 일정 (한국 시각)
import { useMemo, useRef, type ReactNode } from 'react';
import { DAY_OPEN_MIN, REG_CLOSE_MIN, addDays, etToUtc, marketNotice, nextOpen, regularCloseMin, upcomingNotices, type MarketNotice, type YMD } from '../../engine/calendar';
import { SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { NICKS } from '../../engine/data/nicknames';
import { egmEvent } from '../../engine/egm';
import { amount } from '../../engine/earningsReport';
import { MACRO, eventsBetween, isKnown, macroConsensus, type CalEvent, type EventKind } from '../../engine/events';
import type { NewsItem } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { hm, tone } from '../format';
import { CompanyLogo } from '../components/CompanyLogo';
import { useKept } from '../kept';
import { PageTop } from './Nav';
import { useArchive } from './useArchive';
import { useOpenNews } from './NewsDetail';
import './calendar.css';

const DAY = 86400_000;
const KST = 9 * 3600_000;
const WD = ['일', '월', '화', '수', '목', '금', '토'];

export const KIND_LABEL: Record<EventKind, string> = {
  earnings: '실적',
  macro: '경제지표',
  rate: '금리',
  minutes: '금리',
  company: '기업행사',
  agm: '주주총회',
  hearing: '청문회',
  review: '심사결과',
  conference: '박람회',
  commodity: '원자재',
  president: '대통령',
  summit: '정상회의',
  gov: '정부·의회',
  world: '세계',
  ipo: '신규상장',
  opex: '옵션만기',
  futexp: '선물만기',
  filing: '기관공시',
};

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
/** 그 주의 일요일 (한 주는 일요일부터 토요일까지) */
function sundayOf(t: number): number {
  const d = kstMidnight(t);
  return d - kstDate(d).getUTCDay() * DAY;
}

const ymdOf = (kstMid: number): YMD => {
  const d = kstDate(kstMid);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};
const kstMidOf = (x: YMD) => Date.UTC(x.y, x.m - 1, x.d) - KST;
const md = (t: number) => `${kstDate(t).getUTCMonth() + 1}월 ${kstDate(t).getUTCDate()}일`;
const mdw = (t: number) => `${md(t)} (${WD[kstDate(t).getUTCDay()]})`;
/** "오늘", "내일", "D-7" */
const dday = (d: number, today: number) => {
  const n = Math.round((d - today) / DAY);
  return n === 0 ? '오늘' : n === 1 ? '내일' : `D-${n}`;
};

type EvNews = { preview?: NewsItem; result?: NewsItem; call?: NewsItem; calls?: NewsItem[]; transcript?: NewsItem };
export function useEventNews(eng: EngineView): Map<string, EvNews> {
  const { news } = useArchive(eng, null, 3000);
  return useMemo(() => {
    const m = new Map<string, EvNews>();
    for (const n of news) {
      if (!n.eventId) continue;
      const e = m.get(n.eventId) ?? {};
      if (n.eventPhase === 'preview') e.preview ??= n;
      else if (n.eventPhase === 'transcript') e.transcript ??= n;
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
  const [week, setWeekRaw] = useKept('cal.week', () => sundayOf(snap.now));
  // 왼쪽 달력에 보이는 달은 따로 둔다. 주(週)에서 달을 거꾸로 구하면 월말·월초가 걸친 주에서 지난달·다음달 단추가 같은 달에 머문다
  const [month, setMonth] = useKept('cal.month', () => monthOf(sundayOf(snap.now) + 3 * DAY));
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
    setWeekRaw(sundayOf(now >= first && now < end ? now : first));
  };
  const evNews = useEventNews(eng);
  const weekRef = useRef<HTMLElement>(null);
  /** 날짜를 고르면 그 주로 옮기고 그날 일정이 보이게 한다 */
  const pick = (d: number) => {
    setWeekRaw(sundayOf(d));
    setMonth(monthOf(d));
    requestAnimationFrame(() => weekRef.current?.querySelector(`[data-day="${d}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  // 작은 지표(실업수당·심리지수)는 빼고 모두 보여 준다
  const filt = (e: CalEvent) => e.importance >= 2;
  // 임시 주주총회는 뉴스에서 생기므로 날짜가 잡힌 것과 이미 열린 것(기사)을 따로 더한다
  const egms = [...snap.egms.filter((e) => !evNews.get(e.id)?.result), ...[...evNews].flatMap(([id, v]) => (v.result?.agm?.egm ? [egmEvent(id, v.result.tickers[0], v.result.time, v.result.agm.egm.votes.map(([x]) => x))] : []))];
  const withEgm = (list: CalEvent[], from: number, to: number) => [...list, ...egms.filter((e) => e.time >= from && e.time < to)].sort((a, b) => a.time - b.time);
  const events = withEgm(useMemo(() => eventsBetween(week, week + 7 * DAY), [week]), week, week + 7 * DAY).filter((e) => isKnown(e, snap.now) && filt(e));

  // 월 보기 (이번 주가 속한 달)
  const monthStart = Date.UTC(month.y, month.m, 1) - KST;
  const monthEnd = Date.UTC(month.y, month.m + 1, 1) - KST;
  const monthEvents = withEgm(useMemo(() => eventsBetween(monthStart, monthEnd), [monthStart]), monthStart, monthEnd).filter((e) => isKnown(e, snap.now) && filt(e));
  const gridStart = sundayOf(monthStart);
  const cells = Math.ceil((monthEnd - gridStart) / DAY / 7) * 7;
  const today = kstMidnight(snap.now);
  const notices = useMemo(() => upcomingNotices(ymdOf(today), 5), [today]);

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
      <PageTop page="cal" title="캘린더" sub="모든 시각은 한국 시각이에요" />

      <div className="cv">
        <aside className="cv-side">
          <section className="cv-card">
            <header className="cv-head">
              <h2>
                {month.y}년 {month.m + 1}월
              </h2>
              <div className="cv-nav">
                <button className="cv-today" onClick={() => setWeek(sundayOf(snap.now))}>
                  오늘
                </button>
                <Arrow dir="prev" label="지난달" onClick={() => goMonth(-1)} />
                <Arrow dir="next" label="다음 달" onClick={() => goMonth(1)} />
              </div>
            </header>
            <div className="cv-month">
              {WD.map((w) => (
                <b key={w}>{w}</b>
              ))}
              {Array.from({ length: cells }, (_, k) => {
                const d = gridStart + k * DAY;
                const inMonth = d >= monthStart && d < monthEnd;
                const c = monthCount.get(d);
                const inWeek = d >= week && d < week + 7 * DAY;
                const n = marketNotice(ymdOf(d));
                const tip = [n && `${n.type === 'closed' ? '휴장' : '조기 폐장'}: ${n.name}`, c && `일정 ${c.n}개`].filter(Boolean).join(' · ');
                return (
                  <button
                    key={k}
                    className={`cv-d ${inMonth ? '' : 'out'} ${inWeek ? 'wk' : ''} ${d === today ? 'today' : ''} ${n?.type ?? ''}`}
                    title={tip || undefined}
                    aria-label={`${md(d)}${tip ? `, ${tip}` : ''}`}
                    onClick={() => pick(d)}
                  >
                    <span>{kstDate(d).getUTCDate()}</span>
                    {n ? <em>{n.type === 'closed' ? '휴장' : '조기'}</em> : c ? <i className={c.big ? 'big' : c.earn ? 'earn' : ''} /> : null}
                  </button>
                );
              })}
            </div>
            <div className="cv-legend">
              <span>
                <i className="big" />
                주요 일정
              </span>
              <span>
                <i className="earn" />
                실적
              </span>
              <span>
                <i />
                그 밖
              </span>
            </div>
          </section>

          <section className="cv-card">
            <header className="cv-head">
              <h2>다가오는 휴장일</h2>
            </header>
            <ul className="cv-off">
              {notices.map((n) => {
                const d = kstMidOf(n.day);
                return (
                  <li key={d}>
                    <button onClick={() => pick(d)}>
                      <span className="cv-off-main">
                        <b>{n.name}</b>
                        <span>
                          {mdw(d)}
                          {n.type === 'early' && ' · 조기 폐장'}
                          {n.moved && ' · 대체 휴장'}
                        </span>
                      </span>
                      <span className={`cv-dday ${d === today ? 'on' : ''}`}>{dday(d, today)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>

        <section className="cv-card cv-week" ref={weekRef}>
          <header className="cv-head">
            <h2>
              {md(week)} ~ {monthOf(week).m === monthOf(week + 6 * DAY).m ? `${kstDate(week + 6 * DAY).getUTCDate()}일` : md(week + 6 * DAY)}
            </h2>
            <div className="cv-nav">
              <button className="cv-today" onClick={() => setWeek(sundayOf(snap.now))}>
                이번 주
              </button>
              <Arrow dir="prev" label="지난주" onClick={() => setWeek(week - 7 * DAY)} />
              <Arrow dir="next" label="다음 주" onClick={() => setWeek(week + 7 * DAY)} />
            </div>
          </header>
          {Array.from({ length: 7 }, (_, k) => {
            const d = week + k * DAY;
            const list = byDay.get(d) ?? [];
            const w = kstDate(d).getUTCDay();
            const n = marketNotice(ymdOf(d));
            return (
              <div key={k} data-day={d} className={`cv-day ${d === today ? 'today' : ''} ${w === 0 || w === 6 || n?.type === 'closed' ? 'off' : ''}`}>
                <div className="cv-date">
                  <span>{WD[w]}</span>
                  <b>{kstDate(d).getUTCDate()}</b>
                </div>
                <div className="cv-list">
                  {n && <NoticeRow n={n} />}
                  {list.map((e) => (
                    <EventRow key={e.id} e={e} eng={eng} info={evNews.get(e.id)} open={open} />
                  ))}
                  {!n && !list.length && <p className="cv-none">{w === 0 || w === 6 ? '주말이라 장이 쉬어요' : '큰 일정이 없어요'}</p>}
                </div>
              </div>
            );
          })}
        </section>
      </div>
      <p className="cv-note">실적 시즌은 1·4·7·10월이에요. 금융, 군수·인프라, AI·우주, 바이오·에너지, 연구 순서로 2~3주에 걸쳐 나와요. 장 전 실적은 밤 9시, 장 후 실적은 새벽 6시쯤 발표돼요.</p>
    </div>
  );
}

function Arrow({ dir, label, onClick }: { dir: 'prev' | 'next'; label: string; onClick: () => void }) {
  return (
    <button className="cv-arrow" aria-label={label} title={label} onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
        <path d={dir === 'prev' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/** 휴장·조기 폐장 한 줄: 이름, 사유, 한국 시각으로 언제 쉬고 언제 끝나는지 */
function NoticeRow({ n }: { n: MarketNotice }) {
  const usual = etToUtc(n.day, REG_CLOSE_MIN);
  const end = etToUtc(n.day, regularCloseMin(n.day));
  const start = etToUtc(addDays(n.day, -1), DAY_OPEN_MIN);
  const reopen = nextOpen(start);
  return (
    <div className={`cv-ev cv-notice ${n.type}`}>
      <span className="cv-ico">{n.type === 'closed' ? ICON.closed : ICON.clock}</span>
      <div className="cv-main">
        <div className="cv-title">
          {n.name}
          <span className="cv-tag">{n.type === 'closed' ? (n.moved ? '대체 휴장' : '휴장') : '조기 폐장'}</span>
        </div>
        <p>{n.reason}</p>
        <p>
          {n.type === 'closed'
            ? `주식 거래는 ${mdw(reopen)} ${hm(reopen)}에 다시 열려요. 선물은 평소 시간대로 거래돼요`
            : `정규장이 ${mdw(end)} ${hm(end)}에 끝나요 (평소 ${hm(usual)})`}
        </p>
      </div>
    </div>
  );
}

const line = (d: string): ReactNode => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
    <path d={d} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const ICON = {
  closed: line('M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'),
  clock: line('M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2'),
  chart: line('M5 19v-6M12 19V5M19 19v-9'),
  rate: line('M18.5 5.5l-13 13M7.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM16.5 14a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'),
  flag: line('M6 21V4h11l-2 4 2 4H6'),
  hall: line('M4 9.5L12 4l8 5.5zM6 10v8M10 10v8M14 10v8M18 10v8M4 20h16'),
  globe: line('M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17'),
  mic: line('M12 3.5a3 3 0 0 0-3 3V11a3 3 0 0 0 6 0V6.5a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v3.5'),
  drop: line('M12 3.5s6.5 6.6 6.5 11a6.5 6.5 0 0 1-13 0c0-4.4 6.5-11 6.5-11z'),
};
const KIND_ICON: Record<EventKind, ReactNode> = {
  earnings: ICON.chart,
  macro: ICON.chart,
  rate: ICON.rate,
  minutes: ICON.rate,
  company: ICON.flag,
  agm: ICON.flag,
  hearing: ICON.hall,
  review: ICON.hall,
  conference: ICON.flag,
  commodity: ICON.drop,
  president: ICON.mic,
  summit: ICON.globe,
  gov: ICON.hall,
  world: ICON.globe,
  ipo: ICON.flag,
  opex: ICON.clock,
  futexp: ICON.clock,
  filing: ICON.hall,
};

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
    // 아직 상장 전인 회사는 시세가 없다
    if (q) expect = `예상 EPS ${q.cons.eps.toFixed(2)} NUD · 매출 ${amount(q.cons.rev)}`;
  } else if (e.kind === 'macro' && e.code) {
    const m = MACRO[e.code];
    expect = `예상 ${macroConsensus(eng.seed ?? 0, e).toFixed(1)}${m.unit}`;
  } else if (e.kind === 'rate' && info?.preview) {
    expect = info.preview.headline.replace(/^내일 연합준비은행 금리 결정… /, '');
  }
  const call = info?.transcript ?? info?.call;
  // 실적은 발표 반응과 어닝콜 반응을 더한 값
  const move = res && e.tickers.length === 1 ? (res.impact[e.tickers[0]] ?? 0) + (e.kind === 'earnings' ? sumCall(info, e.tickers[0]) : 0) : undefined;
  const logo = e.tickers.length === 1 ? e.tickers[0] : (e.ipo ?? null);
  const meta = [hm(e.time), KIND_LABEL[e.kind], e.timing && (e.timing === 'BMO' ? '장 전' : '장 후'), e.sector && e.kind === 'conference' && SECTORS[e.sector]].filter(Boolean).join(' · ');
  const chips = e.tickers.length > 1 && e.tickers.length <= 8 ? e.tickers : [];
  return (
    <div className={`cv-ev ${done ? 'done' : ''}`}>
      {logo ? (
        <button className="cv-ico cv-logo" aria-label={`${logo} 종목 보기`} onClick={() => open(logo)}>
          <CompanyLogo ticker={logo} size={40} />
        </button>
      ) : (
        <span className={`cv-ico k-${e.kind}`}>{KIND_ICON[e.kind]}</span>
      )}
      <div className="cv-main">
        <div className="cv-meta">
          {meta}
          {e.importance >= 3 && <span className="cv-tag big">주요</span>}
        </div>
        <div className="cv-title">{e.title}</div>
        {res ? (
          <button className="cv-link" onClick={() => openNews(res)}>
            {res.headline}
          </button>
        ) : (
          <p>
            {e.detail}
            {expect && ` · ${expect}`}
          </p>
        )}
        {e.kind === 'earnings' && (
          <a className="cv-link" href={`#/earn/${e.tickers[0]}/${e.id}`}>
            {done ? '실적 상세와 어닝콜 보기' : '발표에서 다룰 이슈 보기'}
          </a>
        )}
        {e.kind === 'agm' && (done || e.id.startsWith('egm-')) && (
          <a className="cv-link" href={`#/earn/${e.tickers[0]}/${e.id}`}>
            {done ? '표결 결과와 질의응답 보기' : '안건 보기'}
          </a>
        )}
        {e.kind === 'filing' && done && (
          <a className="cv-link" href="#/inst">
            기관별 보유 종목 보기
          </a>
        )}
        {call && (
          <button className="cv-link" onClick={() => openNews(call)}>
            {call.headline}
          </button>
        )}
        {chips.length > 0 && (
          <div className="cv-chips">
            {chips.map((t) => (
              <button key={t} onClick={() => open(t)}>
                <CompanyLogo ticker={t} size={18} />
                {NICKS[t] ?? t}
              </button>
            ))}
          </div>
        )}
      </div>
      {move !== undefined && Math.abs(move) >= 0.05 && (
        <span className={`cv-move ${tone(move)}`} title="이 일정이 주가에 준 충격">
          {move > 0 ? '+' : ''}
          {move.toFixed(1)}%
        </span>
      )}
    </div>
  );
}
