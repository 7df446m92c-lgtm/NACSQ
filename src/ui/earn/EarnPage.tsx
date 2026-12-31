// 실적 화면. 위쪽 메뉴 버튼에서 연다 (#/earn, #/earn/티커, #/earn/티커/일정): 시즌 일정과 결과, 회사별 실적 상세·어닝콜·그동안 보도된 이슈·주주총회.
// 숫자는 발표 기사에 실린 기록(EarnReport)을, 대화는 엔진의 대본(earningsScript.ts·agm.ts)을 그대로 쓴다.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { agmScript, agmVotes, votePass } from '../../engine/agm';
import { ALL_COMPANIES, ALL_INDEX, TICKER_INDEX } from '../../engine/data/companies';
import { EGM_TALK } from '../../engine/data/egmTalk';
import { egmEvent } from '../../engine/egm';
import { REVEAL_LABEL, SCENARIO_LABEL, earningsPlan, signedPct } from '../../engine/earningsCall';
import { amount, epsText, issueEffect, outcomeTags, quarterKo, reportSections } from '../../engine/earningsReport';
import { earningsCallScript, type CallLine } from '../../engine/earningsScript';
import { eventsBetween, isKnown, type CalEvent } from '../../engine/events';
import { issueQA } from '../../engine/ledger';
import type { AgmRecord, EarnIssue, EarnReport, NewsItem } from '../../engine/types';
import { CompanyLogo } from '../components/CompanyLogo';
import { hm, pp, tone } from '../format';
import { useOpenNews } from '../hud/NewsDetail';
import { PageTop } from '../hud/Nav';
import { useArchive } from '../hud/useArchive';
import { useKept } from '../kept';
import type { EngineView } from '../useEngine';
import '../inst/inst.css';
import './earn.css';

const DAY = 86400_000;
const KST = 9 * 3600_000;
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const kd = (t: number) => new Date(t + KST);
const dayNo = (t: number) => Math.floor((t + KST) / DAY);
const md = (t: number) => `${kd(t).getUTCMonth() + 1}월 ${kd(t).getUTCDate()}일`;
const mdw = (t: number) => `${md(t)} (${WD[kd(t).getUTCDay()]})`;
const dday = (t: number, now: number) => {
  const n = dayNo(t) - dayNo(now);
  return n <= 0 ? '오늘' : n === 1 ? '내일' : `${n}일 뒤`;
};
const nm = (t: string) => ALL_COMPANIES[ALL_INDEX[t]].name;
const timing = (e: CalEvent) => (e.timing === 'BMO' ? '장 시작 전' : '장 마감 뒤');

/** 일정 하나에 딸린 기사들 */
interface Rec {
  report?: EarnReport;
  agm?: AgmRecord;
  news?: NewsItem;
  /** 발표와 콜이 주가에 준 충격 합 (%) */
  move: number;
}

/** 실적·주주총회 기사 전부. 실시간으로 들어온 기사를 합친다 */
function useEarnNews(eng: EngineView): Map<string, Rec> | null {
  const [old, setOld] = useState<NewsItem[] | null>(null);
  useEffect(() => {
    let alive = true;
    void eng.request({ kind: 'earnNews' }).then((r) => alive && r.kind === 'earnNews' && setOld(r.news));
    return () => {
      alive = false;
    };
  }, [eng.request]);
  return useMemo(() => {
    if (!old) return null;
    const m = new Map<string, Rec>();
    const seen = new Set<string>();
    for (const n of [...eng.news, ...old]) {
      if (!n.eventId || seen.has(n.id) || !(n.eventId.startsWith('earn-') || n.agm) || n.eventPhase === 'preview') continue;
      seen.add(n.id);
      const r = m.get(n.eventId) ?? { move: 0 };
      if (n.eventPhase !== 'transcript') r.move += n.impact[n.tickers[0]] ?? 0;
      if (n.eventPhase === 'result') {
        r.news = n;
        if (n.report) r.report = n.report;
        if (n.agm) r.agm = n.agm;
      }
      m.set(n.eventId, r);
    }
    return m;
  }, [eng.news, old]);
}

/** 지금까지 나온 발표·연간 전망·질의응답이 주가에 준 충격을 이어 붙인 값 (%) */
const reaction = (p: ReturnType<typeof earningsPlan>, now: number) => (Math.exp(p.A1 + (now >= p.guideAt ? p.A2g : 0) + (now >= p.qaAt ? p.A2q : 0)) - 1) * 100;

/** 임시 주주총회: 이미 열린 것(기사에 남은 기록)과 날짜가 잡힌 것 */
const egmsOf = (eng: EngineView, recs: Map<string, Rec>): CalEvent[] => {
  const past = [...recs].flatMap(([id, r]) => (r.agm?.egm ? [egmEvent(id, r.agm.t, r.news!.time, r.agm.egm.votes.map(([x]) => x))] : []));
  return [...past, ...eng.snap!.egms.filter((e) => !recs.has(e.id))];
};
const isEgm = (e: CalEvent) => e.id.startsWith('egm-');

/** 한국 달력으로 석 달짜리 시즌. n은 연도×4+분기(0~3) */
const seasonNo = (t: number) => kd(t).getUTCFullYear() * 4 + Math.floor(kd(t).getUTCMonth() / 3);
const seasonStart = (n: number) => Date.UTC(Math.floor(n / 4), (n % 4) * 3, 1) - KST;
const seasonEvents = (n: number, now: number) => eventsBetween(seasonStart(n), seasonStart(n + 1)).filter((e) => (e.kind === 'earnings' || e.kind === 'agm') && isKnown(e, now));
const seasonName = (n: number) => `${Math.floor(n / 4)}년 ${(n % 4) * 3 + 1}~${(n % 4) * 3 + 3}월`;

export function EarnPage({ eng, at, open }: { eng: EngineView; at: { t: string; ev?: string } | null; open: (t: string) => void }) {
  const recs = useEarnNews(eng);
  if (!recs)
    return (
      <div className="hud page inst earn">
        <PageTop page="earn" title="실적" sub="회사별 실적 발표와 어닝콜" />
      </div>
    );
  return at ? <Detail key={at.t + (at.ev ?? '')} eng={eng} t={at.t} evId={at.ev} recs={recs} open={open} /> : <List eng={eng} recs={recs} />;
}

type View = 'soon' | 'done' | 'agm';

function List({ eng, recs }: { eng: EngineView; recs: Map<string, Rec> }) {
  const now = eng.snap!.now;
  const minute = Math.floor(now / 60_000);
  const cur = useMemo(() => {
    const n = seasonNo(now);
    // 이번 석 달의 발표가 모두 끝났으면 다음 시즌을 먼저 보여 준다
    return seasonEvents(n, now).some((e) => e.kind === 'earnings' && e.time > now) ? n : n + 1;
  }, [minute]);
  const [season, setSeason] = useKept<number>('earn.season', cur);
  const [view, setView] = useKept<View>('earn.view', 'soon');
  const events = useMemo(() => seasonEvents(season, now), [season, minute]);
  const earn = events.filter((e) => e.kind === 'earnings');
  const agms = [...events.filter((e) => e.kind === 'agm'), ...egmsOf(eng, recs).filter((e) => seasonNo(e.time) === season)].sort((a, b) => a.time - b.time);
  // 막 발표한 회사는 기사가 들어올 때까지 다가오는 쪽에 둔다
  const isDone = (e: CalEvent) => !!recs.get(e.id)?.report;
  const done = earn.filter(isDone);
  const soon = earn.filter((e) => !isDone(e) && e.time > now - DAY);
  const beat = done.filter((e) => recs.get(e.id)!.report!.cur.eps > recs.get(e.id)!.report!.cons.eps).length;
  const live = done.find((e) => {
    const p = earningsPlan(eng.seed ?? 0, e, recs.get(e.id)!.report!.tilt);
    return now >= p.callStart && now < p.callEnd;
  });
  const next = soon[0];
  const list = view === 'soon' ? soon : view === 'done' ? [...done].reverse() : agms;
  const days = [...new Set(list.map((e) => dayNo(e.time)))].map((d) => ({ d, rows: list.filter((e) => dayNo(e.time) === d) }));
  const empty =
    view === 'soon' ? '이 시즌의 발표는 모두 끝났어요.' : view === 'done' ? (soon[0] ? `첫 발표는 ${mdw(soon[0].time)} ${hm(soon[0].time)}, ${nm(soon[0].tickers[0])}예요.` : '남아 있는 발표 기록이 없어요.') : '이 기간에 잡힌 주주총회가 없어요. 정기 주주총회는 대부분 4~6월에 열리고, 임시 주주총회는 필요할 때 열려요.';
  return (
    <div className="hud page inst earn">
      <PageTop page="earn" title="실적" sub="회사별 실적 발표와 어닝콜" />
      <div className="in-grid">
        <section>
          <div className="in-head">
            <div className="rank-tabs" role="group" aria-label="보기">
              {(
                [
                  ['soon', '다가오는 발표'],
                  ['done', '발표 결과'],
                  ['agm', '주주총회'],
                ] as [View, string][]
              ).map(([k, label]) => (
                <button key={k} className={view === k ? 'on' : ''} aria-pressed={view === k} onClick={() => setView(k)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="er-season">
              <button aria-label="이전 시즌" disabled={season <= seasonNo(now) - 5} onClick={() => setSeason(season - 1)}>
                ‹
              </button>
              <span className="tnum">{seasonName(season)}</span>
              <button aria-label="다음 시즌" disabled={season >= cur + 1} onClick={() => setSeason(season + 1)}>
                ›
              </button>
            </div>
          </div>
          {days.map(({ d, rows }) => (
            <div key={d} className="er-day">
              <h2>
                {mdw(rows[0].time)}
                {rows[0].time > now && <span>{dday(rows[0].time, now)}</span>}
              </h2>
              <ul className="in-list">
                {rows.map((e) => (
                  <Row key={e.id} e={e} r={recs.get(e.id)} eng={eng} />
                ))}
              </ul>
            </div>
          ))}
          {!list.length && <p className="er-empty">{empty}</p>}
        </section>
        <aside>
          {live ? (
            <a className="in-next er-next" href={`#/earn/${live.tickers[0]}/${live.id}`}>
              <span className="er-live">어닝콜 진행 중</span>
              <strong>{nm(live.tickers[0])}</strong>
              <p>지금 나오는 대화를 실시간으로 볼 수 있어요</p>
            </a>
          ) : (
            next && (
              <a className="in-next er-next" href={`#/earn/${next.tickers[0]}/${next.id}`}>
                <span>다음 발표 · {dday(next.time, now)}</span>
                <strong>{nm(next.tickers[0])}</strong>
                <p>
                  {mdw(next.time)} {hm(next.time)} · {quarterKo(next.quarter!)}
                </p>
              </a>
            )
          )}
          {earn.length > 0 && (
            <section>
              <h3>이번 시즌</h3>
              <dl className="in-facts">
                <Fact k="발표 완료" v={`${earn.length}곳 중 ${done.length}곳`} />
                {done.length > 0 && <Fact k="EPS가 예상보다 높음" v={`${beat}곳`} />}
                {done.length > 0 && <Fact k="EPS가 예상보다 낮음" v={`${done.length - beat}곳`} />}
              </dl>
            </section>
          )}
          <section className="in-help">
            <h3>실적에 뉴스가 어떻게 반영되나요?</h3>
            <p>지난 발표 뒤 보도된 일을 회사마다 모아 둬요. 분기 안에 일어난 일은 그 분기 숫자에, 그 뒤의 일은 다음 분기 전망에 들어가요.</p>
            <p>큰 일은 어닝콜과 주주총회 질의응답에서 경영진이 직접 답해요.</p>
          </section>
          <section className="in-help">
            <h3>언제 열리나요?</h3>
            <p>실적은 1년에 네 번, 정기 주주총회는 1년에 한 번이에요. 임시 주주총회는 합병, 정관 변경, 경영권 다툼처럼 주주가 정할 일이 생길 때 열려요.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div>
      <dt>{k}</dt>
      <dd className="tnum">{v}</dd>
    </div>
  );
}

const BAND: Record<AgmRecord['band'], string> = { good: '주주 지지', mid: '원안 통과', bad: '반대 많음' };

function Row({ e, r, eng }: { e: CalEvent; r?: Rec; eng: EngineView }) {
  const t = e.tickers[0];
  const q = eng.snap!.quotes[TICKER_INDEX[t]];
  const rep = r?.report;
  const move = rep ? reaction(earningsPlan(eng.seed ?? 0, e, rep.tilt), eng.snap!.now) : 0;
  return (
    <li>
      <a href={`#/earn/${t}/${e.id}`}>
        <CompanyLogo ticker={t} size={40} />
        <span className="in-name">
          <b>{nm(t)}</b>
          <i>
            {rep
              ? `EPS ${epsText(rep.cur.eps).replace(' NUD', '')} · 예상 ${epsText(rep.cons.eps).replace(' NUD', '')}`
              : e.kind === 'agm'
                ? `${isEgm(e) ? '임시' : '정기'} · ${r?.agm?.phrase ?? `${hm(e.time)} · ${e.detail.replace(' 안건 표결', '')}`}`
                : `${hm(e.time)} · ${timing(e)}`}
          </i>
        </span>
        <span className="er-val tnum">
          {rep ? (
            <>
              <b className={tone(move)}>{pp(move, 1)}</b>
              <em>주가 반응</em>
            </>
          ) : e.kind === 'agm' ? (
            r?.agm && <b className={r.agm.egm ? '' : r.agm.band === 'good' ? 'up' : r.agm.band === 'bad' ? 'down' : ''}>{r.agm.egm ? (r.agm.egm.votes.some(([, ok]) => ok) ? '통과' : '부결') : BAND[r.agm.band]}</b>
          ) : (
            q && (
              <>
                <b>{q.cons.eps.toFixed(2)}</b>
                <em>예상 EPS</em>
              </>
            )
          )}
        </span>
      </a>
    </li>
  );
}

function Detail({ eng, t, evId, recs, open }: { eng: EngineView; t: string; evId?: string; recs: Map<string, Rec>; open: (t: string) => void }) {
  const now = eng.snap!.now;
  const minute = Math.floor(now / 60_000);
  // 고를 수 있는 일정: 다음 발표, 기록이 남은 발표와 주주총회 (최근 것부터)
  const list = useMemo(() => {
    const egms = egmsOf(eng, recs).filter((e) => e.tickers[0] === t);
    const all = [...eventsBetween(now - 500 * DAY, now + 120 * DAY).filter((e) => e.tickers[0] === t && (e.kind === 'earnings' || e.kind === 'agm') && isKnown(e, now)), ...egms].sort((a, b) => a.time - b.time);
    const past = all.filter((e) => recs.has(e.id)).reverse();
    const soonEgm = egms.filter((e) => !recs.has(e.id) && e.id !== evId);
    const next = all.find((e) => e.kind === 'earnings' && !recs.has(e.id) && e.time > now - DAY);
    const asked = all.find((e) => e.id === evId && !recs.has(e.id) && e !== next && e.time > now);
    return [...(asked ? [asked] : []), ...soonEgm, ...(next ? [next] : []), ...past];
  }, [t, minute, recs, evId]);
  const [pick, setPick] = useKept<string>(`earn.pick.${t}.${evId ?? ''}`, evId ?? '');
  // 주소에 일정이 없으면 가장 최근 발표를, 아직 발표가 없으면 다음 발표를 연다
  const ev = list.find((e) => e.id === pick) ?? list.find((e) => recs.has(e.id) && e.kind === 'earnings') ?? list[0];
  const rec = ev && recs.get(ev.id);
  return (
    <div className="hud page inst earn">
      <a className="in-back" href="#/earn">
        ‹ 실적
      </a>
      <header className="in-id">
        <CompanyLogo ticker={t} size={56} />
        <div>
          <h1>{nm(t)}</h1>
          <p>
            {t}
            <button onClick={() => open(t)}>종목 화면 보기</button>
          </p>
        </div>
      </header>
      {list.length > 1 && (
        <div className="rank-tabs er-pick" role="group" aria-label="발표 고르기">
          {list.map((e) => (
            <button key={e.id} className={e === ev ? 'on' : ''} aria-pressed={e === ev} onClick={() => setPick(e.id)}>
              {isEgm(e) ? `${kd(e.time).getUTCMonth() + 1}월 임시 주총` : e.kind === 'agm' ? `${kd(e.time).getUTCFullYear()}년 주주총회` : quarterKo(e.quarter!)}
              {!recs.has(e.id) && ' 예정'}
            </button>
          ))}
        </div>
      )}
      {!ev ? (
        <p className="er-empty">잡힌 실적 발표 일정이 없어요.</p>
      ) : rec?.report ? (
        <Report key={ev.id} eng={eng} ev={ev} rec={rec} rep={rec.report} />
      ) : rec?.agm ? (
        <Agm key={ev.id} eng={eng} ev={ev} rec={rec} a={rec.agm} recs={recs} />
      ) : (
        <Pending key={ev.id} eng={eng} ev={ev} />
      )}
    </div>
  );
}

/** 발표 전: 언제 나오는지, 시장은 얼마를 예상하는지, 그동안 어떤 일이 있었는지 */
function Pending({ eng, ev }: { eng: EngineView; ev: CalEvent }) {
  const t = ev.tickers[0];
  const now = eng.snap!.now;
  const q = eng.snap!.quotes[TICKER_INDEX[t]];
  const hour = Math.floor(now / 600_000);
  const [issues, setIssues] = useState<EarnIssue[] | null>(null);
  useEffect(() => {
    let alive = true;
    void eng.request({ kind: 'issues', ticker: t }).then((r) => alive && r.kind === 'issues' && setIssues(r.list));
    return () => {
      alive = false;
    };
  }, [t, hour, eng.request]);
  const agm = ev.kind === 'agm';
  const egm = isEgm(ev);
  const call = earningsPlan(eng.seed ?? 0, ev).callStart;
  return (
    <div className="in-grid er-top">
      <section>
        {egm && (
          <>
            <h3>안건</h3>
            <ul className="er-agenda">
              {ev.detail.split(' · ').map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </>
        )}
        <h3>{agm ? '주주총회에서 나올 만한 이야기' : '이번 발표에서 다룰 이슈'}</h3>
        <p className="in-note">{agm ? '최근 보도된 일 가운데 큰 것부터 모았어요. 주주총회 전까지 새 소식이 나오면 바뀌어요.' : '지난 발표 뒤 보도된 일 가운데 큰 것부터 모았어요. 발표 전까지 새 소식이 나오면 바뀌어요.'}</p>
        {issues && (issues.length ? <Issues eng={eng} t={t} list={issues} /> : <p className="er-empty">아직 크게 다룰 일이 없어요.</p>)}
      </section>
      <aside>
        <section className="in-next">
          <span>
            {agm ? (egm ? '임시 주주총회' : '정기 주주총회') : `${quarterKo(ev.quarter!)} 실적`} · {dday(ev.time, now)}
          </span>
          <strong className="tnum">
            {mdw(ev.time)} {hm(ev.time)}
          </strong>
          {!agm && (
            <p>
              {timing(ev)} 발표 · 어닝콜 {hm(call)}
            </p>
          )}
        </section>
        {!agm && q && (
          <section>
            <h3>시장 예상</h3>
            <dl className="in-facts">
              <Fact k="EPS" v={epsText(q.cons.eps)} />
              <Fact k="매출" v={amount(q.cons.rev)} />
            </dl>
          </section>
        )}
      </aside>
    </div>
  );
}

const STATE: Record<EarnIssue['s'], string> = { up: '잘 풀림', open: '진행 중', down: '악화' };

/** 이슈 목록. 누르면 마지막 기사가 열린다 */
function Issues({ eng, t, list, answer }: { eng: EngineView; t: string; list: EarnIssue[]; answer?: (x: EarnIssue) => string | null }) {
  const { news } = useArchive(eng, t, 3000);
  const openNews = useOpenNews();
  const byId = useMemo(() => new Map(news.map((n) => [n.id, n])), [news]);
  return (
    <ul className="er-issues">
      {list.map((x) => {
        const n = x.nid ? byId.get(x.nid) : undefined;
        const a = answer?.(x);
        const eff = issueEffect(x);
        return (
          <li key={x.id}>
            <div className="er-ih">
              <span className={`er-st ${x.cm || x.k === 'sector' || x.k === 'attack' ? '' : x.s}`}>{x.cm ? '원자재' : x.k === 'sector' || x.k === 'attack' ? '업계 소식' : STATE[x.s]}</span>
              <span className="tnum">{x.cm ? '지난 발표 뒤' : x.h2 && dayNo(x.last) !== dayNo(x.t0) ? `${md(x.t0)} ~ ${md(x.last)}` : md(x.t0)}</span>
            </div>
            <b>{x.h}</b>
            {x.h2 && x.h2 !== x.h && <p>{x.h2}</p>}
            {eff && <p className="er-eff">{eff}</p>}
            {a && <p className="er-ans">“{a}”</p>}
            {n && <button onClick={() => openNews(n)}>기사 보기</button>}
          </li>
        );
      })}
    </ul>
  );
}

type Tab = 'num' | 'call' | 'issue';

function Report({ eng, ev, rec, rep }: { eng: EngineView; ev: CalEvent; rec: Rec; rep: EarnReport }) {
  const now = eng.snap!.now;
  const seed = eng.seed ?? 0;
  const [tab, setTab] = useKept<Tab>('earn.tab', 'num');
  const openNews = useOpenNews();
  const p = useMemo(() => earningsPlan(seed, ev, rep.tilt), [seed, ev, rep]);
  const lines = useMemo(() => earningsCallScript(seed, ev, rep), [seed, ev, rep]);
  const live = now >= p.callStart && now < p.callEnd;
  const tags = outcomeTags(rep);
  if (now >= p.guideAt && p.annual) tags.push(`연간 매출 전망 ${Math.abs(p.annualPct)}% ${p.annual > 0 ? '상향' : '하향'}`);
  if (now >= p.qaAt && p.reveal) tags.push(REVEAL_LABEL[p.reveal]);
  const steps = [
    { at: ev.time, k: '실적 발표', a: p.A1 },
    { at: p.guideAt, k: '콜에서 밝힌 연간 전망', a: p.A2g },
    { at: p.qaAt, k: '질의응답', a: p.A2q },
  ];
  const move = reaction(p, now);
  const eps = rep.cur.eps - rep.cons.eps;
  const rev = rep.cur.rev / rep.cons.rev - 1;
  const issues = rep.issues ?? [];
  return (
    <>
      <div className="er-sum">
        <Big k="EPS" v={epsText(rep.cur.eps)} d={eps} sub={`예상 ${epsText(rep.cons.eps).replace(' NUD', '')}`} />
        <Big k="매출" v={amount(rep.cur.rev)} d={rev} sub={`예상보다 ${pp(rev * 100, 1)}`} />
        <Big k="주가 반응" v={pp(move, 1)} d={move} sub={now < p.callEnd ? '콜이 끝날 때까지 바뀌어요' : '발표와 어닝콜을 합친 값'} colored />
      </div>
      {tags.length > 0 && (
        <p className="er-tags">
          {tags.map((x) => (
            <span key={x}>{x}</span>
          ))}
        </p>
      )}
      <div className="er-tabs" role="tablist">
        {(
          [
            ['num', '실적 상세'],
            ['call', '어닝콜'],
            ['issue', `그동안의 이슈${issues.length ? ` ${issues.length}` : ''}`],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
            {k === 'call' && live && <i className="er-live">진행 중</i>}
          </button>
        ))}
      </div>
      <div className="in-grid er-top">
        <section>
          {tab === 'num' && <Sections rep={rep} />}
          {tab === 'call' &&
            (now < p.callStart ? (
              <p className="er-empty">
                어닝콜은 {mdw(p.callStart)} {hm(p.callStart)}에 시작해요. 시작하면 대화가 실시간으로 올라와요.
              </p>
            ) : (
              <Talk lines={lines.filter((l) => l.at <= now)} live={live} titles={['경영진 발표', '질의응답']} clock />
            ))}
          {tab === 'issue' &&
            (issues.length ? (
              <Issues eng={eng} t={rep.t} list={issues} answer={(x) => {
                const { q, a } = issueQA(x, rep.t, ev.id, p.callStart, p.tone);
                // 콜에서 실제로 묻고 답한 것만 싣는다
                return lines.some((l) => l.at <= now && l.kind === 'analyst' && l.text === q) ? a : null;
              }} />
            ) : (
              <p className="er-empty">지난 발표 뒤 크게 보도된 일이 없었어요.</p>
            ))}
        </section>
        <aside>
          <section>
            <h3>단계별 주가 반응</h3>
            <dl className="in-facts">
              {steps.map((s) => (
                <Fact key={s.k} k={s.k} v={now >= s.at ? <span className={tone(s.a)}>{signedPct(s.a)}</span> : `${hm(s.at)} 예정`} />
              ))}
            </dl>
            {now >= p.callEnd && <p className="in-note">{p.scenario === 'fade' && p.A1 < 0 ? '콜에서 일부 회복' : SCENARIO_LABEL[p.scenario]}. 실제 주가는 시장 흐름과 섞여 조금 다르게 움직여요.</p>}
          </section>
          <section>
            <h3>발표 정보</h3>
            <dl className="in-facts">
              <Fact k="발표" v={`${mdw(ev.time)} ${hm(ev.time)}`} />
              <Fact k="어닝콜" v={`${hm(p.callStart)}~${hm(p.callEnd)}`} />
            </dl>
            {rec.news && (
              <button className="in-more" onClick={() => openNews(rec.news!)}>
                발표 기사 보기
              </button>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}

function Big({ k, v, d, sub, colored }: { k: string; v: string; d: number; sub: string; colored?: boolean }) {
  return (
    <div>
      <span>{k}</span>
      <b className={`tnum ${colored ? tone(d) : ''}`}>{v}</b>
      <i className={`tnum ${colored ? '' : tone(d)}`}>{sub}</i>
    </div>
  );
}

/** "항목: 값 (전년 동기: …)" 줄을 이름·값·비교로 나눈다 */
function split(l: string): [string, string, string] {
  const m = /^(.+?): (.+?)(?: \((.+)\))?$/.exec(l);
  return m ? [m[1], m[2], (m[3] ?? '').replace(/(전년 동기|예상|전년 대비):? /g, '$1 ').replace(/, (?=예상)/, ' · ')] : ['', l, ''];
}

function Sections({ rep }: { rep: EarnReport }) {
  return (
    <div className="er-secs">
      {reportSections(rep).map((s) => (
        <section key={s.title}>
          <h3>{s.title}</h3>
          <ul>
            {s.lines.map((l, i) => {
              const [k, v, sub] = split(l);
              const seg = s.title === '부문별 매출' ? rep.segs[i] : undefined;
              return k ? (
                <li key={l}>
                  <span>{k}</span>
                  <b className="tnum">{v}</b>
                  {seg && (
                    <div className="er-bar">
                      <i style={{ width: `${(seg.rev / rep.cur.rev) * 100}%` }} />
                    </div>
                  )}
                  {sub && <em className="tnum">{sub}</em>}
                </li>
              ) : (
                <li key={l} className="one">
                  {v}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** 어닝콜·주주총회 대화. 같은 사람이 이어서 말하면 이름은 한 번만 적는다 */
function Talk({ lines, live, titles, clock }: { lines: CallLine[]; live?: boolean; titles: string[]; clock?: boolean }) {
  let part = -1;
  return (
    <div className="er-talk">
      {lines.map((l, k) => {
        const p = lines[k - 1];
        const head = l.part !== p?.part;
        if (head) part++;
        return (
          <div key={k}>
            {head && <h3>{titles[part]}</h3>}
            <div className={`er-say k-${l.kind}`}>
              {(head || l.who !== p?.who) && (
                <div className="er-who">
                  <b>{l.who}</b>
                  <span>{l.role}</span>
                  {clock && <span className="tnum">{hm(l.at)}</span>}
                </div>
              )}
              <p>{l.text}</p>
            </div>
          </div>
        );
      })}
      {live && <p className="er-live">콜 진행 중</p>}
    </div>
  );
}

function Agm({ eng, ev, rec, a, recs }: { eng: EngineView; ev: CalEvent; rec: Rec; a: AgmRecord; recs: Map<string, Rec> }) {
  const seed = eng.seed ?? 0;
  const openNews = useOpenNews();
  const last = useMemo(() => [...recs.values()].filter((r) => r.report?.t === a.t && r.news!.time < ev.time).sort((x, y) => y.news!.time - x.news!.time)[0]?.report, [recs, a, ev]);
  const votes = agmVotes(seed, ev, a);
  return (
    <div className="in-grid er-top">
      <section>
        <Talk lines={agmScript(seed, ev, a, last)} titles={a.egm ? ['안건 설명', '주주 질의응답', '표결'] : ['개회와 표결', '주주 질의응답']} />
      </section>
      <aside>
        <section>
          <h3>안건 표결</h3>
          {a.egm && <p className="in-note">{votePass(a) > 60 ? '참석한 의결권의 3분의 2가 넘게 찬성해야 통과돼요.' : '참석한 의결권의 절반이 넘게 찬성해야 통과돼요.'}</p>}
          <ul className="er-votes">
            {votes.map((v) => (
              <li key={v.item}>
                <span>{v.item}</span>
                <b className="tnum">
                  {v.yes}% {v.pass ? '통과' : '부결'}
                </b>
                <div className="er-bar">
                  <i className={v.pass ? '' : 'no'} style={{ width: `${v.yes}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>주주총회 정보</h3>
          <dl className="in-facts">
            {a.egm && <Fact k="소집 까닭" v={EGM_TALK[a.egm.why].label} />}
            {a.egm && <Fact k="소집 발표" v={mdw(a.egm.called)} />}
            <Fact k="일시" v={`${mdw(ev.time)} ${hm(ev.time)}`} />
            <Fact k="주가 반응" v={<span className={tone(rec.move)}>{pp(rec.move, 1)}</span>} />
          </dl>
          {rec.news && (
            <button className="in-more" onClick={() => openNews(rec.news!)}>
              기사 보기
            </button>
          )}
        </section>
        {a.issues.length > 0 && (
          <section>
            <h3>질문이 나온 이슈</h3>
            <Issues eng={eng} t={a.t} list={a.issues} />
          </section>
        )}
      </aside>
    </div>
  );
}
