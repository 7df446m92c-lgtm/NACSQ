// 매크로 탭 (#/macro): 지금 NUCA 시장에 걸려 있는 큰 흐름.
// 세계관 사건(판도라 분쟁·클론 전쟁·와칸다 왕위 계승), 대통령 위협, 금리·지표 일정, 과거 큰 사건.
// 금리·원자재 시세는 지수·선물 화면(#/ix)에서 본다.
import { useEffect, useState } from 'react';
import type { MacroView } from '../../engine/macro';
import type { CalEvent } from '../../engine/events';
import type { NewsItem } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { ago } from '../format';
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

function dLeft(t: number, now: number): string {
  const d = Math.ceil((t - now) / 86400_000);
  return d <= 0 ? '곧' : `D-${d}`;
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
                <ol className="mc-sched">
                  {a.schedule.map((x, k) => (
                    <li key={k} className={k === 0 ? 'next' : ''}>
                      <span className="mc-sched-st">{x.stage}</span>
                      <span className="mono">{dateOf(x.at)}</span>
                      {k === 0 && <em>{dLeft(x.at, snap.now)}</em>}
                    </li>
                  ))}
                </ol>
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

          <section className="mc-card mc-cm">
            <h2>
              원자재와 증시 변동성 <span className={`mc-stage s-${v.commodity.label}`}>스트레스 {v.commodity.label}</span>
            </h2>
            <div className="mc-cm-row mono">
              <span>원유 {v.commodity.oil.toFixed(2)} NUD ({v.commodity.oilDev >= 0 ? '+' : ''}{v.commodity.oilDev.toFixed(0)}% 평소 대비)</span>
              <span>VIB {Math.round(v.commodity.vib).toLocaleString('en-US')}</span>
              <span>UNO {Math.round(v.commodity.uno).toLocaleString('en-US')}</span>
            </div>
            <ul className="mc-threats">
              <li>
                <b>원가·대체</b>
                <span>원유가 오르면 에너지 업종과 아크 원자로·마황 전력·CHOOH2 연료 쪽 수요가 늘고, 우주 발사·도시 인프라·군 병참은 연료비 부담이 커진다.</span>
              </li>
              <li>
                <b>물가·금리</b>
                <span>원유 충격은 물가 기대를 거쳐 국채 금리를 움직이고, 금리는 성장주 할인율이 된다.</span>
              </li>
              <li>
                <b>불안</b>
                <span>산유 도시연합 감산·증산 경쟁, 남부 항로 피격, 마황로 정지, 와칸다 쿼터, 판도라 사태처럼 큰 충격이 나오면 며칠 동안 시장 전체와 원자재 업종의 출렁임이 커진다.</span>
              </li>
            </ul>
            <h4>최근 원자재 소식</h4>
            <NewsList items={v.commodity.news} now={snap.now} />
          </section>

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
