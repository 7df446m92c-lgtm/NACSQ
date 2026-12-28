// NUX Space: 토스증권 커뮤니티처럼 카드로 보는 종목 이야기
import { useMemo } from 'react';
import { ALL_COMPANIES, ALL_INDEX, COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import { listingOf, upcomingListings } from '../../engine/listings';
import { boardStartOf } from '../../engine/calendar';
import { COMMODITIES, commodityOf, commodityQuote, openCommodity } from '../commodity';
import { commentsBy, likesBy } from '../../engine/community';
import type { EngineView } from '../useEngine';
import { int, pp, tone } from '../format';
import { useKept } from '../kept';
import { PageTop } from './Nav';
import { PostCard } from './PostCard';
import { useArchive } from './useArchive';

type Tab = '인기' | '최신' | '토론' | '보유자' | '인증' | '질문' | '지난 베스트';
const TABS: Tab[] = ['인기', '최신', '토론', '보유자', '인증', '질문', '지난 베스트'];
const PAGE = 30;

export function NuxSpace({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const { posts, news, loaded } = useArchive(eng, null, 3000);
  const newsOf = useMemo(() => new Map(news.map((n) => [n.id, n])), [news]);
  const [tab, setTab] = useKept<Tab>('nux.tab', '인기');
  const [ticker, setTicker] = useKept<string>('nux.ticker', '');
  const [q, setQ] = useKept('nux.q', '');
  const [shown, setShown] = useKept('nux.shown', PAGE);

  // 원자재와 상장을 앞둔 회사는 글에 티커가 붙지 않으므로 글 내용으로 찾는다
  const cm = commodityOf(ticker);
  const soon = upcomingListings(snap.now).filter((l) => !(l.company.ticker in TICKER_INDEX));
  const about = (p: { ticker?: string; text: string }) => {
    if (!ticker || p.ticker === ticker) return true;
    if (cm) return cm.talk.test(p.text);
    const l = ticker in TICKER_INDEX ? undefined : listingOf(ticker);
    return !!l && [l.company.ticker, l.nick, l.company.name].some((x) => p.text.includes(x));
  };
  const curQ = cm ? commodityQuote(snap, cm.key) : snap.quotes[TICKER_INDEX[ticker]];

  // 게시판은 거래일 단위: 오늘 거래일 글만 보이고, 지난 거래일은 베스트 글만 남는다
  const boardStart = boardStartOf(snap.now);
  const today = useMemo(() => posts.filter((p) => p.time >= boardStart && !p.best), [posts, boardStart]);
  const best = useMemo(() => posts.filter((p) => p.best), [posts]);

  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    if (tab === '지난 베스트') return best.filter((p) => about(p) && (!qq || p.text.toLowerCase().includes(qq)));
    const base = today.filter(
      (p) =>
        (tab === '인기' ? true : tab === '보유자' ? p.hold !== undefined || p.proof?.kind === 'hold' : tab === '인증' ? p.tag === '인증' : tab === '질문' ? p.tag === '질문' : tab === '토론' ? p.tag === '토론' : true) &&
        about(p) &&
        (!qq || p.text.toLowerCase().includes(qq) || p.author.toLowerCase().includes(qq) || (p.ticker ?? '').toLowerCase() === qq),
    );
    // 인기: 좋아요·댓글 많은 순 (시간이 지나면 조금씩 밀림)
    if (tab === '인기') {
      const score = (p: (typeof base)[number]) => (likesBy(p, snap.now) + 3 * commentsBy(p, snap.now).length) / Math.pow(1 + (snap.now - p.time) / 3600_000, 0.6);
      return [...base].sort((a, b) => score(b) - score(a));
    }
    return base;
  }, [today, best, tab, ticker, q, tab === '인기' ? Math.floor(snap.now / 60_000) : 0]);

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
            <select value={ticker} onChange={(e) => (setTicker(e.target.value), setShown(PAGE))} aria-label="종목·원자재">
              <option value="">전체</option>
              {COMPANIES.map((c) => (
                <option key={c.ticker} value={c.ticker}>
                  {c.ticker} {c.name}
                </option>
              ))}
              {soon.length > 0 && (
                <optgroup label="상장 예정">
                  {soon.map((l) => (
                    <option key={l.company.ticker} value={l.company.ticker}>
                      {l.company.ticker} {l.company.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="원자재">
                {COMMODITIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.key} {c.name}
                  </option>
                ))}
              </optgroup>
            </select>
            <input value={q} onChange={(e) => (setQ(e.target.value), setShown(PAGE))} placeholder="종목·글·닉네임 검색" aria-label="검색" />
          </div>

          {ticker && (
            <div className="nux-cur">
              <b>{cm?.name ?? ALL_COMPANIES[ALL_INDEX[ticker]].name}</b> <span className="mono dim">{ticker}</span>{' '}
              {curQ ? <span className={`mono ${tone(curQ.chgPct)}`}>{pp(curQ.chgPct)}</span> : <span className="dim">상장 예정</span>}
              <button className="chip" onClick={() => (cm ? openCommodity(cm.key) : open(ticker))}>
                {cm ? '차트 →' : curQ ? '종목 화면 →' : '상장 정보 →'}
              </button>
              <button className="chip" onClick={() => setTicker('')}>
                ✕ 전체 보기
              </button>
            </div>
          )}
          <div className="pc-list">
            {list.slice(0, shown).map((p) => (
              <PostCard key={p.id} p={p} now={snap.now} news={p.news && newsOf.get(p.news.id)} open={open} filter={(t) => (setTicker(t), setShown(PAGE))} />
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
              거래대금 상위 <span>오늘</span>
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
          <p className="dim small nux-note">글은 메인 화면의 실시간 이슈와 요즘 장 분위기를 따라 올라와요. 보유 수익률은 글쓴이가 그 종목을 들고 있을 때만 보여요.</p>
        </aside>
      </div>
    </div>
  );
}
