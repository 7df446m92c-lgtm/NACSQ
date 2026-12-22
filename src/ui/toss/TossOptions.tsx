// 종목 화면 '옵션' 탭 (보기 전용, 거래 없음). 토스증권 톤: 한 줄 결론 → 큰 숫자 → 쉬운 그림 → 자세한 표.
// 콜은 빨강, 풋은 파랑. 정보 구성은 언유주얼 웨일스 종목 화면을 참고했다.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { OptExpiryView, OptStrike, OptionBoard } from '../../engine/optionBoard';
import type { EngineView } from '../useEngine';
import { big, hm, int, price, tone } from '../format';
import './options.css';

const pc = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
const spc = (v: number, d = 1) => `${v > 0 ? '+' : ''}${pc(v, d)}`;
const strike = (k: number) => (Number.isInteger(k) ? int(k) : k.toFixed(1));
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const smd = (d: string) => `${Number(d.slice(5, 7))}.${d.slice(8)}`;
const cnt = (v: number) => (v >= 10000 ? big(v) : int(v));
const sbig = (v: number) => `${v > 0 ? '+' : ''}${big(v)}`;

/** 막대 길이: 숫자가 들어갈 자리(--num)를 뺀 폭에 비례한다 */
const bar = (f: number) => `calc((100% - var(--num)) * ${Math.abs(f).toFixed(4)})`;

type Row = Pick<OptStrike, 'k' | 'co' | 'po' | 'cv' | 'pv' | 'cd' | 'pd' | 'gex'>;

/** 여러 만기를 같은 간격 행사가로 합친다 */
function mergeStrikes(list: OptExpiryView[]): Row[] {
  const gap = (e: OptExpiryView) => (e.strikes.length > 1 ? e.strikes[1].k - e.strikes[0].k : 1);
  const step = Math.max(...list.map(gap));
  const out = new Map<number, Row>();
  for (const e of list)
    for (const s of e.strikes) {
      const k = Math.round(s.k / step) * step;
      const r = out.get(k) ?? { k, co: 0, po: 0, cv: 0, pv: 0, cd: 0, pd: 0, gex: 0 };
      r.co += s.co;
      r.po += s.po;
      r.cv += s.cv;
      r.pv += s.pv;
      r.cd += s.cd;
      r.pd += s.pd;
      r.gex += s.gex;
      out.set(k, r);
    }
  return [...out.values()].sort((a, b) => a.k - b.k);
}

/** 현재가 근처 n줄 (위아래 같은 수) */
function around(rows: Row[], spot: number, n: number): Row[] {
  let c = rows.findIndex((r) => r.k >= spot);
  if (c < 0) c = rows.length;
  const from = Math.max(0, Math.min(c - n, rows.length - 2 * n));
  return rows.slice(from, from + 2 * n);
}

const top = (rows: Row[], f: (r: Row) => number) => rows.reduce<Row | null>((a, r) => (f(r) > 0 && (!a || f(r) > f(a)) ? r : a), null);

export function TossOptions({ ticker, request }: { ticker: string; request: EngineView['request'] }) {
  const [board, setBoard] = useState<OptionBoard | null>(null);
  const [none, setNone] = useState(false);
  const [exp, setExp] = useState('all');

  useEffect(() => {
    let alive = true;
    setBoard(null);
    setExp('all');
    const load = () =>
      request({ kind: 'options', ticker }).then((r) => {
        if (!alive || r.kind !== 'options') return;
        setBoard(r.board);
        setNone(!r.board);
      });
    void load();
    const id = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [ticker, request]);

  if (!board || board.ticker !== ticker) return <div className="ts-empty">{none ? '아직 옵션 정보가 없어요.' : '옵션 정보를 불러오는 중…'}</div>;
  return <Board b={board} exp={board.expiries.some((e) => e.d === exp) ? exp : 'all'} setExp={setExp} />;
}

function Board({ b, exp, setExp }: { b: OptionBoard; exp: string; setExp: (d: string) => void }) {
  const picked = exp === 'all' ? b.expiries : b.expiries.filter((e) => e.d === exp);
  const rows = useMemo(() => mergeStrikes(picked), [b, exp]);
  const when = b.live ? '오늘' : `지난 정규장(${md(b.day)})`;
  return (
    <>
      <Summary b={b} when={when} />
      <div className="op-exps" role="group" aria-label="만기 고르기">
        <button className={exp === 'all' ? 'on' : ''} aria-pressed={exp === 'all'} onClick={() => setExp('all')}>
          모든 만기
        </button>
        {b.expiries.map((e) => (
          <button key={e.d} className={exp === e.d ? 'on' : ''} aria-pressed={exp === e.d} onClick={() => setExp(e.d)}>
            {md(e.d)}
            {e.monthly && <small>월물</small>}
            {e.earn && <small className="earn">실적</small>}
          </button>
        ))}
      </div>
      <Strikes b={b} rows={rows} picked={picked} exp={exp} />
      <TimeFlow b={b} when={when} />
      <Prints b={b} />
      <Gamma b={b} rows={rows} exp={exp} />
      <Vol b={b} />
      <Chain b={b} e={exp === 'all' ? b.expiries[0] : picked[0]} />
      <History b={b} />
      <Words />
    </>
  );
}

/* ── 한눈에 ── */
function Summary({ b, when }: { b: OptionBoard; when: string }) {
  const total = b.cv + b.pv;
  const share = total ? b.cv / total : 0.5;
  const near = b.expiries[0];
  const title = !total ? '아직 옵션 거래가 없어요' : share >= 0.65 ? '콜옵션에 거래가 몰렸어요' : share >= 0.53 ? '콜옵션 거래가 더 많아요' : share > 0.47 ? '콜과 풋이 비슷해요' : share > 0.35 ? '풋옵션 거래가 더 많아요' : '풋옵션에 거래가 몰렸어요';
  return (
    <section className="op-sum">
      <p className="ts-sub">{when} 옵션 거래</p>
      <h3>{title}</h3>
      {total > 0 && (
        <>
          <div className="op-split" aria-hidden="true">
            <i className="call" style={{ flexGrow: share }} />
            <i className="put" style={{ flexGrow: 1 - share }} />
          </div>
          <div className="op-split-num ts-num">
            <span>
              <i className="dot call" />콜 <b>{pc(share, 0)}</b> <span className="ts-sub">{cnt(b.cv)}계약</span>
            </span>
            <span>
              <span className="ts-sub">{cnt(b.pv)}계약</span> 풋 <b>{pc(1 - share, 0)}</b>
              <i className="dot put" />
            </span>
          </div>
        </>
      )}
      <dl className="op-stats">
        <Stat k="거래량" v={total ? `평소의 ${b.volX.toFixed(1)}배` : '—'} s="같은 시간대 평소와 비교" />
        <Stat k="풋/콜 비율" v={b.cv ? (b.pv / b.cv).toFixed(2) : '—'} s={`미결제약정 기준 ${(b.poi / Math.max(1, b.coi)).toFixed(2)}`} />
        <Stat k="내재변동성" v={pc(b.iv)} s={`최근 1년 중 ${b.ivRank < 33 ? '낮은' : b.ivRank < 67 ? '중간' : '높은'} 편 (${Math.round(b.ivRank)}/100)`} />
        {near && <Stat k={`${md(near.d)}까지 예상 변동`} v={`±${pc(near.move)}`} s={`${price(b.spot * (1 - near.move))} ~ ${price(b.spot * (1 + near.move))}`} />}
      </dl>
    </section>
  );
}

const Stat = ({ k, v, s }: { k: string; v: ReactNode; s: string }) => (
  <div>
    <dt>{k}</dt>
    <dd className="ts-num">{v}</dd>
    <span className="ts-sub ts-num">{s}</span>
  </div>
);

const Legend = ({ call = '콜', put = '풋' }) => (
  <span className="op-legend">
    <i className="dot put" />
    {put}
    <i className="dot call" />
    {call}
  </span>
);

/* ── 어느 가격대에 많이 있나 ── */
function Strikes({ b, rows, picked, exp }: { b: OptionBoard; rows: Row[]; picked: OptExpiryView[]; exp: string }) {
  const [mode, setMode] = useState<'oi' | 'vol' | 'chg'>('oi');
  const call = (r: Row) => (mode === 'oi' ? r.co : mode === 'vol' ? r.cv : r.cd);
  const put = (r: Row) => (mode === 'oi' ? r.po : mode === 'vol' ? r.pv : r.pd);
  const list = around(rows, b.spot, 10);
  const max = Math.max(1, ...list.flatMap((r) => [Math.abs(call(r)), Math.abs(put(r))]));
  const cw = top(rows, (r) => r.co);
  const pw = top(rows, (r) => r.po);
  const desc = [...list].reverse();
  const cut = desc.findIndex((r) => r.k < b.spot);
  const pain = exp === 'all' ? b.expiries[0] : picked[0];
  const fmt = (v: number) => (mode === 'chg' && v > 0 ? `+${cnt(v)}` : cnt(v));
  return (
    <section className="ts-card">
      <h3 className="ts-h3">
        어느 가격대에 많이 있나요?
        <Legend />
      </h3>
      <p className="op-lead">
        {cw && (
          <>
            콜은 <b className="ts-num">{strike(cw.k)}</b>
          </>
        )}
        {pw && (
          <>
            , 풋은 <b className="ts-num">{strike(pw.k)}</b>에 가장 많이 쌓여 있어요.
          </>
        )}
      </p>
      <div className="ts-seg">
        {(
          [
            ['oi', '미결제약정'],
            ['vol', '거래량'],
            ['chg', '하루 증감'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k} onClick={() => setMode(k)}>
            {l}
          </button>
        ))}
      </div>
      <div className="op-ladder">
        {desc.map((r, n) => (
          <div key={r.k}>
            {n === cut && <Now spot={b.spot} />}
            <div className="op-row" title={`${strike(r.k)} · 콜 ${int(call(r))} · 풋 ${int(put(r))}계약`}>
              <span className="op-q put">
                <b className="ts-num">{fmt(put(r))}</b>
                <i className={put(r) < 0 ? 'neg' : ''} style={{ width: bar(put(r) / max) }} />
              </span>
              <span className={`op-k ts-num ${r === cw || r === pw ? 'wall' : ''}`}>{strike(r.k)}</span>
              <span className="op-q call">
                <i className={call(r) < 0 ? 'neg' : ''} style={{ width: bar(call(r) / max) }} />
                <b className="ts-num">{fmt(call(r))}</b>
              </span>
            </div>
          </div>
        ))}
        {cut < 0 && <Now spot={b.spot} />}
      </div>
      <dl className="ts-kv op-kv">
        <dt>콜이 가장 많은 가격</dt>
        <dd className="ts-num">{cw ? `${strike(cw.k)} (${spc(cw.k / b.spot - 1)})` : '—'}</dd>
        <dt>풋이 가장 많은 가격</dt>
        <dd className="ts-num">{pw ? `${strike(pw.k)} (${spc(pw.k / b.spot - 1)})` : '—'}</dd>
        {pain && (
          <>
            <dt>맥스페인 ({md(pain.d)})</dt>
            <dd className="ts-num">
              {strike(pain.maxPain)} ({spc(pain.maxPain / b.spot - 1)})
            </dd>
          </>
        )}
        <dt>미결제약정</dt>
        <dd className="ts-num">{cnt(picked.reduce((a, e) => a + e.coi + e.poi, 0))}계약</dd>
      </dl>
      <p className="op-foot ts-sub">미결제약정은 하루에 한 번, 다음 거래일이 시작될 때 바뀌어요.</p>
    </section>
  );
}

const Now = ({ spot }: { spot: number }) => (
  <div className="op-now">
    <span className="ts-num">현재가 {price(spot)}</span>
  </div>
);

/* ── 시간대별 거래와 주가: 위는 주가, 아래는 콜(위)·풋(아래) 거래량. 시간축을 같이 쓴다 ── */
function TimeFlow({ b, when }: { b: OptionBoard; when: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const n = Math.round((b.close - b.open) / 600_000);
  const x = (t: number) => ((t - b.open) / (b.close - b.open)) * w;
  const pts = b.tape.filter((p) => p.px != null);
  const lo = Math.min(...pts.map((p) => p.px!));
  const hi = Math.max(...pts.map((p) => p.px!));
  const PH = 110;
  const MID = 212;
  const VH = 62;
  const H = MID + VH + 26;
  const y = (p: number) => 14 + (hi > lo ? (hi - p) / (hi - lo) : 0.5) * PH;
  const vmax = Math.max(1, ...b.tape.flatMap((p) => [p.cv, p.pv]));
  const bw = Math.max(2, w / n - 2);
  const c = b.crowd;
  const h = hover != null ? b.tape[hover] : null;
  const ticks: number[] = [];
  for (let t = b.open + 30 * 60_000; t < b.close; t += (w < 480 ? 2 : 1) * 3600_000) ticks.push(t);
  const first = pts[0]?.px;
  return (
    <section className="ts-card">
      <h3 className="ts-h3">
        언제 거래가 몰렸나요?
        <Legend />
      </h3>
      <p className="op-lead">
        {!b.tape.length ? (
          '정규장이 열리면 시간대별 거래를 보여 드려요.'
        ) : c ? (
          <>
            {hm(c.from)}~{hm(c.to)}에 {c.call ? '콜' : '풋'} 거래가 평소의 <b>{c.x.toFixed(1)}배</b>로 몰렸어요. 그동안 주가는 <b className={`ts-num ${tone(c.during)}`}>{spc(c.during)}</b>
            {c.after != null && (
              <>
                , 다음 30분에는 <b className={`ts-num ${tone(c.after)}`}>{spc(c.after)}</b>
              </>
            )}{' '}
            움직였어요.
          </>
        ) : (
          `${when}은 유난히 몰린 시간대가 없었어요.`
        )}
      </p>
      <div className="op-time-head ts-num" aria-live="off">
        {h ? (
          <>
            <b>
              {hm(h.t)}~{hm(h.t + 600_000)}
            </b>
            {h.px != null && <span>주가 {price(h.px)}</span>}
            <span>
              <i className="dot call" />콜 {int(h.cv)}
            </span>
            <span>
              <i className="dot put" />풋 {int(h.pv)}
            </span>
          </>
        ) : (
          <span className="ts-sub">위는 주가, 아래는 10분마다 거래된 계약 수예요.</span>
        )}
      </div>
      <div ref={box} className="op-time">
        <svg
          width={w}
          height={H}
          role="img"
          aria-label="시간대별 주가와 콜·풋 옵션 거래량"
          onPointerMove={(e) => {
            const k = Math.floor(((e.clientX - e.currentTarget.getBoundingClientRect().left) / w) * n);
            setHover(k >= 0 && k < b.tape.length ? k : null);
          }}
          onPointerLeave={() => setHover(null)}
        >
          {c && <rect className="op-crowd" x={x(c.from)} width={x(c.to) - x(c.from)} y={6} height={MID + VH - 6} rx={6} />}
          {pts.length > 1 && <path className={`op-px ${tone(pts[pts.length - 1].px! - first!)}`} d={pts.map((p, k) => `${k ? 'L' : 'M'}${(x(p.t) + w / n / 2).toFixed(1)} ${y(p.px!).toFixed(1)}`).join('')} />}
          <line className="op-base" x1={0} x2={w} y1={MID} y2={MID} />
          {b.tape.map((p, k) => {
            const u = (p.cv / vmax) * VH;
            const d = (p.pv / vmax) * VH;
            return (
              <g key={p.t} opacity={hover == null || hover === k ? 1 : 0.4}>
                <rect className="call" x={x(p.t) + 1} width={bw} y={MID - 1 - u} height={u} rx={Math.min(3, bw / 2, u / 2)} />
                <rect className="put" x={x(p.t) + 1} width={bw} y={MID + 1} height={d} rx={Math.min(3, bw / 2, d / 2)} />
              </g>
            );
          })}
          {h && <line className="op-cross" x1={x(h.t) + w / n / 2} x2={x(h.t) + w / n / 2} y1={6} y2={MID + VH} />}
          {h?.px != null && <circle className="op-dot" cx={x(h.t) + w / n / 2} cy={y(h.px)} r={4.5} />}
          {ticks.map((t) => (
            <text key={t} x={x(t)} y={H - 4} textAnchor="middle">
              {hm(t)}
            </text>
          ))}
        </svg>
      </div>
      <dl className="ts-kv op-kv">
        <dt>콜 순매수 금액</dt>
        <dd className={`ts-num ${tone(b.cp)}`}>{sbig(b.cp)}</dd>
        <dt>풋 순매수 금액</dt>
        <dd className={`ts-num ${tone(b.pp)}`}>{sbig(b.pp)}</dd>
      </dl>
      <p className="op-foot ts-sub">콜을 산 사람이 많으면 콜을 판 딜러가 주식을 사서 주가를 밀어 올릴 수 있어요. 새로운 소식이 없던 쏠림은 며칠 안에 되돌아가는 일이 많아요.</p>
    </section>
  );
}

/* ── 큰 거래 ── */
function Prints({ b }: { b: OptionBoard }) {
  const [more, setMore] = useState(false);
  const [side, setSide] = useState<'all' | 'call' | 'put'>('all');
  const list = b.prints.filter((p) => side === 'all' || p.call === (side === 'call'));
  const day = (t: number) => {
    const d = new Date(t + 9 * 3600_000);
    return `${d.getUTCMonth() + 1}.${String(d.getUTCDate()).padStart(2, '0')} ${hm(t)}`;
  };
  return (
    <section className="ts-card">
      <h3 className="ts-h3">큰 거래</h3>
      <div className="ts-seg">
        {(
          [
            ['all', '전체'],
            ['call', '콜'],
            ['put', '풋'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={side === k ? 'on' : ''} aria-pressed={side === k} onClick={() => setSide(k)}>
            {l}
          </button>
        ))}
      </div>
      <ul className="op-prints">
        {list.slice(0, more ? 40 : 6).map((p, n) => (
          <li key={`${p.t}-${n}`}>
            <span className={`op-tag ${p.call ? 'call' : 'put'}`}>{p.call ? '콜' : '풋'}</span>
            <div className="op-pm">
              <b className="ts-num">
                {strike(p.k)} {p.buy ? '매수' : '매도'}
              </b>
              <span className="ts-sub ts-num">
                {day(p.t)} · {md(p.d)} 만기 · {p.kind === 'sweep' ? '빠른 분할 체결' : '한 번에 체결'}
              </span>
            </div>
            <div className="op-pr ts-num">
              <b>{big(p.q * p.px * 100)}</b>
              <span className="ts-sub">
                {int(p.q)}계약{p.q > p.oi && <em> · 새 포지션</em>}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {!list.length && <div className="ts-empty">아직 눈에 띄는 큰 거래가 없어요.</div>}
      {list.length > 6 && (
        <button className="op-more" onClick={() => setMore(!more)}>
          {more ? '접기' : `${list.length}건 모두 보기`}
        </button>
      )}
    </section>
  );
}

/* ── 딜러 감마 ── */
function Gamma({ b, rows, exp }: { b: OptionBoard; rows: Row[]; exp: string }) {
  const list = around(rows, b.spot, 8);
  const max = Math.max(1, ...list.map((r) => Math.abs(r.gex)));
  const short = b.gex < 0;
  const weak = Math.abs(b.z) < 0.3;
  const desc = [...list].reverse();
  const cut = desc.findIndex((r) => r.k < b.spot);
  return (
    <section className="ts-card">
      <h3 className="ts-h3">옵션이 주가를 흔들까요?</h3>
      <p className="op-lead">
        {weak ? '지금은 옵션 때문에 생기는 힘이 약해요.' : short ? '움직임이 커지기 쉬운 상태예요. 오르면 딜러가 더 사고, 내리면 더 팔아야 해요.' : '움직임이 작아지기 쉬운 상태예요. 오르면 딜러가 팔고, 내리면 사들여요.'}
      </p>
      <dl className="op-stats two">
        <Stat k="딜러 감마 (GEX)" v={sbig(b.gex)} s={`모든 만기 · 주가가 1% 움직일 때 ${short ? '같은' : '반대'} 방향으로 거래`} />
        <Stat k="방향이 바뀌는 가격" v={b.flip ? price(b.flip) : '가까이 없음'} s={b.flip ? `현재가보다 ${spc(b.flip / b.spot - 1)}` : '현재가 위아래 15% 안'} />
      </dl>
      <div className="op-gex">
        <div className="op-gex-head ts-sub">
          <span>움직임을 키움</span>
          <span>행사가{exp === 'all' ? '' : ` · ${md(exp)}`}</span>
          <span>움직임을 줄임</span>
        </div>
        {desc.map((r, n) => (
          <div key={r.k}>
            {n === cut && <Now spot={b.spot} />}
            <div className="op-row slim" title={`${strike(r.k)} · ${sbig(r.gex)}`}>
              <span className="op-q put">
                {r.gex < 0 && <b className="ts-num">{sbig(r.gex)}</b>}
                <i className="neg-g" style={{ width: bar(Math.min(0, r.gex) / max) }} />
              </span>
              <span className="op-k ts-num">{strike(r.k)}</span>
              <span className="op-q call">
                <i className="pos-g" style={{ width: bar(Math.max(0, r.gex) / max) }} />
                {r.gex > 0 && <b className="ts-num">{sbig(r.gex)}</b>}
              </span>
            </div>
          </div>
        ))}
        {cut < 0 && <Now spot={b.spot} />}
      </div>
    </section>
  );
}

/* ── 변동성과 만기별 예상 ── */
function Vol({ b }: { b: OptionBoard }) {
  const rich = b.iv - b.hv;
  return (
    <section className="ts-card">
      <h3 className="ts-h3">얼마나 움직일 것 같나요?</h3>
      <p className="op-lead">
        옵션 가격에 담긴 변동성은 {pc(b.iv)}, 최근 한 달 실제 변동성은 {pc(b.hv)}예요. {Math.abs(rich) < 0.02 ? '둘이 비슷해요.' : rich > 0 ? '옵션이 비싼 편이에요.' : '옵션이 싼 편이에요.'}
      </p>
      <div className="op-rank">
        <div className="op-rank-bar">
          <i style={{ left: `${b.ivRank}%` }} />
        </div>
        <div className="ts-rnum ts-num">
          <span>1년 중 가장 낮음</span>
          <span>가장 높음</span>
        </div>
      </div>
      <div className="op-scroll">
        <table className="ts-table op-exp-table">
          <thead>
            <tr>
              <th>만기</th>
              <th>예상 변동</th>
              <th>내재변동성</th>
              <th>맥스페인</th>
              <th>풋/콜</th>
              <th>미결제약정</th>
            </tr>
          </thead>
          <tbody>
            {b.expiries.map((e) => (
              <tr key={e.d}>
                <td>
                  {md(e.d)}
                  {e.earn && <em className="op-earn">실적</em>}
                </td>
                <td className="ts-num">±{pc(e.move)}</td>
                <td className="ts-num">{pc(e.iv)}</td>
                <td className="ts-num">{strike(e.maxPain)}</td>
                <td className="ts-num">{(e.poi / Math.max(1, e.coi)).toFixed(2)}</td>
                <td className="ts-num">{cnt(e.coi + e.poi)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {b.earn > 0 && (
        <p className="op-foot ts-sub">
          다음 실적 발표 때 옵션 시장은 하루 ±{pc(b.earnMove)} 안팎을 예상해요. 발표가 끝나면 내재변동성은 빠르게 내려가요.
        </p>
      )}
    </section>
  );
}

/* ── 옵션 시세표 ── */
function Chain({ b, e }: { b: OptionBoard; e?: OptExpiryView }) {
  const [all, setAll] = useState(false);
  if (!e) return null;
  const c = Math.max(0, e.strikes.findIndex((s) => s.k >= b.spot));
  const list = all ? e.strikes : e.strikes.slice(Math.max(0, c - 5), c + 5);
  return (
    <section className="ts-card">
      <h3 className="ts-h3">
        {md(e.d)} 만기 시세표 <button onClick={() => setAll(!all)}>{all ? '접기' : '모든 행사가'}</button>
      </h3>
      <div className="op-scroll">
        <table className="ts-table op-chain">
          <thead>
            <tr className="op-side">
              <th colSpan={3}>
                <i className="dot call" />콜 (살 권리)
              </th>
              <th />
              <th colSpan={3}>
                <i className="dot put" />풋 (팔 권리)
              </th>
            </tr>
            <tr>
              <th>미결제</th>
              <th>거래량</th>
              <th>가격</th>
              <th className="mid">행사가</th>
              <th>가격</th>
              <th>거래량</th>
              <th>미결제</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.k}>
                <td className={`ts-num ${s.k < b.spot ? 'itm-c' : ''}`}>{cnt(s.co)}</td>
                <td className={`ts-num ${s.k < b.spot ? 'itm-c' : ''}`}>{cnt(s.cv)}</td>
                <td className={`ts-num ${s.k < b.spot ? 'itm-c' : ''}`}>{price(s.cp)}</td>
                <td className="ts-num mid">
                  <b>{strike(s.k)}</b>
                  <small className="ts-sub">{pc(s.iv, 0)}</small>
                </td>
                <td className={`ts-num ${s.k > b.spot ? 'itm-p' : ''}`}>{price(s.pp)}</td>
                <td className={`ts-num ${s.k > b.spot ? 'itm-p' : ''}`}>{cnt(s.pv)}</td>
                <td className={`ts-num ${s.k > b.spot ? 'itm-p' : ''}`}>{cnt(s.po)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="op-foot ts-sub">색이 깔린 칸은 지금 행사하면 이익인 옵션이에요. 행사가 아래 작은 숫자는 내재변동성이에요. 정보만 볼 수 있고 거래는 할 수 없어요.</p>
    </section>
  );
}

/* ── 일별 ── */
function History({ b }: { b: OptionBoard }) {
  const list = [...b.hist].reverse().slice(0, 10);
  if (!list.length) return null;
  return (
    <section className="ts-card">
      <h3 className="ts-h3">일별 옵션 거래</h3>
      <div className="op-scroll">
        <table className="ts-table">
          <thead>
            <tr>
              <th>일자</th>
              <th>콜 거래량</th>
              <th>풋 거래량</th>
              <th>풋/콜</th>
              <th>미결제약정</th>
              <th>내재변동성</th>
            </tr>
          </thead>
          <tbody>
            {list.map((h) => (
              <tr key={h.d}>
                <td className="ts-num ts-sub">{smd(h.d)}</td>
                <td className="ts-num">{cnt(h.cv)}</td>
                <td className="ts-num">{cnt(h.pv)}</td>
                <td className="ts-num">{h.cv ? (h.pv / h.cv).toFixed(2) : '—'}</td>
                <td className="ts-num">{cnt(h.coi + h.poi)}</td>
                <td className="ts-num">{pc(h.iv)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const WORDS: [string, string][] = [
  ['콜옵션 · 풋옵션', '콜은 정해진 가격에 살 권리, 풋은 팔 권리예요. 콜은 오를 때, 풋은 내릴 때 값이 올라요.'],
  ['행사가 · 만기', '행사가는 사고팔기로 정한 가격, 만기는 권리가 끝나는 날이에요. 한 계약은 100주예요.'],
  ['미결제약정', '아직 정리되지 않고 남아 있는 계약 수예요. 많이 쌓인 가격대는 만기가 가까울수록 주가가 신경 쓰는 자리가 돼요.'],
  ['풋/콜 비율', '풋을 콜로 나눈 값이에요. 1보다 크면 하락에 대비하는 거래가 더 많다는 뜻이에요.'],
  ['내재변동성', '옵션 가격에 담긴 앞으로의 예상 변동성(1년 기준)이에요. 실적 발표 전에 오르고 발표 뒤에 내려가요.'],
  ['맥스페인', '만기 때 옵션을 산 사람들이 받는 돈이 가장 적어지는 가격이에요.'],
  ['딜러 감마', '옵션을 받아 준 딜러가 손실을 막으려고 주식을 사고파는 힘이에요. 마이너스면 주가 움직임이 커지고, 플러스면 작아져요.'],
];

function Words() {
  return (
    <section className="ts-card">
      <h3 className="ts-h3">옵션 용어</h3>
      {WORDS.map(([k, v]) => (
        <details key={k} className="op-word">
          <summary>{k}</summary>
          <p>{v}</p>
        </details>
      ))}
    </section>
  );
}
