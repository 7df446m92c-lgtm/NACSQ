// 종목정보 실적 탭 맨 위: 가장 최근 발표를 예상과 나란히 보여 준다. 발표 기사가 나오는 순간 같이 바뀌고,
// 어닝콜이 진행되는 동안에는 연간 전망과 질의응답 결과가 이어서 붙는다.
import { EARN_STYLE } from '../../engine/data/earningsStyle';
import { REVEAL_LABEL, earningsPlan, signedPct } from '../../engine/earningsCall';
import { amount, change, epsText, guideLines, opMargin, outcomeTags, quarterKo, returnLines } from '../../engine/earningsReport';
import type { CalEvent } from '../../engine/events';
import type { NewsItem } from '../../engine/types';
import { hm, pp, tone } from '../format';

const HOUR = 3600_000;

export function EarnLatest({ n, ev, seed, now, open }: { n: NewsItem; ev: CalEvent; seed: number; now: number; open: () => void }) {
  const rep = n.report!;
  const { cur, yoy, cons } = rep;
  const p = earningsPlan(seed, ev, rep.tilt);
  const fresh = now - n.time < 24 * HOUR;
  const unit = Math.max(Math.abs(cons.eps), 0.01);
  const rows: { k: string; v: string; est: string; d: number; prev: string }[] = [
    { k: 'EPS', v: epsText(cur.eps), est: epsText(cons.eps), d: ((cur.eps - cons.eps) / unit) * 100, prev: epsText(yoy.eps) },
    { k: '매출', v: amount(cur.rev), est: amount(cons.rev), d: change(cur.rev, cons.rev), prev: amount(yoy.rev) },
    { k: cur.op < 0 ? '영업손익' : '영업이익', v: amount(cur.op), est: amount(cons.op), d: ((cur.op - cons.op) / Math.max(1, Math.abs(cons.op))) * 100, prev: amount(yoy.op) },
    { k: '영업이익률', v: `${opMargin(cur).toFixed(1)}%`, est: `${opMargin(cons).toFixed(1)}%`, d: NaN, prev: `${opMargin(yoy).toFixed(1)}%` },
  ];
  const guide = guideLines(rep);
  const ret = returnLines(rep);
  const tags = outcomeTags(rep);
  const call: string[] = [];
  if (now >= p.guideAt) call.push(p.annual ? `연간 매출 전망 ${Math.abs(p.annualPct)}% ${p.annual > 0 ? '상향' : '하향'}` : '연간 매출 전망 유지');
  if (now >= p.qaAt && p.reveal) call.push(REVEAL_LABEL[p.reveal]);
  const live = now >= p.callStart && now < p.callEnd;
  const steps = [
    { at: ev.time, k: '실적 발표', a: p.A1 },
    { at: p.guideAt, k: '연간 전망', a: p.A2g },
    { at: p.qaAt, k: '질의응답', a: p.A2q },
  ];
  return (
    <section className="si-latest">
      <header>
        <b>{quarterKo(rep.q)} 실적</b>
        {fresh && <span className="si-new">새 발표</span>}
        <span className="dim small">{hm(n.time)} 발표</span>
        <button className="si-more" onClick={open}>
          기사 보기
        </button>
      </header>
      <table>
        <thead>
          <tr>
            <th />
            <th>발표</th>
            <th>예상</th>
            <th>전년 동기</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.k}>
              <th>{r.k}</th>
              <td>
                <b>{r.v.replace(' NUD', '')}</b>
                {Number.isFinite(r.d) && <em className={tone(r.d)}>{pp(r.d, 1)}</em>}
              </td>
              <td className="dim">{r.est.replace(' NUD', '')}</td>
              <td className="dim">{r.prev.replace(' NUD', '')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {tags.length > 0 && (
        <p className="si-tags">
          {tags.map((x) => (
            <span key={x}>{x}</span>
          ))}
        </p>
      )}
      <dl>
        <dt>다음 분기 가이던스</dt>
        <dd>{guide.length ? guide.map((x) => <div key={x}>{x}</div>) : '분기 가이던스를 내지 않는 회사예요'}</dd>
        <dt>주주환원</dt>
        <dd>{ret.length ? ret.map((x) => <div key={x}>{x}</div>) : EARN_STYLE[rep.t].stage === 'loss' ? '적자 기간이라 없어요' : '이번 분기에는 없어요'}</dd>
        <dt>
          어닝콜 {live && <span className="ec-live">● LIVE</span>}
        </dt>
        <dd>{call.length ? call.map((x) => <div key={x}>{x}</div>) : live ? '경영진 발표 중이에요' : `${hm(p.callStart)} 시작 예정`}</dd>
      </dl>
      <ol className="si-steps">
        {steps.map((s) => (
          <li key={s.k} className={now >= s.at ? '' : 'wait'}>
            <span className="dim small">{s.k}</span>
            {now >= s.at ? <b className={tone(s.a)}>{signedPct(s.a)}</b> : <i className="dim">{hm(s.at)}</i>}
          </li>
        ))}
      </ol>
    </section>
  );
}
