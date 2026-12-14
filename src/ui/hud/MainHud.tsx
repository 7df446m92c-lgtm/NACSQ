// 메인 화면: 홀로그램 지구를 가운데 두고 지수·시세·뉴스·커뮤니티를 HUD 패널로 둘러싼다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPANIES, SECTORS, SECTOR_LIST, TICKER_INDEX } from '../../engine/data/companies';
import { EXCHANGE, EXCHANGE_KO, INDEX_NAME, INDEX_NAME_KO } from '../../engine/data/world';
import type { Quote } from '../../engine/engine';
import type { EngineView } from '../useEngine';
import { ago, big, clock, countdown, hm, int, pp, price, tone } from '../format';
import { HoloGlobe } from './HoloGlobe';
import { SavePanel } from './SavePanel';
import { Nav } from './Nav';
import { eventsBetween } from '../../engine/events';
import { KIND_LABEL } from './NuxCalendar';

const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const SESSION_EN: Record<string, string> = { day: 'DAY MARKET', pre: 'PRE-MARKET', regular: 'REGULAR', closed: 'CLOSED', after: 'AFTER-HOURS' };

function hex(n: number, len = 6): string {
  return (n >>> 0).toString(16).toUpperCase().padStart(len, '0').slice(-len);
}

export function MainHud({ eng, open }: { eng: EngineView; open: (ticker: string) => void }) {
  const snap = eng.snap!;
  const [spark, setSpark] = useState<number[]>([]);
  const ticks = useRef(0);
  const [log, setLog] = useState<string[]>([]);
  const bootAt = useRef(Date.now());

  // 지수 5분봉 (최근 하루)
  useEffect(() => {
    let alive = true;
    const load = () =>
      eng.request({ kind: 'chart', target: 'INDEX', tf: '5m' }).then((r) => {
        if (alive && r.kind === 'chart') setSpark(r.bars.slice(-96).map((b) => b.close));
      });
    void load();
    const id = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [eng.request]);

  // 연산 로그: 실제 틱 값으로 만든다
  useEffect(() => {
    ticks.current++;
    const q = snap.quotes[ticks.current % snap.quotes.length];
    const h = Math.round(q.price * 100) ^ (snap.now / 1000);
    const lines = [
      `${hex(h, 4)} ·  >> tick #${int(ticks.current)}  ${q.ticker} ${price(q.price)}`,
      `${hex(h * 7, 4)} ·  0x${hex(h * 31, 8)}  bid ${price(q.bid)} / ask ${price(q.ask)}`,
      `${hex(h * 13, 4)} ›› idx.reduce(${snap.quotes.length}) = ${price(snap.index.level)}  OK`,
    ];
    setLog((prev) => [...prev, lines[ticks.current % 3]].slice(-7));
  }, [snap.now]);

  const ix = snap.index;
  const left = snap.sessionEnd - snap.now;
  const kst = new Date(snap.now + 9 * 3600_000);
  const dateStr = `${DOW[kst.getUTCDay()]}  /  ${kst.getUTCDate()} ${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][kst.getUTCMonth()]} ${kst.getUTCFullYear()}  ·  RE${kst.getUTCFullYear() - 2000}`;
  const sorted = useMemo(() => [...snap.quotes].sort((a, b) => b.chgPct - a.chgPct), [snap.quotes]);
  const adv = snap.quotes.filter((q) => q.chgPct > 0).length;
  const dec = snap.quotes.filter((q) => q.chgPct < 0).length;
  const keyNews = [...eng.news.filter((n) => n.category !== 'market').slice(0, 40)].sort((a, b) => b.importance - a.importance || b.time - a.time).slice(0, 5);
  const wire = eng.news.slice(0, 14);
  const chatter = eng.posts.slice(0, 5);
  const uptime = Math.floor((Date.now() - bootAt.current) / 1000);
  const totalValue = snap.quotes.reduce((s, q) => s + q.value, 0);
  const upcoming = useMemo(() => eventsBetween(snap.now, snap.now + 7 * 86400_000).filter((e) => e.importance >= 2).slice(0, 6), [Math.floor(snap.now / 60_000)]);

  return (
    <div className="hud">
      <div className="hud-bg" aria-hidden />
      <header className="hud-top">
        <div className="hud-brand" title={EXCHANGE_KO}>
          <div className="hud-logo">{EXCHANGE}</div>
          <div className="hud-online">
            <i /> ENGINE ONLINE · {SESSION_EN[snap.session] ?? snap.session.toUpperCase()}
          </div>
        </div>
        <Nav page="main" />
        <div className="hud-compass mono" aria-hidden>
          {Array.from({ length: 13 }, (_, k) => (
            <span key={k}>{String(((k - 6) * 15 + 360 + Math.round((snap.now / 1000) % 360)) % 360).padStart(3, '0')}</span>
          ))}
        </div>
        <div className="hud-clock">
          <div className="mono big-clock">{clock(snap.now).slice(-8)}</div>
          <div className="mono dim">{dateStr}</div>
        </div>
      </header>

      <div className="hud-grid">
        {/* 왼쪽 */}
        <aside className="hud-col hud-left">
          <pre className="hud-log mono" aria-hidden>
            {log.join('\n')}
          </pre>

          <section className="hud-panel">
            <h3>
              <b>//</b> INDEX LINK <span>01</span>
            </h3>
            <div className="ix-name" title={INDEX_NAME_KO}>
              {INDEX_NAME}
            </div>
            <div className={`ix-level mono ${tone(ix.chg)}`}>
              {price(ix.level)} <small>{pp(ix.chgPct)}</small>
            </div>
            <Spark values={spark} live={ix.level} prev={ix.prev} />
            <div className="ix-rows mono">
              <span>고 {price(ix.high)}</span>
              <span>저 {price(ix.low)}</span>
              <span>
                <i className="up">▲{adv}</i> <i className="down">▼{dec}</i>
              </span>
            </div>
            <div className="ix-rows mono">
              <span>
                VIB {price(snap.vib.price)} <i className={tone(snap.vib.chgPct)}>{pp(snap.vib.chgPct)}</i>
              </span>
              <span>
                UNO {price(snap.uno.price)} <i className={tone(snap.uno.chgPct)}>{pp(snap.uno.chgPct)}</i>
              </span>
            </div>
            <div className="ix-session">
              <span className={`session s-${snap.session}`}>{snap.sessionLabel}</span>
              {left > 0 && snap.session !== 'closed' && <span className="mono dim"> {countdown(left)} 남음</span>}
              <span className="dim"> · {snap.regimeLabel}</span>
              {snap.pandora.stage !== '휴면' && <span className="tag hot">판도라 {snap.pandora.stage}</span>}
              {snap.cb.level > 0 && <span className="tag warn">서킷브레이커 {snap.cb.level}단계</span>}
            </div>
          </section>

          <section className="hud-panel">
            <h3>
              <b>//</b> UPCOMING <span>
                <a href="#/cal">NUX Calendar →</a>
              </span>
            </h3>
            <ul className="upcoming">
              {upcoming.map((e) => (
                <li key={e.id} className={e.tickers.length === 1 ? 'link' : ''} onClick={() => e.tickers.length === 1 && open(e.tickers[0])}>
                  <span className="mono dim">{dayLabel(e.time, snap.now)} {hm(e.time)}</span>
                  <span className={`ev-kind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
                  <span className="hl">{e.title}</span>
                </li>
              ))}
              {!upcoming.length && <li className="dim">일주일 안에 큰 일정이 없어요</li>}
            </ul>
          </section>

          <section className="hud-panel ai">
            <h3>
              <b>◈</b> ATLAS <span>/ 뉴스 해석</span>
            </h3>
            <ol className="ai-lines">
              {keyNews.map((n, k) => {
                const t = n.tickers[0] ?? Object.keys(n.impact).find((x) => x in TICKER_INDEX);
                return (
                  <li key={n.id} onClick={() => t && open(t)} className={t ? 'link' : ''}>
                    <i>{String(k * 2 + 1).padStart(2, '0')}</i> › {n.headline}
                    <em className="dim"> {ago(n.time, snap.now)}</em>
                  </li>
                );
              })}
              {!keyNews.length && <li className="dim">주요 기사를 기다리는 중</li>}
            </ol>
          </section>
        </aside>

        {/* 가운데 */}
        <section className="hud-center">
          <div className="holo-wrap">
            <div className="holo-dial" aria-hidden>
              {Array.from({ length: 24 }, (_, k) => (
                <span key={k} style={{ transform: `rotate(${k * 15}deg) translateY(-50%)` }}>
                  <em>{String(k * 15).padStart(3, '0')}</em>
                </span>
              ))}
            </div>
            <div className="holo-ring ra" aria-hidden />
            <div className="holo-ring rb" aria-hidden />
            <div className="holo-ring rc" aria-hidden />
            <HoloGlobe quotes={snap.quotes} latest={eng.news} onPick={open} />
            <div className="holo-base" aria-hidden />
          </div>
          <div className="holo-caption mono">
            <span>NUCA MARKET FIELD</span>
            <span>
              {snap.quotes.length} NODES · 거래대금 {big(totalValue)} NUD
            </span>
          </div>
        </section>

        {/* 오른쪽 */}
        <aside className="hud-col hud-right">
          <section className="hud-panel">
            <h3>
              <b>//</b> SIGNAL SPECTRUM <span>02</span>
            </h3>
            <Spectrum quotes={snap.quotes} open={open} />
            <div className="movers">
              {[...sorted.slice(0, 3), ...sorted.slice(-3).reverse()].map((q) => (
                <button key={q.ticker} className="mover" onClick={() => open(q.ticker)}>
                  <b>{q.ticker}</b>
                  <span className={`mono ${tone(q.chgPct)}`}>{pp(q.chgPct)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="hud-panel wire">
            <h3>
              <b>//</b> LIVE WIRE <span>03</span>
            </h3>
            <ul>
              {wire.map((n) => {
                const t = n.tickers[0] ?? Object.keys(n.impact).find((x) => x in TICKER_INDEX);
                return (
                  <li key={n.id} className={`imp-${n.importance} ${t ? 'link' : ''}`} onClick={() => t && open(t)}>
                    <span className="mono dim">{hm(n.time)}</span>
                    {n.certainty === '루머' && <span className="cert rumor">루머</span>}
                    <span className="hl">{n.headline}</span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="hud-panel ai nova">
            <h3>
              <b>◈</b> NOVA <span>/ NUX Space</span>
            </h3>
            <ol className="ai-lines">
              {chatter.map((p, k) => (
                <li key={p.id} onClick={() => p.ticker && open(p.ticker)} className={p.ticker ? 'link' : ''}>
                  <i>{String(k * 2 + 2).padStart(2, '0')}</i> › <b className={p.fixed ? 'author fixed' : 'author'}>{p.author}</b> {p.text}
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      <footer className="hud-bottom mono">
        <div className="tape" aria-label="전체 시세">
          <div className="tape-inner">
            {[0, 1].map((r) =>
              snap.quotes.map((q) => (
                <button key={`${r}-${q.ticker}`} onClick={() => open(q.ticker)} tabIndex={r ? -1 : 0}>
                  <b>{q.ticker}</b> {price(q.price)} <i className={tone(q.chgPct)}>{pp(q.chgPct)}</i>
                </button>
              )),
            )}
          </div>
        </div>
        <div className="hud-stats">
          <Meter k="TICKS" v={int(ticks.current)} p={(ticks.current % 60) / 60} />
          <Meter k="ARCHIVE" v={`기사 ${int(eng.stored?.news ?? eng.news.length)} · 글 ${int(eng.stored?.posts ?? eng.posts.length)}`} p={Math.min(1, (eng.stored?.news ?? 0) / 3000)} />
          <span className="kv">
            <i>SAVED</i> {eng.memory ? '임시 시장 (저장 안 함)' : eng.savedAt ? ago(eng.savedAt, Date.now()) : '…'}
          </span>
          <span className="kv">
            <i>SESSION</i> {countdown(uptime * 1000) || '0:00'}
          </span>
        </div>
      </footer>

      <section className="board">
        <h2>
          <b>//</b> 전체 종목 <span className="dim">누르면 차트·기업 정보·뉴스·토론으로 들어가요</span>
        </h2>
        {SECTOR_LIST.map((sc) => {
          const list = snap.quotes.filter((q) => COMPANIES[TICKER_INDEX[q.ticker]].sector === sc);
          if (!list.length) return null;
          return (
            <div key={sc} className="board-sector">
              <h4>{SECTORS[sc]}</h4>
              <div className="board-grid">
                {list.map((q) => (
                  <Tile key={q.ticker} q={q} onClick={() => open(q.ticker)} />
                ))}
              </div>
            </div>
          );
        })}
        <SavePanel eng={eng} />
      </section>
    </div>
  );
}

function dayLabel(t: number, now: number): string {
  const d = Math.floor((t + 9 * 3600_000) / 86400_000) - Math.floor((now + 9 * 3600_000) / 86400_000);
  if (d === 0) return '오늘';
  if (d === 1) return '내일';
  const k = new Date(t + 9 * 3600_000);
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()}`;
}

function Tile({ q, onClick }: { q: Quote; onClick: () => void }) {
  const c = COMPANIES[TICKER_INDEX[q.ticker]];
  const heat = Math.min(1, Math.abs(q.chgPct) / 5);
  const col = q.chgPct > 0 ? `rgba(255,93,108,${0.04 + heat * 0.3})` : q.chgPct < 0 ? `rgba(76,141,255,${0.04 + heat * 0.3})` : 'rgba(120,180,255,0.05)';
  return (
    <button className="tile" onClick={onClick} style={{ background: col }}>
      <div className="tile-top">
        <b>{q.ticker}</b>
        {q.halted && <span className="tag warn">정지</span>}
      </div>
      <div className="tile-name">{c.name}</div>
      <div className="tile-px mono">
        {price(q.price)} <span className={tone(q.chgPct)}>{pp(q.chgPct)}</span>
      </div>
    </button>
  );
}

function Spark({ values, live, prev }: { values: number[]; live: number; prev: number }) {
  const v = values.length ? [...values, live] : [prev, live];
  const lo = Math.min(...v, prev);
  const hi = Math.max(...v, prev);
  const W = 260;
  const H = 54;
  const y = (x: number) => H - 4 - ((x - lo) / Math.max(1e-9, hi - lo)) * (H - 8);
  const pts = v.map((x, i) => `${(i / Math.max(1, v.length - 1)) * W},${y(x)}`).join(' ');
  const up = live >= prev;
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <line x1="0" x2={W} y1={y(prev)} y2={y(prev)} className="spark-prev" />
      <polyline points={`0,${H} ${pts} ${W},${H}`} className={`spark-fill ${up ? 'up' : 'down'}`} />
      <polyline points={pts} className={`spark-line ${up ? 'up' : 'down'}`} />
    </svg>
  );
}

function Spectrum({ quotes, open }: { quotes: Quote[]; open: (t: string) => void }) {
  const order = useMemo(() => [...quotes.keys()].sort((a, b) => SECTOR_LIST.indexOf(COMPANIES[a].sector) - SECTOR_LIST.indexOf(COMPANIES[b].sector)), [quotes.length]);
  const max = Math.max(2, ...quotes.map((q) => Math.abs(q.chgPct)));
  return (
    <div className="spectrum">
      {order.map((i) => {
        const q = quotes[i];
        const h = (Math.abs(q.chgPct) / max) * 50;
        return (
          <button key={q.ticker} className="sbar" title={`${q.ticker} ${pp(q.chgPct)}`} onClick={() => open(q.ticker)}>
            <i className={q.chgPct >= 0 ? 'up' : 'down'} style={{ height: `${Math.max(2, h)}%`, [q.chgPct >= 0 ? 'bottom' : 'top']: '50%' }} />
          </button>
        );
      })}
      <div className="spectrum-axis" />
    </div>
  );
}

function Meter({ k, v, p }: { k: string; v: string; p: number }) {
  return (
    <span className="kv meter">
      <i>{k}</i>
      <span className="meter-bar">
        <em style={{ width: `${Math.round(p * 100)}%` }} />
      </span>
      {v}
    </span>
  );
}
