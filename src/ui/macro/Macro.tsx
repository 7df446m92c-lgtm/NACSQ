// 매크로 탭 (#/macro): 지금 NUCA 시장에 걸려 있는 큰 흐름. 사건 하나를 누르면 상세(#/macro/사건)로 들어간다.
// 위: 원유·금리·금속 요약 → 진행 중인 세계 사건 → 앞으로 터질 사건과 날짜 → 쉬는 사건. 옆: 대통령, 일정, 원자재, 지나간 큰 사건.
// 금리·원자재 차트는 지수·선물 화면(#/ix)에서 본다.
import { useEffect, useState } from 'react';
import type { ArcView, MacroView } from '../../engine/macro';
import type { CalEvent } from '../../engine/events';
import type { NewsItem } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { CompanyLogo } from '../components/CompanyLogo';
import { ago, hm, pp, price, tone } from '../format';
import { PageTop } from '../hud/Nav';
import { useOpenNews } from '../hud/NewsDetail';
import { KIND_LABEL } from '../hud/NuxCalendar';
import { useKept } from '../kept';
import { quoteOf } from '../quotes';
import { ArcIcon } from './ArcIcon';
import '../inst/inst.css';
import './macro.css';

const DAY = 86400_000;
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const kd = (t: number) => new Date(t + 9 * 3600_000);
const dayNo = (t: number) => Math.floor((t + 9 * 3600_000) / DAY);
const md = (t: number) => `${kd(t).getUTCMonth() + 1}월 ${kd(t).getUTCDate()}일`;
/** 올해가 아니면 연도를 붙인다 */
const ymd = (t: number, now: number) => (kd(t).getUTCFullYear() === kd(now).getUTCFullYear() ? md(t) : `${kd(t).getUTCFullYear()}년 ${md(t)}`);
const dLeft = (t: number, now: number) => (dayNo(t) <= dayNo(now) ? '오늘' : `D-${dayNo(t) - dayNo(now)}`);

/** 서기 → RE 연도 */
const reYear = (s: string) => `RE${Number(s.slice(0, 4)) - 2000}`;

const LIVE = ['발화', '확산', '정점', '결말'];
const isLive = (a: ArcView) => LIVE.includes(a.stage);
const igniteAt = (a: ArcView) => a.schedule.find((x) => x.stage === '발화')?.at ?? Infinity;
const MOVE = { ix: '종합지수', cl: '원유', vib: '비브라늄', uno: '언옵테늄' } as const;

function useMacro(eng: EngineView): MacroView | null {
  const [v, setV] = useState<MacroView | null>(null);
  // 5분마다 새로 받는다
  const key = Math.floor(eng.snap!.now / 300_000);
  useEffect(() => {
    let alive = true;
    void eng.request({ kind: 'macro' }).then((r) => {
      if (alive && r.kind === 'macro') setV(r.view);
    });
    return () => {
      alive = false;
    };
  }, [key, eng.request]);
  return v;
}

export function Macro({ eng, id, open }: { eng: EngineView; id: string | null; open: (t: string) => void }) {
  const v = useMacro(eng);
  const arc = id && v ? v.arcs.find((a) => a.key === id) : undefined;
  return (
    <div className="hud page inst macro">
      {arc ? <Detail a={arc} eng={eng} open={open} /> : (
        <>
          <PageTop page="macro" title="매크로" sub="시장을 움직이는 큰 사건" />
          {v && <Main v={v} now={eng.snap!.now} />}
        </>
      )}
    </div>
  );
}

function Main({ v, now }: { v: MacroView; now: number }) {
  const live = v.arcs.filter(isLive).sort((a, b) => b.since - a.since);
  const soon = v.arcs.filter((a) => !isLive(a)).sort((a, b) => igniteAt(a) - igniteAt(b));
  const [all, setAll] = useKept('macro.past', false);
  const c = v.commodity;
  return (
    <>
      <div className="mc-sum">
        <Tile name="원유" value={price(c.oil)} note={`평소보다 ${pp(c.oilDev, 0)}`} t={c.oilDev} />
        <Tile name="비브라늄" value={Math.round(c.vib).toLocaleString('en-US')} note="NUD" />
        <Tile name="언옵테늄" value={Math.round(c.uno).toLocaleString('en-US')} note="NUD" />
        <Tile name="국채 10년물" value={`${v.y10.toFixed(2)}%`} note={`기준금리 ${v.rate.toFixed(2)}%`} />
        <Tile name="원자재 불안" value={c.label} note={v.nextRate ? `금리 결정 ${dLeft(v.nextRate.time, now)}` : ''} hot={c.label === '높음' || c.label === '쇼크'} />
      </div>

      <div className="in-grid">
        <section>
          <h3>지금 벌어지는 사건</h3>
          {live.length ? (
            <div className="mc-live">
              {live.map((a) => (
                <LiveCard key={a.key} a={a} now={now} />
              ))}
            </div>
          ) : (
            <>
              <p className="in-note">지금 터진 사건은 없어요. 가장 가까운 사건이에요.</p>
              {soon[0] && (
                <div className="mc-live">
                  <LiveCard a={soon[0]} now={now} />
                </div>
              )}
            </>
          )}

          <h3 className="in-sub">다가오는 사건</h3>
          <p className="in-note">시장 참여자는 모르는 날짜예요. 조짐이 시작되면 관련 소식이 먼저 나와요.</p>
          <ul className="in-list mc-soon">
            {soon.slice(live.length ? 0 : 1).map((a) => (
              <li key={a.key}>
                <a href={`#/macro/${a.key}`}>
                  <ArcIcon kind={a.kind} />
                  <span className="in-name">
                    <b>{a.name}</b>
                    <i>{a.stage === '전조' ? <em>조짐이 보여요</em> : `${ymd(a.schedule[0]?.at ?? now, now)}부터 조짐`}</i>
                    <u>{a.summary}</u>
                  </span>
                  <span className="in-val mc-day">
                    <b>{dLeft(igniteAt(a), now)}</b>
                    <em>{ymd(igniteAt(a), now)}</em>
                  </span>
                </a>
              </li>
            ))}
          </ul>

          <h3 className="in-sub">쉬는 사건</h3>
          <ul className="mc-rest">
            {v.dormant.map((d) => (
              <li key={d.name}>
                <b>
                  {d.name}
                  {d.paused && <em>휴면</em>}
                </b>
                <p>{d.hint}</p>
              </li>
            ))}
          </ul>

          <h3 className="in-sub">지나간 큰 사건</h3>
          <ul className="mc-past">
            {v.history.slice(0, all ? undefined : 5).map((h) => (
              <li key={h.title}>
                <span>{reYear(h.start)}</span>
                <div>
                  <b>{h.title}</b>
                  <p>{h.summary}</p>
                </div>
              </li>
            ))}
          </ul>
          {!all && v.history.length > 5 && (
            <button className="in-more" onClick={() => setAll(true)}>
              {v.history.length - 5}개 더 보기
            </button>
          )}
        </section>

        <aside>
          <div>
            <h3>{v.president.name} 대통령</h3>
            <p className="in-note">
              지지율 {v.president.approval.toFixed(0)}%. {v.president.mood.replace(/^[^.]*\. /, '')}
            </p>
            {v.president.pending.map((t, k) => (
              <div key={k} className="mc-pend">
                <b>{t.label}</b>
                <span>{t.detail}</span>
              </div>
            ))}
            <NewsList items={v.president.posts.slice(0, 3)} now={now} />
          </div>
          <div>
            <h3>다가오는 일정</h3>
            <EventList items={[...v.summits, ...v.upcoming].sort((a, b) => a.time - b.time)} now={now} />
          </div>
          <div>
            <h3>물가·금리 소식</h3>
            <NewsList items={v.macroNews.slice(0, 5)} now={now} />
          </div>
          <div>
            <h3>원자재 소식</h3>
            <NewsList items={c.news.slice(0, 5)} now={now} />
          </div>
        </aside>
      </div>
    </>
  );
}

function Tile({ name, value, note, t, hot }: { name: string; value: string; note: string; t?: number; hot?: boolean }) {
  return (
    <div>
      <span>{name}</span>
      <b className={hot ? 'hot' : ''}>{value}</b>
      <i className={t === undefined ? '' : tone(Math.round(t))}>{note}</i>
    </div>
  );
}

function LiveCard({ a, now }: { a: ArcView; now: number }) {
  const act = a.acts[a.acts.length - 1];
  const next = a.schedule[0];
  return (
    <a className="mc-card" href={`#/macro/${a.key}`}>
      <div className="mc-top">
        <ArcIcon kind={a.kind} size={48} />
        <span className="in-name">
          <b>{a.name}</b>
          <i>
            {a.acts[0] ? `${dayNo(now) - dayNo(a.acts[0].at) + 1}일째` : a.stage === '전조' ? '조짐이 보여요' : ''}
            {act && act.name !== a.stage && ` · ${act.name}`}
          </i>
        </span>
        <Chip stage={a.stage} />
      </div>
      <p>{a.now}</p>
      {isLive(a) && <Bar stage={a.stage} />}
      {next && (
        <div className="mc-nextline">
          <span>다음 단계 {next.stage}</span>
          <b>
            {ymd(next.at, now)} ({dLeft(next.at, now)})
          </b>
        </div>
      )}
      {a.moves.length > 0 && <Moves a={a} />}
      {a.news[0] && (
        <div className="mc-last">
          <span>{ago(a.news[0].time, now)}</span>
          {a.news[0].headline}
        </div>
      )}
    </a>
  );
}

const Chip = ({ stage }: { stage: string }) => <span className={`mc-chip${stage === '발화' || stage === '확산' || stage === '정점' ? ' hot' : ''}`}>{stage}</span>;

/** 발화 → 확산 → 정점 → 결말 가운데 어디까지 왔는지 */
function Bar({ stage }: { stage: string }) {
  const at = LIVE.indexOf(stage);
  return (
    <ol className="mc-bar" aria-label={`지금 ${stage} 단계`}>
      {LIVE.map((s, k) => (
        <li key={s} className={k < at ? 'done' : k === at ? 'on' : ''}>
          <i />
          {s}
        </li>
      ))}
    </ol>
  );
}

function Moves({ a }: { a: ArcView }) {
  return (
    <dl className="mc-moves">
      {a.moves.map((m) => (
        <div key={m.k}>
          <dt>{MOVE[m.k]}</dt>
          <dd className={tone(Number(m.pct.toFixed(1)))}>{pp(m.pct, 1)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Detail({ a, eng, open }: { a: ArcView; eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const now = snap.now;
  const [all, setAll] = useKept(`macro.news.${a.key}`, false);
  const side = (dir: 1 | -1) => a.impacts.filter((x) => x.dir === dir);
  return (
    <>
      <a className="in-back" href="#/macro">
        ‹ 매크로
      </a>
      <div className="in-id">
        <ArcIcon kind={a.kind} size={60} />
        <div>
          <h1>{a.name}</h1>
          <p>
            {isLive(a) && a.acts[0] ? `${ymd(a.acts[0].at, now)}에 시작, ${dayNo(now) - dayNo(a.acts[0].at) + 1}일째` : `${ymd(igniteAt(a), now)}에 터져요 (${dLeft(igniteAt(a), now)})`}
          </p>
        </div>
        <Chip stage={a.stage} />
      </div>
      <p className="in-about">{a.summary}</p>

      <div className="in-grid">
        <section>
          <div className="mc-nowbox">
            <span>지금</span>
            <p>{a.now}</p>
          </div>
          {a.moves.length > 0 && (
            <>
              <h3 className="in-sub">터진 뒤 변화</h3>
              <Moves a={a} />
            </>
          )}

          <h3 className="in-sub">흔들리는 종목</h3>
          {([-1, 1] as const).map((dir) =>
            side(dir).length ? (
              <div key={dir} className="in-hold mc-hit">
                <h4>{dir > 0 ? '찾는 곳이 늘어요' : '타격을 받아요'}</h4>
                {side(dir).map((x) => {
                  const q = quoteOf(snap, x.t);
                  return (
                    <button key={x.t} onClick={() => open(x.t)}>
                      <CompanyLogo ticker={x.t} size={44} />
                      <span className="in-name">
                        <b>{x.name}</b>
                        <i>{x.why}</i>
                      </span>
                      {q && (
                        <span className="in-val">
                          <b>{price(q.price)}</b>
                          <em className={tone(q.chgPct)}>{pp(q.chgPct)}</em>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : null,
          )}

          <h3 className="in-sub">관련 소식</h3>
          <NewsList items={a.news.slice(0, all ? undefined : 8)} now={now} />
          {!all && a.news.length > 8 && (
            <button className="in-more" onClick={() => setAll(true)}>
              {a.news.length - 8}개 더 보기
            </button>
          )}
        </section>

        <aside>
          <div className="mc-flow">
            <h3>흐름</h3>
            <ol>
              {a.acts.map((x, k) => (
                <li key={x.at + x.name} className={`t-${x.tone}${k === a.acts.length - 1 ? ' on' : ''}`}>
                  <span>{ymd(x.at, now)}</span>
                  <b>{x.name}</b>
                </li>
              ))}
              {!a.acts.length && (
                <li className="t-flat on">
                  <span>{ymd(Math.min(a.since, now), now)}</span>
                  <b>{a.stage}</b>
                </li>
              )}
              {a.schedule.map((x) => (
                <li key={x.stage + x.at} className="next">
                  <span>{ymd(x.at, now)}</span>
                  <b>{x.stage}</b>
                  <em>{dLeft(x.at, now)}</em>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h3>결말 갈래</h3>
            <ul className="mc-ends">
              {a.endings.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            {a.past.length > 0 && <p className="in-note">지난 결말: {a.past.map((p) => `${p.branch} (${ymd(p.time, now)})`).join(', ')}</p>}
          </div>
          <div>
            <h3>원자재</h3>
            <p className="in-note">{a.commodity}</p>
          </div>
        </aside>
      </div>
    </>
  );
}

function NewsList({ items, now }: { items: NewsItem[]; now: number }) {
  const openNews = useOpenNews();
  if (!items.length) return <p className="in-note">아직 관련 소식이 없어요.</p>;
  return (
    <ul className="mc-news">
      {items.map((n) => (
        <li key={n.id}>
          <button onClick={() => openNews(n)}>
            <b>{n.headline}</b>
            <span>{ago(n.time, now)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function EventList({ items, now }: { items: CalEvent[]; now: number }) {
  if (!items.length) return <p className="in-note">3주 안에 큰 일정이 없어요.</p>;
  return (
    <ul className="mc-cal">
      {items.slice(0, 8).map((e) => (
        <li key={e.id}>
          <div>
            <b>{e.title}</b>
            <span>
              {KIND_LABEL[e.kind]} · {md(e.time)} ({WD[kd(e.time).getUTCDay()]}) {hm(e.time)}
            </span>
          </div>
          <em className={e.importance === 3 ? 'hot' : ''}>{dLeft(e.time, now)}</em>
        </li>
      ))}
    </ul>
  );
}
