// 차트 탭 맨 아래: 투자자 평단가를 점 100개로 보여 주는 칸 (토스증권의 "투자자 ○%가 수익이에요" 구성).
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { columnRange, dotColumns, type CostBoard } from '../../engine/costBasis';
import { price } from '../format';
import type { EngineView } from '../useEngine';

const people = (n: number) => (n >= 10_000 ? `${(n / 10_000).toFixed(1)}만명` : `${n.toLocaleString('en-US')}명`);

export function CostCard({ eng, ticker }: { eng: EngineView; ticker: string }) {
  const { session } = eng.snap!;
  const [got, setGot] = useState<{ ticker: string; board: CostBoard | null } | null>(null);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    let alive = true;
    void eng.request({ kind: 'costs', ticker }).then((r) => alive && r.kind === 'costs' && setGot({ ticker, board: r.board }));
    return () => {
      alive = false;
    };
    // 정규장이 끝나 종가가 바뀔 때 새로 받는다
  }, [ticker, session, eng.request]);

  if (got?.ticker !== ticker) return null;
  const b = got.board;
  if (!b)
    return (
      <section className="ts-card">
        <h3 className="ts-h3">투자자 평단가</h3>
        <div className="ts-empty">첫 정규장이 끝나면 보여 드려요.</div>
      </section>
    );
  // 장이 닫혀 있으면 방금 끝난 정규장 종가다
  const label = session === 'closed' ? '마지막 종가' : '전일 종가';
  // 두 값의 합이 늘 100.00이 되게 한쪽만 반올림한다
  const win = Number(b.profit.toFixed(2));
  const lose = 100 - win;
  const side = (v: number) => (v < b.close ? 'up' : 'down');
  return (
    <section className="ts-card cost">
      <h3 className="ts-h3">
        투자자 {Math.max(win, lose).toFixed(2)}%가 {win >= lose ? '수익' : '손실'}이에요
      </h3>
      <p className="cb-sub">
        {label} 기준 투자자 평단가를 점으로 표시한 그래프예요.{' '}
        <button className="cb-help" onClick={() => setHelp(!help)} aria-expanded={help} aria-label="그래프 설명">
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
            <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M9.2 9.4a2.9 2.9 0 1 1 4.3 2.6c-1 .6-1.5 1.1-1.5 2.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="12" cy="17.2" r="1.3" fill="currentColor" />
          </svg>
        </button>
      </p>
      {help && <p className="cb-note">점 하나가 투자자 1%예요. 점이 왼쪽에 있을수록 싸게 산 투자자예요. 점을 누르고 있으면 평단가가 보여요. 최근 3년의 거래량과 가격으로 추정한 값이고, 정규장이 끝날 때마다 바뀌어요.</p>}
      <Dots board={b} label={label} />
      <div className="cb-ends">
        <span>
          최소 평단가<b className={`ts-num ${side(b.min)}`}>{price(b.min)}</b>
        </span>
        <span>
          최대 평단가<b className={`ts-num ${side(b.max)}`}>{price(b.max)}</b>
        </span>
      </div>
      <dl className="cb-stats">
        <div>
          <dt>총 투자자</dt>
          <dd className="ts-num">{people(b.people)}</dd>
        </div>
        <div>
          <dt>
            <i className="up" />
            수익 구간
          </dt>
          <dd className="ts-num">{win.toFixed(2)}%</dd>
        </div>
        <div>
          <dt>
            <i className="down" />
            손실 구간
          </dt>
          <dd className="ts-num">{lose.toFixed(2)}%</dd>
        </div>
      </dl>
    </section>
  );
}

function Dots({ board, label }: { board: CostBoard; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(358);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const columns = dotColumns(board.dots, board.close);
  const { cols, line } = columns;
  // 누르고 있는 칸. 손을 떼면 사라진다
  const [held, setHeld] = useState<number | null>(null);
  // 선이 점보다 바깥에 있어도 들어가게 폭을 잡고 가운데에 놓는다
  const n = Math.max(cols.length, line);
  const tall = Math.max(...cols);
  const gap = Math.min(w < 560 ? 12 : 18, (w - 8) / n);
  const r = gap * 0.31;
  const TOP = 42;
  const plot = Math.max(150, tall * gap + 24);
  const H = TOP + plot;
  const x0 = (w - n * gap) / 2;
  const lx = x0 + line * gap;
  const text = `${label} ${price(board.close)}`;
  const half = text.length * 4.6;
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const k = (e.clientX - e.currentTarget.getBoundingClientRect().left - x0) / gap - 0.5;
    // 점이 있는 칸 가운데 가장 가까운 곳
    let best = -1;
    cols.forEach((c, i) => c && (best < 0 || Math.abs(i - k) < Math.abs(best - k)) && (best = i));
    setHeld(best);
  };
  const off = () => setHeld(null);
  const on = held !== null && cols[held] ? held : null;
  const range = on === null ? null : columnRange(board, columns, on).map(price);
  const tip = range && (range[0] === range[1] ? range[0] : `${range[0]} ~ ${range[1]}`);
  const hx = x0 + ((on ?? 0) + 0.5) * gap;
  const tw = (tip?.length ?? 0) * 8.6 + 28;
  return (
    <div className="cb-plot" ref={box}>
      <svg
        width={w}
        height={H}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => held !== null && pick(e)}
        onPointerUp={off}
        onPointerCancel={off}
        onLostPointerCapture={off}
        onContextMenu={(e) => e.preventDefault()}
        className={on === null ? '' : 'held'}
        role="img" aria-label={`투자자 100명 가운데 ${board.dots.filter((d) => d < board.close).length}명이 ${label} ${price(board.close)}보다 싸게 샀어요`}>
        {on === null && (
          <text className="cb-close" x={Math.min(w - half, Math.max(half, lx))} y={18} textAnchor="middle">
            {text}
          </text>
        )}
        <line className="cb-line" x1={lx} x2={lx} y1={30} y2={H} />
        {on !== null && (
          <g className={on < line ? 'up' : 'down'}>
            <defs>
              <linearGradient id="cb-glow" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity="0" />
                <stop offset="0.5" stopColor="currentColor" stopOpacity="0.28" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <rect x={hx - gap / 2} width={gap} y={TOP + plot * 0.14} height={plot * 0.72} fill="url(#cb-glow)" />
            <line className="cb-hold" x1={hx} x2={hx} y1={32} y2={H} />
          </g>
        )}
        {cols.map((c, k) =>
          Array.from({ length: c }, (_, j) => (
            <circle key={`${k}.${j}`} className={`${k < line ? 'up' : 'down'} ${k === on ? 'on' : ''}`} cx={x0 + (k + 0.5) * gap} cy={TOP + plot / 2 + (j - (c - 1) / 2) * gap} r={r} />
          )),
        )}
        {tip && (
          <g transform={`translate(${Math.min(w - tw / 2 - 1, Math.max(tw / 2 + 1, hx))} 0)`}>
            <rect className="cb-tip" x={-tw / 2} y={1} width={tw} height={32} rx={9} />
            <text className="cb-tip-text" y={22} textAnchor="middle">
              {tip}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
