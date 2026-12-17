// 매크로 탭 (#/macro): 지금 NUCA 시장에 걸려 있는 큰 흐름.
// 세계관 사건(판도라 분쟁·클론 전쟁·와칸다 왕위 계승), 대통령 위협, 금리·지표 일정, 과거 큰 사건.
import { useEffect, useState } from 'react';
import type { MacroView } from '../../engine/macro';
import type { CalEvent } from '../../engine/events';
import type { NewsItem } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { ago, pct, price, tone } from '../format';
import { PageTop } from '../hud/Nav';
import { useOpenNews } from '../hud/NewsDetail';
import { KIND_LABEL } from '../hud/NuxCalendar';
import './macro.css';

const WD = ['일', '월', '화', '수', '목', '금', '토'];

function when(t: number): string {
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]}) ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function dateOf(t: number): string {
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`;
}

/** 서기 → RE 연도 */
const reYear = (ymd: string) => `RE${Number(ymd.slice(0, 4)) - 2000}`;

function NewsList({ items, now }: { items: NewsItem[]; now: number }) {
  const openNews = useOpenNews();
  if (!items.length) return <div className="mc-none">아직 관련 소식이 없어요</div>;
  return (
    <ul className="mc-news">
      {items.map((n) => (
        <li key={n.id}>
          <button onClick={() => openNews(n)}>
            <span className="mc-ago">{ago(n.time, now)}</span>
            <span className="mc-h">{n.headline}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Stepper({ stages, stage }: { stages: string[]; stage: string }) {
  const at = stages.indexOf(stage);
  return (
    <ol className="mc-steps">
      {stages.map((s, k) => (
        <li key={s} className={k < at ? 'done' : k === at ? 'on' : ''}>
          <i />
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

function EventRow({ e }: { e: CalEvent }) {
  return (
    <li>
      <span className="mc-when mono">{when(e.time)}</span>
      <span className={`ev-kind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
      <span className="mc-h">{e.title}</span>
      {e.importance === 3 && <span className="mc-star">★</span>}
    </li>
  );
}

export function Macro({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [v, setV] = useState<MacroView | null>(null);
  // 5분마다 새로 받는다
  const key = Math.floor(snap.now / 300_000);
  useEffect(() => {
    let alive = true;
    eng.request({ kind: 'macro' }).then((r) => {
      if (alive && r.kind === 'macro') setV(r.view);
    });
    return () => {
      alive = false;
    };
  }, [key, eng.request]);

  return (
    <div className="hud page macro">
      <div className="hud-bg" aria-hidden />
      <PageTop page="macro" title="매크로" sub="지금 시장에 걸려 있는 큰 흐름" />
      {!v && <div className="mc-none">불러오는 중…</div>}
      {v && (
        <div className="mc-doc">
          <section className="mc-strip">
            <div className="mc-stat">
              <span>기준금리</span>
              <b className="mono">{v.rate.toFixed(2)}%</b>
              <em>{v.nextRate ? `다음 결정 ${when(v.nextRate.time)}` : ''}</em>
            </div>
            <div className="mc-stat">
              <span>비브라늄 VIB</span>
              <b className="mono">{price(snap.vib.price)}</b>
              <em className={tone(snap.vib.chgPct)}>{pct(snap.vib.chgPct / 100)}</em>
            </div>
            <div className="mc-stat">
              <span>언옵테늄 UNO</span>
              <b className="mono">{price(snap.uno.price)}</b>
              <em className={tone(snap.uno.chgPct)}>{pct(snap.uno.chgPct / 100)}</em>
            </div>
            <div className="mc-stat">
              <span>스트랜드 대통령</span>
              <b>지지율 {v.president.approval.toFixed(0)}%{v.president.pending.length ? ` · 진행 중 ${v.president.pending.length}건` : ''}</b>
              <em>{v.president.mood}</em>
            </div>
          </section>

          <h2 className="mc-title">진행 중인 세계 사건</h2>
          <div className="mc-arcs">
            {v.arcs.map((a) => (
              <article key={a.key} className={`mc-arc st-${a.stage}`}>
                <header>
                  <h3>{a.name}</h3>
                  <span className="mc-stage">{a.stage}</span>
                </header>
                <p className="mc-sum">{a.summary}</p>
                <Stepper stages={a.stages} stage={a.stage} />
                <p className="mc-now">
                  <b>지금</b> {a.now}
                  {a.since !== undefined && <span className="mc-since"> · {dateOf(a.since)}부터</span>}
                </p>
                <div className="mc-imp">
                  {a.impacts.map((x) => (
                    <button key={x.t} className={`chip ${x.dir > 0 ? 'up' : 'down'}`} onClick={() => open(x.t)} title={x.why}>
                      {x.dir > 0 ? '▲' : '▼'} {x.name}
                    </button>
                  ))}
                </div>
                <div className="mc-meta">
                  <span>원자재: {a.commodity}</span>
                  <span>결말 갈래: {a.endings.join(' / ')}</span>
                  {a.past.length > 0 && <span>지난 결말: {a.past.map((p) => `${p.branch} (${dateOf(p.time)})`).join(', ')}</span>}
                </div>
                <h4>관련 소식</h4>
                <NewsList items={a.news} now={snap.now} />
              </article>
            ))}
          </div>

          <div className="mc-grid2">
            <section className="mc-card">
              <h2>스트랜드 대통령</h2>
              {v.president.pending.length ? (
                <ul className="mc-threats">
                  {v.president.pending.map((t, k) => (
                    <li key={k} className={`k-${t.kind}`}>
                      <b>{t.label}</b>
                      <span>{t.detail}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mc-none">표결·감사를 기다리는 일이 없어요</div>
              )}
              <h4>다가오는 정상회의 (3주)</h4>
              {v.summits.length ? (
                <ul className="mc-cal">
                  {v.summits.map((e) => (
                    <EventRow key={e.id} e={e} />
                  ))}
                </ul>
              ) : (
                <div className="mc-none">3주 안에 잡힌 정상회의가 없어요</div>
              )}
              <h4>최근 대통령 소식</h4>
              <NewsList items={v.president.posts} now={snap.now} />
            </section>

            <section className="mc-card">
              <h2>다가오는 일정 (3주)</h2>
              {v.upcoming.length ? (
                <ul className="mc-cal">
                  {v.upcoming.map((e) => (
                    <EventRow key={e.id} e={e} />
                  ))}
                </ul>
              ) : (
                <div className="mc-none">큰 일정이 없어요</div>
              )}
              <h4>최근 거시 지표·금리 소식</h4>
              <NewsList items={v.macroNews} now={snap.now} />
            </section>
          </div>

          <div className="mc-grid2">
            <section className="mc-card">
              <h2>아직 조용한 사건</h2>
              <ul className="mc-dormant">
                {v.dormant.map((d) => (
                  <li key={d.name}>
                    <b>{d.name}</b>
                    <span>{d.hint}</span>
                    <span className="mc-tk">
                      {d.tickers.map((t) => (
                        <button key={t} onClick={() => open(t)}>
                          {t}
                        </button>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="mc-card">
              <h2>지나간 큰 사건</h2>
              <ul className="mc-past">
                {v.history.map((h) => (
                  <li key={h.title}>
                    <span className={`mc-grade g-${h.grade}`}>{h.grade}</span>
                    <span className="mc-when mono">{reYear(h.start)}</span>
                    <div>
                      <b>{h.title}</b>
                      <span>{h.summary}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
