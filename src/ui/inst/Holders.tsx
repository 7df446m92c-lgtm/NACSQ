// 종목정보의 기관 탭: 이 회사를 가진 기관과 지분 변화 (13F)
import type { HoldersView } from '../../engine/filings';
import { shortName } from '../../engine/data/nicknames';
import type { EngineView } from '../useEngine';
import { big } from '../format';
import { InstIcon } from './InstIcon';
import { asOf, changeText, changeTone, share, useFiling } from './InstPage';
import './inst.css';

export function Holders({ eng, ticker, name }: { eng: EngineView; ticker: string; name: string }) {
  const r = useFiling(eng, { kind: 'holders', ticker }) as { view: HoldersView | null } | null;
  const v = r?.view;
  if (!v) return <p className="dim">{r ? '아직 공시가 없어요.' : ''}</p>;
  if (!v.holders.length) return <p className="dim">상장한 뒤 첫 기관 공시가 아직 나오지 않았어요.</p>;
  const up = v.holders.filter((h) => h.change === 'new' || h.change === 'add').length;
  const down = v.holders.filter((h) => h.change === 'cut').length + v.left.length;
  const main = Math.max(...v.holders.map((h) => h.quarter));
  const mixed = v.holders.some((h) => h.quarter !== main);
  const nm = shortName(ticker, name);
  return (
    <div className="inst-in">
      <div className="ih-sum">
        <div>
          <span>기관 지분</span>
          <b className="tnum">{share(v.total)}</b>
        </div>
        <div>
          <span>늘린 기관</span>
          <b className="tnum">{up}곳</b>
        </div>
        <div>
          <span>줄인 기관</span>
          <b className="tnum">{down}곳</b>
        </div>
      </div>
      <div className="ih-bar" aria-hidden>
        <i style={{ width: `${v.total * 100}%` }} />
        {v.gov > 0 && <i className="gov" style={{ width: `${v.gov * 100}%` }} />}
      </div>
      <p className="in-note">
        {v.gov > 0 && `연합 정부가 ${share(v.gov)}를 따로 갖고 있어요. `}
        {asOf(main)}{mixed ? ' 기준이고, 아직 새로 내지 않은 기관은 지난 분기 숫자예요.' : ' 기준이에요.'} 기관 지분에는 아래에 없는 소형 기관도 들어 있어요.
      </p>
      <ul className="in-hold ih">
        {v.holders.map((h) => (
          <li key={h.key}>
            <a href={`#/inst/${h.key}`}>
              <InstIcon id={h.key} type={h.type} size={36} />
              <span className="in-name">
                <b>{h.name}</b>
                <i>
                  {h.type} · {big(h.value)}
                </i>
              </span>
              <span className="in-val tnum">
                <b>{share(h.own)}</b>
                <em className={changeTone(h.change)}>{changeText(h)}</em>
              </span>
            </a>
          </li>
        ))}
      </ul>
      {v.left.length > 0 && (
        <p className="in-note">
          다 판 곳:{' '}
          {v.left.map((x, k) => (
            <span key={x.key}>
              {k > 0 && ', '}
              <a href={`#/inst/${x.key}`}>{x.name}</a>
            </span>
          ))}
        </p>
      )}
      {v.puts.map((p) => (
        <a key={p.key} className="ih-put" href={`#/inst/${p.key}`}>
          <InstIcon id={p.key} type="공매도" size={32} />
          <span>
            <b>
              {p.name}, {nm} 풋옵션 {big(p.value)}
            </b>
            <i>주가가 내릴 때 값이 오르는 옵션이에요</i>
          </span>
          ›
        </a>
      ))}
    </div>
  );
}
