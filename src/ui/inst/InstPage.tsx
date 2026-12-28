// 기관 공시 (#/inst, #/inst/기관): 분기마다 공개되는 13F 보유 종목. 자료는 src/engine/filings.ts가 만든다.
import { useEffect, useState } from 'react';
import { ALL_COMPANIES, ALL_INDEX, TICKER_INDEX } from '../../engine/data/companies';
import { quarterEnd, quarterName, type Change, type FilingBoard, type HoldingLine, type InstRow, type InstView, type Quarter } from '../../engine/filings';
import type { Request } from '../../worker/protocol';
import type { EngineView } from '../useEngine';
import { CompanyLogo } from '../components/CompanyLogo';
import { big, int, pct, tone } from '../format';
import { useKept } from '../kept';
import { PageTop } from '../hud/Nav';
import { InstIcon } from './InstIcon';
import './inst.css';

const KST = 9 * 3600_000;
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const day = (t: number) => {
  const d = new Date(t + KST);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WD[d.getUTCDay()]})`;
};
const time = (t: number) => {
  const d = new Date(t + KST);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};
export const asOf = (q: Quarter) => {
  const e = quarterEnd(q);
  return `${e.y}년 ${e.m}월 ${e.d}일`;
};
const nm = (t: string) => ALL_COMPANIES[ALL_INDEX[t]].name;
export const share = (v: number) => `${(v * 100).toFixed(v < 0.001 ? 3 : v < 0.01 ? 2 : 1)}%`;
export const CHANGE: Record<Change, string> = { new: '새로 삼', add: '늘림', cut: '줄임', same: '그대로' };
export const changeText = (h: { change: Change; shares: number; prevShares: number }) => (h.change === 'add' || h.change === 'cut' ? pct(h.shares / h.prevShares - 1, 1) : CHANGE[h.change]);
export const changeTone = (c: Change) => (c === 'new' || c === 'add' ? 'up' : c === 'cut' ? 'down' : 'flat');

/** 공시는 자주 바뀌지 않으므로 1분에 한 번만 다시 묻는다 */
export function useFiling<K extends 'filings' | 'inst' | 'holders'>(eng: EngineView, body: Extract<Request, { kind: K }>) {
  const minute = Math.floor(eng.snap!.now / 60_000);
  const id = JSON.stringify(body);
  const [got, setGot] = useState<{ id: string; r: unknown } | null>(null);
  useEffect(() => {
    let alive = true;
    void eng.request(body as never).then((r) => alive && setGot({ id, r }));
    return () => {
      alive = false;
    };
  }, [id, minute, eng.request]);
  return got?.id === id ? got.r : null;
}

export function InstPage({ eng, id, open }: { eng: EngineView; id: string | null; open: (t: string) => void }) {
  return id ? <Detail key={id} eng={eng} id={id} open={open} /> : <List eng={eng} open={open} />;
}

type Filter = 'all' | 'fund' | 'corp';
const FILTERS: { k: Filter; label: string }[] = [
  { k: 'all', label: '전체' },
  { k: 'fund', label: '기관' },
  { k: 'corp', label: '상장사' },
];

function List({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const r = useFiling(eng, { kind: 'filings' }) as { board: FilingBoard } | null;
  const [f, setF] = useKept<Filter>('inst.filter', 'all');
  const b = r?.board;
  if (!b) return <div className="hud page inst"><PageTop page="inst" title="기관 공시" sub="큰손들이 분기마다 공개하는 보유 종목" /></div>;
  const rows = b.rows.filter((x) => f === 'all' || (x.type === '상장사') === (f === 'corp'));
  const net = b.moves.map((m) => ({ ...m, net: m.up - m.down }));
  const up = net.filter((m) => m.net > 0).sort((x, y) => y.net - x.net || y.up - x.up).slice(0, 5);
  const down = net.filter((m) => m.net < 0).sort((x, y) => x.net - y.net || y.down - x.down).slice(0, 5);
  return (
    <div className="hud page inst">
      <PageTop page="inst" title="기관 공시" sub="큰손들이 분기마다 공개하는 보유 종목" />
      <div className="in-grid">
        <section>
          <div className="in-head">
            <div className="rank-tabs" role="group" aria-label="제출자 종류">
              {FILTERS.map((x) => (
                <button key={x.k} className={f === x.k ? 'on' : ''} aria-pressed={f === x.k} onClick={() => setF(x.k)}>
                  {x.label}
                </button>
              ))}
            </div>
            <span>{asOf(b.quarter)} 기준</span>
          </div>
          <ul className="in-list">
            {rows.map((x) => (
              <Row key={x.key} x={x} main={b.quarter} />
            ))}
          </ul>
        </section>
        <aside>
          <Next b={b} now={eng.snap!.now} />
          <Moves title="기관이 많이 늘린 종목" list={up.map((m) => ({ t: m.ticker, a: m.up, b: m.down }))} open={open} />
          <Moves title="기관이 많이 줄인 종목" list={down.map((m) => ({ t: m.ticker, a: m.up, b: m.down }))} open={open} />
          <section className="in-help">
            <h3>13F 공시란?</h3>
            <p>NACSQ 주식을 1억 NUD 이상 굴리는 기관과 회사는 분기 말에 가진 종목을 45일 안에 NSEC에 신고해요.</p>
            <p>공개될 때는 이미 지난 정보예요. 공매도와 선물은 나오지 않고, 자기 돈만 굴리는 개인은 신고하지 않아요.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

const sizeOf = (x: InstRow) => x.value || x.optionValue;

function Row({ x, main }: { x: InstRow; main: Quarter }) {
  const g = x.value && x.prevValue ? x.value / x.prevValue - 1 : 0;
  return (
    <li>
      <a href={`#/inst/${x.key}`}>
        <InstIcon id={x.key} type={x.type} />
        <span className="in-name">
          <b>{x.name}</b>
          <i>
            {x.type} · {x.count ? `${x.count}종목` : `풋옵션 ${x.top.length}종목`}
            {x.quarter !== main && ` · ${quarterName(x.quarter)}`}
          </i>
        </span>
        <span className="in-top" aria-label={`많이 가진 종목 ${x.top.map(nm).join(', ')}`}>
          {x.top.map((t) => (
            <CompanyLogo key={t} ticker={t} size={26} />
          ))}
        </span>
        <span className="in-val tnum">
          <b>{big(sizeOf(x))}</b>
          <em className={x.value ? tone(g) : 'flat'}>{x.value ? pct(g, 1) : '풋옵션'}</em>
        </span>
      </a>
    </li>
  );
}

function Next({ b, now }: { b: FilingBoard; now: number }) {
  const n = b.next;
  const left = Math.floor((n.deadline + KST) / 86400_000) - Math.floor((now + KST) / 86400_000);
  return (
    <section className="in-next">
      <span>{quarterName(n.quarter)} 공시 마감</span>
      <strong>{left > 0 ? `${left}일 남았어요` : '오늘 마감이에요'}</strong>
      <p>
        {day(n.deadline)} {time(n.deadline)}까지{n.filed > 0 && ` · ${n.total}곳 중 ${n.filed}곳이 냈어요`}
      </p>
    </section>
  );
}

function Moves({ title, list, open }: { title: string; list: { t: string; a: number; b: number }[]; open: (t: string) => void }) {
  if (!list.length) return null;
  return (
    <section>
      <h3>{title}</h3>
      <ul className="in-moves">
        {list.map((m) => (
          <li key={m.t}>
            <button onClick={() => open(m.t)}>
              <CompanyLogo ticker={m.t} size={32} />
              <b>{nm(m.t)}</b>
              <span className="tnum">
                <em className="up">늘림 {m.a}</em>
                <em className="down">줄임 {m.b}</em>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Detail({ eng, id, open }: { eng: EngineView; id: string; open: (t: string) => void }) {
  const r = useFiling(eng, { kind: 'inst', key: id }) as { view: InstView | null } | null;
  const [all, setAll] = useState(false);
  const v = r?.view;
  const back = (
    <a className="in-back" href="#/inst">
      ‹ 기관 공시
    </a>
  );
  if (!v) return <div className="hud page inst">{back}{r && <p className="in-empty">찾는 기관이 없어요.</p>}</div>;
  const x = v.row;
  const g = x.value && x.prevValue ? x.value / x.prevValue - 1 : 0;
  const count = (c: Change) => v.holdings.filter((h) => h.change === c).length;
  const list = all ? v.holdings : v.holdings.slice(0, 12);
  const peak = Math.max(...v.past.map((p) => p.value));
  const calls = v.options.some((o) => o.side === 'call');
  return (
    <div className="hud page inst">
      {back}
      <header className="in-id">
        <InstIcon id={x.key} type={x.type} size={56} />
        <div>
          <h1>{x.name}</h1>
          <p>
            {x.type}
            {x.type === '상장사' && <button onClick={() => open(x.key)}>종목 화면 보기</button>}
          </p>
        </div>
      </header>
      <p className="in-about">{x.about}</p>
      <div className="in-grid">
        <section>
          {v.holdings.length > 0 && (
            <>
              <div className="in-head">
                <h3>보유 종목 {v.holdings.length}개</h3>
                <span>{asOf(x.quarter)} 기준</span>
              </div>
              <ul className="in-hold">
                {list.map((h) => (
                  <Hold key={h.ticker} h={h} open={open} />
                ))}
              </ul>
              {v.holdings.length > 12 && (
                <button className="in-more" onClick={() => setAll(!all)}>
                  {all ? '접기' : `${v.holdings.length - 12}개 더 보기`}
                </button>
              )}
            </>
          )}
          {v.sold.length > 0 && (
            <>
              <h3 className="in-sub">다 판 종목</h3>
              <ul className="in-moves">
                {v.sold.map((s) => (
                  <li key={s.ticker}>
                    <button onClick={() => open(s.ticker)}>
                      <CompanyLogo ticker={s.ticker} size={32} />
                      <b>{nm(s.ticker)}</b>
                      <span className="tnum">지난 분기 {big(s.prevValue)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {v.options.length > 0 && (
            <>
              <h3 className="in-sub">옵션</h3>
              <p className="in-note">{calls ? '콜은 오를 때, 풋은 내릴 때 값이 올라요. 금액은 옵션이 걸린 주식의 평가액이에요.' : '풋은 주가가 내릴 때 값이 올라요. 금액은 옵션이 걸린 주식의 평가액이에요.'}</p>
              <ul className="in-moves">
                {v.options.map((o) => (
                  <li key={o.ticker + o.side}>
                    <button onClick={() => open(o.ticker)}>
                      <CompanyLogo ticker={o.ticker} size={32} />
                      <b>
                        {nm(o.ticker)} <em className={o.side === 'call' ? 'up' : 'down'}>{o.side === 'call' ? '콜' : '풋'}</em>
                      </b>
                      <span className="tnum">{big(o.value)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <aside>
          <section className="in-next">
            <span>{x.value ? '주식 평가액' : '풋옵션 규모'}</span>
            <strong className="tnum">{big(sizeOf(x))} NUD</strong>
            {x.value > 0 && x.prevValue > 0 && (
              <p>
                지난 분기보다 <em className={`tnum ${tone(g)}`}>{pct(g, 1)}</em>
              </p>
            )}
          </section>
          <section>
            <h3>분기별 규모</h3>
            <ol className="in-bars">
              {v.past.map((p) => (
                <li key={p.quarter} className={p.quarter === x.quarter ? 'on' : ''}>
                  <span className="tnum">{big(p.value)}</span>
                  <i style={{ height: `${Math.max(2, (p.value / peak) * 88)}px` }} />
                  <b>
                    {String(Math.floor(p.quarter / 4)).slice(2)}년
                    <br />
                    {(p.quarter % 4) + 1}분기
                  </b>
                </li>
              ))}
            </ol>
          </section>
          <section>
            <h3>이번 공시</h3>
            <dl className="in-facts">
              <div>
                <dt>제출</dt>
                <dd>
                  {day(x.filed)} {time(x.filed)}
                </dd>
              </div>
              <div>
                <dt>기준일</dt>
                <dd>{asOf(x.quarter)}</dd>
              </div>
              {v.holdings.length > 0 && (
                <>
                  <div>
                    <dt>새로 산 종목</dt>
                    <dd className="tnum">{count('new')}개</dd>
                  </div>
                  <div>
                    <dt>늘린 종목</dt>
                    <dd className="tnum">{count('add')}개</dd>
                  </div>
                  <div>
                    <dt>줄인 종목</dt>
                    <dd className="tnum">{count('cut')}개</dd>
                  </div>
                  <div>
                    <dt>다 판 종목</dt>
                    <dd className="tnum">{v.sold.length}개</dd>
                  </div>
                </>
              )}
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Hold({ h, open }: { h: HoldingLine; open: (t: string) => void }) {
  return (
    <li>
      <button onClick={() => open(h.ticker)} disabled={!(h.ticker in TICKER_INDEX)}>
        <CompanyLogo ticker={h.ticker} size={40} />
        <span className="in-name">
          <b>{nm(h.ticker)}</b>
          <i className="tnum">
            <u>{int(h.shares)}주 · </u>회사 지분 {share(h.own)}
          </i>
        </span>
        <span className="in-w">
          <i style={{ width: `${Math.max(2, h.weight * 100)}%` }} />
          <b className="tnum">{(h.weight * 100).toFixed(1)}%</b>
        </span>
        <span className="in-val tnum">
          <b>{big(h.value)}</b>
          <em className={changeTone(h.change)}>{changeText(h)}</em>
        </span>
      </button>
    </li>
  );
}
