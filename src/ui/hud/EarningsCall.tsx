// 어닝콜 원문: 지금 시각까지 나온 줄만 보여 줘서 콜이 실시간으로 진행된다.
// 위에는 발표 → 연간 전망 → 질의응답 세 단계의 주가 반응을 나온 것까지만 쌓아 보여 준다.
import { Fragment, useMemo } from 'react';
import { earningsCallScript } from '../../engine/earningsScript';
import type { EarnReport } from '../../engine/types';
import { earningsPlan, signedPct, SCENARIO_LABEL } from '../../engine/earningsCall';
import type { CalEvent } from '../../engine/events';
import { hm, tone } from '../format';

export function EarningsCall({ ev, seed, now, report }: { ev: CalEvent; seed: number; now: number; report: EarnReport }) {
  const plan = useMemo(() => earningsPlan(seed, ev, report.tilt), [seed, ev, report]);
  const lines = useMemo(() => earningsCallScript(seed, ev, report), [seed, ev, report]);
  const shown = lines.filter((l) => l.at <= now);
  const live = now >= plan.callStart && now < plan.callEnd;
  const done = now >= plan.callEnd;
  const steps: { at: number; label: string; A: number }[] = [
    { at: ev.time, label: `실적·가이던스 발표 (${ev.timing === 'AMC' ? '시간외' : '장 전'})`, A: plan.A1 },
    { at: plan.guideAt, label: '콜 연간 전망', A: plan.A2g },
    { at: plan.qaAt, label: '질의응답', A: plan.A2q },
  ];
  let acc = 0;
  return (
    <section className="ec">
      <h4>
        어닝콜 전문 {live ? <span className="ec-live">● LIVE</span> : done ? <span className="dim small">종료</span> : <span className="dim small">{hm(plan.callStart)} 시작 예정</span>}
      </h4>
      <ol className="ec-steps small">
        {steps.map((s, k) => {
          const on = now >= s.at;
          if (on) acc += s.A;
          return (
            <li key={k} className={on ? '' : 'wait'}>
              <span className="mono dim">{hm(s.at)}</span>
              <span>{s.label}</span>
              {on ? (
                <b className={`mono ${tone(s.A)}`}>
                  {signedPct(s.A)} <i className="dim">→ 누적 {signedPct(acc)}</i>
                </b>
              ) : (
                <i className="dim">대기</i>
              )}
            </li>
          );
        })}
      </ol>
      {done && <p className="small dim">콜 결과: {SCENARIO_LABEL[plan.scenario]}. 실제 주가는 시장 흐름과 섞여 조금 다르게 움직여요.</p>}
      {shown.length === 0 ? (
        <p className="dim small">콜이 시작되면 여기에 대화가 실시간으로 올라와요.</p>
      ) : (
        <div className="ec-lines">
          {shown.map((l, k) => (
            <Fragment key={k}>
            {l.part !== shown[k - 1]?.part && <h5 className="ec-part">{l.part === 'talk' ? '경영진 발표' : '질의응답'}</h5>}
            <div className={`ec-line k-${l.kind}`}>
              <div className="ec-who small">
                <b>{l.who}</b> <span className="dim">{l.role}</span> <span className="mono dim">{hm(l.at)}</span>
              </div>
              <p>{l.text}</p>
            </div>
            </Fragment>
          ))}
          {live && <div className="ec-typing dim small">콜 진행 중…</div>}
        </div>
      )}
    </section>
  );
}
