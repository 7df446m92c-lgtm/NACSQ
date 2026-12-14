// NUX Space: 주식 갤러리·종목 토론방처럼 보는 커뮤니티 화면
import { useMemo, useState } from 'react';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import type { Post } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { ago, hm, int, pp, tone } from '../format';
import { Nav } from './Nav';
import { useArchive } from './useArchive';

type Tab = '전체' | '개념글' | Post['tag'];
const TABS: Tab[] = ['전체', '개념글', '잡담', '정보', '인증', '질문', '뇌피셜'];
const BEST = 15;
const PAGE = 40;

export function NuxSpace({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const { posts, loaded } = useArchive(eng, null, 2000);
  const [tab, setTab] = useState<Tab>('전체');
  const [ticker, setTicker] = useState<string>('');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return posts.filter(
      (p) =>
        (tab === '전체' || (tab === '개념글' ? p.up >= BEST : p.tag === tab)) &&
        (!ticker || p.ticker === ticker) &&
        (!qq || p.text.toLowerCase().includes(qq) || p.author.toLowerCase().includes(qq) || (p.ticker ?? '').toLowerCase() === qq),
    );
  }, [posts, tab, ticker, q]);

  // 최근 1시간 글이 많은 종목 (= 지금 사람들이 몰린 종목)
  const hot = useMemo(() => {
    const since = snap.now - 3600_000;
    const cnt: Record<string, number> = {};
    for (const p of posts) {
      if (p.time < since) break;
      if (p.ticker) cnt[p.ticker] = (cnt[p.ticker] ?? 0) + 1;
    }
    return Object.entries(cnt)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [posts, Math.floor(snap.now / 30_000)]);
  const volTop = useMemo(() => [...snap.quotes].sort((a, b) => b.value - a.value).slice(0, 8), [snap.quotes]);
  const lastHour = posts.filter((p) => p.time > snap.now - 3600_000).length;

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <header className="page-top">
        <div>
          <div className="hud-logo small-logo">NUX Space</div>
          <div className="hud-online">
            <i /> 최근 1시간 글 {int(lastHour)}개 · 보관 {int(posts.length)}개
          </div>
        </div>
        <Nav page="nux" />
      </header>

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
            <input value={q} onChange={(e) => (setQ(e.target.value), setShown(PAGE))} placeholder="글·닉네임 검색" aria-label="검색" />
          </div>

          <ul className="nux-list">
            {list.slice(0, shown).map((p) => (
              <PostRow key={p.id} p={p} now={snap.now} isOpen={openId === p.id} toggle={() => setOpenId(openId === p.id ? null : p.id)} open={open} filter={(t) => (setTicker(t), setShown(PAGE))} />
            ))}
            {!list.length && <li className="empty">{loaded ? '조건에 맞는 글이 없어요.' : '글을 불러오는 중…'}</li>}
          </ul>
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
          <p className="dim small nux-note">글은 거래가 몰리는 종목·시간(뉴스, 실적, 장 시작과 마감)에 더 많이 올라와요. 추천 {BEST}개 이상은 개념글.</p>
        </aside>
      </div>
    </div>
  );
}

function PostRow({ p, now, isOpen, toggle, open, filter }: { p: Post; now: number; isOpen: boolean; toggle: () => void; open: (t: string) => void; filter: (t: string) => void }) {
  const title = p.text.length > 46 && !isOpen ? p.text.slice(0, 46) + '…' : p.text;
  return (
    <li className={`nux-row ${isOpen ? 'open' : ''} ${p.up >= BEST ? 'best' : ''}`}>
      <div className="nux-line" onClick={toggle}>
        <span className={`ptag t-${p.tag}`}>{p.tag}</span>
        <span className="nux-title">
          {p.ticker && (
            <button
              className="chip"
              onClick={(e) => {
                e.stopPropagation();
                filter(p.ticker!);
              }}
            >
              ${p.ticker}
            </button>
          )}{' '}
          {title}
          {p.comments.length > 0 && <em className="cnt"> [{p.comments.length}]</em>}
        </span>
        <span className={p.fixed ? 'author fixed' : 'author'}>{p.author}</span>
        <span className="mono dim nux-time" title={ago(p.time, now)}>
          {now - p.time < 86400_000 ? hm(p.time) : ago(p.time, now)}
        </span>
        <span className="mono nux-up">{p.up}</span>
      </div>
      {isOpen && (
        <div className="nux-body">
          <p>{p.text}</p>
          <div className="post-foot small">
            <span className="up">추천 {p.up}</span>
            <span className="down">비추 {p.down}</span>
            <span className="dim">{ago(p.time, now)}</span>
            {p.ticker && (
              <button className="chip" onClick={() => open(p.ticker!)}>
                {p.ticker} 종목 화면 →
              </button>
            )}
          </div>
          <ul className="art-comments">
            {p.comments.map((c, k) => (
              <li key={k}>
                <div className="small">
                  <b className="author">{c.author}</b>
                </div>
                <p>{c.text}</p>
              </li>
            ))}
            {!p.comments.length && <li className="dim small">댓글이 없어요.</li>}
          </ul>
        </div>
      )}
    </li>
  );
}
