// NUX Space: 토스증권 커뮤니티처럼 카드로 보는 종목 이야기
import { useMemo, useState } from 'react';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import { boardStartOf } from '../../engine/calendar';
import type { EngineView } from '../useEngine';
import { int, pp, tone } from '../format';
import { PageTop } from './Nav';
import { PostCard } from './PostCard';
import { useArchive } from './useArchive';

type Tab = '인기' | '최신' | '토론' | '보유자' | '인증' | '질문' | '지난 베스트';
const TABS: Tab[] = ['인기', '최신', '토론', '보유자', '인증', '질문', '지난 베스트'];
const PAGE = 30;

export function NuxSpace({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const { posts, loaded } = useArchive(eng, null, 3000);
  const [tab, setTab] = useState<Tab>('인기');
  const [ticker, setTicker] = useState<string>('');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);

  // 게시판은 거래일 단위: 오늘 거래일 글만 보이고, 지난 거래일은 베스트 글만 남는다
  const boardStart = boardStartOf(snap.now);
  const today = useMemo(() => posts.filter((p) => p.time >= boardStart && !p.best), [posts, boardStart]);
  const best = useMemo(() => posts.filter((p) => p.best), [posts]);

  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    if (tab === '지난 베스트') return best.filter((p) => (!ticker || p.ticker === ticker) && (!qq || p.text.toLowerCase().includes(qq)));
    const base = today.filter(
      (p) =>
        (tab === '인기' ? true : tab === '보유자' ? p.hold !== undefined || p.proof?.kind === 'hold' : tab === '인증' ? p.tag === '인증' : tab === '질문' ? p.tag === '질문' : tab === '토론' ? p.tag === '토론' : true) &&
        (!ticker || p.ticker === ticker) &&
        (!qq || p.text.toLowerCase().includes(qq) || p.author.toLowerCase().includes(qq) || (p.ticker ?? '').toLowerCase() === qq),
    );
    // 인기: 좋아요·댓글 많은 순 (시간이 지나면 조금씩 밀림)
    if (tab === '인기') {
      const score = (p: (typeof base)[number]) => (p.up + 3 * p.comments.length) / Math.pow(1 + (snap.now - p.time) / 3600_000, 0.6);
      return [...base].sort((a, b) => score(b) - score(a));
    }
    return base;
  }, [today, best, tab, ticker, q, tab === '인기' ? Math.floor(snap.now / 60_000) : 0]);

  // 최근 1시간 글이 많은 종목 (= 지금 사람들이 몰린 종목)
  const hot = useMemo(() => {
    const since = snap.now - 3600_000;
    const cnt: Record<string, number> = {};
    for (const p of today) {
      if (p.time < since) break;
      if (p.ticker) cnt[p.ticker] = (cnt[p.ticker] ?? 0) + 1;
    }
    return Object.entries(cnt)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [today, Math.floor(snap.now / 30_000)]);
  const volTop = useMemo(() => [...snap.quotes].sort((a, b) => b.value - a.value).slice(0, 8), [snap.quotes]);
  const lastHour = today.filter((p) => p.time > snap.now - 3600_000).length;

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="nux" title="커뮤니티" sub={<>오늘 거래일 글 {int(today.length)}개 · 최근 1시간 {int(lastHour)}개</>} />

      <div className="nux-grid">
        <section className="hud-panel nux-board">
          <div className="nux-tabs">
            {TABS.map((t) => (
              <button
                key={t}
                className={tab === t ? 'on' : ''}
                onClick={() => {
                  setTab(t);
                  setShown(PAGE);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="nux-filters">
            <select value={ticker} onChange={(e) => (setTicker(e.target.value), setShown(PAGE))} aria-label="종목">
              <option value="">전체 종목</option>
              {COMPANIES.map((c) => (
                <option key={c.ticker} value={c.ticker}>
                  {c.ticker} {c.name}
                </option>
              ))}
            </select>
            <input value={q} onChange={(e) => (setQ(e.target.value), setShown(PAGE))} placeholder="종목·글·닉네임 검색" aria-label="검색" />
          </div>

          {ticker && (
            <div className="nux-cur">
              <b>{COMPANIES[TICKER_INDEX[ticker]].name}</b> <span className="mono dim">{ticker}</span>{' '}
              <span className={`mono ${tone(snap.quotes[TICKER_INDEX[ticker]].chgPct)}`}>{pp(snap.quotes[TICKER_INDEX[ticker]].chgPct)}</span>
              <button className="chip" onClick={() => open(ticker)}>
                종목 화면 →
              </button>
              <button className="chip" onClick={() => setTicker('')}>
                ✕ 전체 보기
              </button>
            </div>
          )}
          <div className="pc-list">
            {list.slice(0, shown).map((p) => (
              <PostCard key={p.id} p={p} now={snap.now} open={open} filter={(t) => (setTicker(t), setShown(PAGE))} />
            ))}
            {!list.length && <div className="empty">{!loaded ? '글을 불러오는 중…' : tab === '지난 베스트' ? '거래일이 바뀌면 지난 게시판의 베스트 글 20개가 여기 남아요.' : '조건에 맞는 글이 없어요.'}</div>}
          </div>
          {list.length > shown && (
            <button className="more" onClick={() => setShown(shown + PAGE)}>
              더 보기 ({int(list.length - shown)}개 남음)
            </button>
          )}
        </section>

        <aside className="nux-side">
          <section className="hud-panel">
            <h3>
              <b>//</b> 지금 뜨거운 종목 <span>1시간 글 수</span>
            </h3>
            <ol className="rank">
              {hot.map(([t, n], k) => {
                const qd = snap.quotes[TICKER_INDEX[t]];
                return (
                  <li key={t} onClick={() => (setTicker(t), setShown(PAGE))}>
                    <i>{k + 1}</i> <b>{t}</b> <span className="dim">{COMPANIES[TICKER_INDEX[t]].name}</span>
                    <em className={`mono ${tone(qd.chgPct)}`}>{pp(qd.chgPct)}</em>
                    <em className="mono">{n}</em>
                  </li>
                );
              })}
              {!hot.length && <li className="dim">최근 1시간 글이 없어요</li>}
            </ol>
          </section>
          <section className="hud-panel">
            <h3>
              <b>//</b> 거래대금 상위 <span>오늘</span>
            </h3>
            <ol className="rank">
              {volTop.map((qd, k) => (
                <li key={qd.ticker} onClick={() => open(qd.ticker)}>
                  <i>{k + 1}</i> <b>{qd.ticker}</b> <span className="dim">{COMPANIES[TICKER_INDEX[qd.ticker]].name}</span>
                  <em className={`mono ${tone(qd.chgPct)}`}>{pp(qd.chgPct)}</em>
                </li>
              ))}
            </ol>
          </section>
          <p className="dim small nux-note">글은 거래가 몰리는 종목·시간(뉴스, 실적, 장 시작과 마감)에 더 많이 올라와요. 보유 수익률은 글쓴이가 그 종목을 들고 있을 때만 보여요.</p>
        </aside>
      </div>
    </div>
  );
}
