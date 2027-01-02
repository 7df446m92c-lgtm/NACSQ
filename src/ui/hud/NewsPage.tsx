// 뉴스 탭 (#/news): 보관한 모든 기사를 날짜별로. 시장에 영향이 큰 기사(주요·속보)는 따로 모아 본다.
import { useEffect, useMemo, useState } from 'react';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import type { NewsPage as Page, NewsQuery } from '../../engine/engine';
import { isMajorNews } from '../../engine/newsLevel';
import type { NewsItem } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { ago, hm, int, pp, tone } from '../format';
import { upcomingListings } from '../../engine/listings';
import { COMMODITIES, commodityOf, commodityQuote, openCommodity } from '../commodity';
import { shortName } from '../../engine/data/nicknames';
import { useKept } from '../kept';
import { PageTop } from './Nav';
import { CAT, useOpenNews } from './NewsDetail';

type Level = NonNullable<NewsQuery['level']>;
const LEVELS: { k: Level; label: string; hint: string }[] = [
  { k: 'major', label: '주요 뉴스', hint: '시장에 영향이 큰 기사' },
  { k: 'breaking', label: '속보', hint: '가장 중요한 기사만' },
  { k: 'all', label: '전체', hint: '시황·루머까지 모두' },
];
const CATS: (NewsItem['category'] | '')[] = ['', 'company', 'sector', 'commodity', 'macro', 'politics', 'society', 'arc', 'market'];
const PAGE = 60;
const WD = ['일', '월', '화', '수', '목', '금', '토'];

function dayKey(t: number): string {
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}
function dayLabel(t: number, now: number): string {
  const d = new Date(t + 9 * 3600_000);
  const label = `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WD[d.getUTCDay()]})`;
  if (dayKey(t) === dayKey(now)) return `오늘 · ${label}`;
  if (dayKey(t) === dayKey(now - 86400_000)) return `어제 · ${label}`;
  return d.getUTCFullYear() === new Date(now + 9 * 3600_000).getUTCFullYear() ? label : `${d.getUTCFullYear()}년 ${label}`;
}

/** 기사에서 영향이 큰 종목·원자재 (최대 n개) */
function topImpacts(n: NewsItem, k = 3): [string, number][] {
  return Object.entries(n.impact)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, k);
}

function useNewsPage(eng: EngineView, query: NewsQuery, deps: unknown): Page | null {
  const [page, setPage] = useState<Page | null>(null);
  const key = JSON.stringify(query);
  useEffect(() => {
    let alive = true;
    eng.request({ kind: 'news', query }).then((r) => {
      if (alive && r.kind === 'news') setPage(r.page);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, deps, eng.request]);
  return page;
}

/** 검색어가 종목(티커·회사 이름·약칭)을 가리키면 그 티커. 여러 회사에 걸리면 null */
export function tickerFromQuery(q: string, now: number): string | null {
  const s = q.trim();
  if (!s) return null;
  const up = s.toUpperCase();
  if (up in TICKER_INDEX) return up;
  const norm = (x: string) => x.replace(/\s+/g, '').toLowerCase();
  const k = norm(s);
  if (k.length < 2) return null;
  const exact = COMPANIES.filter((c) => norm(c.name) === k || norm(shortName(c.ticker, c.name)) === k);
  if (exact.length === 1) return exact[0].ticker;
  const part = COMPANIES.filter((c) => norm(c.name).includes(k) || norm(shortName(c.ticker, c.name)).includes(k) || c.ticker.toLowerCase().startsWith(k));
  if (part.length) return part.length === 1 ? part[0].ticker : null;
  // 원자재(원유·비브라늄·언옵테늄)와 상장을 앞둔 회사
  const cm = COMMODITIES.find((c) => norm(c.name) === k || c.key.toLowerCase() === k);
  if (cm) return cm.key;
  const soon = upcomingListings(now).filter((l) => [l.company.ticker, l.company.name, l.nick, ...l.aliases].some((x) => norm(x) === k));
  return soon.length === 1 ? soon[0].company.ticker : null;
}

export function NewsPage({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const openNews = useOpenNews();
  const [level, setLevel] = useKept<Level>('news.level', 'major');
  const [cat, setCat] = useKept<NewsItem['category'] | ''>('news.cat', '');
  const [q, setQ] = useKept('news.q', '');
  // 검색칸에 티커나 종목 이름을 넣으면 그 종목 기사만, 아니면 제목·본문 검색
  const ticker = tickerFromQuery(q, snap.now) ?? '';
  const cur = commodityOf(ticker);
  const curQ = cur ? commodityQuote(snap, cur.key) : snap.quotes[TICKER_INDEX[ticker]];
  const [limit, setLimit] = useKept('news.limit', PAGE);
  // 새 기사가 들어오면 다시 불러온다
  const latest = eng.news[0]?.id ?? '';
  const page = useNewsPage(eng, { level, category: cat || null, ticker: ticker || null, q: ticker ? '' : q, limit }, latest);
  const week = useNewsPage(eng, { level: 'major', since: snap.now - 7 * 86400_000, sort: 'impact', limit: 8 }, latest);
  const reset = () => setLimit(PAGE);

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: NewsItem[] }[] = [];
    for (const n of page?.items ?? []) {
      const k = dayKey(n.time);
      if (!out.length || out[out.length - 1].key !== k) out.push({ key: k, label: dayLabel(n.time, snap.now), items: [] });
      out[out.length - 1].items.push(n);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, Math.floor(snap.now / 60_000)]);

  const sinceLabel = page?.since ? dayLabel(page.since, snap.now).replace(/^(오늘|어제) · /, '') : null;

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="news" title="뉴스" sub={<>보관 중 기사 {int(page?.stored ?? eng.news.length)}건{sinceLabel ? ` · ${sinceLabel}부터` : ''} · 지난 기사도 모두 남아요</>} />

      <div className="nux-grid">
        <section className="hud-panel nw-board">
          <div className="nux-tabs">
            {LEVELS.map((l) => (
              <button key={l.k} className={level === l.k ? 'on' : ''} title={l.hint} onClick={() => (setLevel(l.k), reset())}>
                {l.label}
              </button>
            ))}
          </div>
          <div className="nw-cats">
            {CATS.map((c) => (
              <button key={c || 'all'} className={cat === c ? 'on' : ''} onClick={() => (setCat(c), reset())}>
                {c ? CAT[c] : '전체'}
              </button>
            ))}
          </div>
          <div className="nux-filters">
            <input value={q} onChange={(e) => (setQ(e.target.value), reset())} placeholder="종목이나 기사 검색" aria-label="검색" />
          </div>
          {ticker && (
            <div className="nux-cur">
              <b>{cur ? cur.name : shortName(ticker, ticker)}</b> <span className="mono dim">{ticker}</span>{' '}
              {curQ ? <span className={`mono ${tone(curQ.chgPct)}`}>{pp(curQ.chgPct)}</span> : <span className="dim">상장 예정</span>}
              <button className="chip" onClick={() => (cur ? openCommodity(cur.key) : open(ticker))}>
                {cur ? '차트 →' : curQ ? '종목 화면 →' : '상장 정보 →'}
              </button>
              <button className="chip" onClick={() => (setQ(''), reset())}>
                ✕ 전체 보기
              </button>
            </div>
          )}
          {page && (
            <div className="nw-count dim small">
              {int(page.total)}건{level === 'major' && cat !== 'society' ? ' · 시세를 크게 움직인 기사' : level === 'breaking' ? ' · 가장 큰 기사만' : ''}
            </div>
          )}

          <div className="nw-list">
            {groups.map((g) => (
              <div key={g.key} className="nw-day">
                <h4>{g.label}</h4>
                <ul>
                  {g.items.map((n) => (
                    <li key={n.id} className={`nw-item imp-${n.importance}`} onClick={() => openNews(n)}>
                      <span className="nw-time mono">{hm(n.time)}</span>
                      <div className="nw-main">
                        <div className="nw-meta">
                          {n.importance >= 3 ? <em className="nw-flag b">속보</em> : isMajorNews(n) ? <em className="nw-flag m">주요</em> : null}
                          <span className={`cat c-${n.category}`}>{CAT[n.category]}</span>
                          <span className="dim">{n.source}</span>
                          {n.certainty !== '공식' && <span className={`nw-cert ${n.certainty === '루머' ? 'rumor' : ''}`}>{n.certainty}</span>}
                        </div>
                        <b className="nw-head">
                          {!!n.story?.n && <em className="nw-next">후속</em>}
                          {n.headline}
                        </b>
                        {topImpacts(n).length > 0 && (
                          <div className="nw-imp mono">
                            {topImpacts(n).map(([t, v]) => (
                              <button
                                key={t}
                                className={`chip ${tone(v)}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const cm = commodityOf(t);
                                  if (cm) openCommodity(cm.key);
                                  else open(t);
                                }}
                              >
                                {commodityOf(t)?.name ?? t} {pp(v, 1)}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {page && !page.items.length && <div className="empty">조건에 맞는 기사가 없어요.</div>}
            {!page && <div className="empty">기사를 불러오는 중…</div>}
          </div>
          {page?.more && (
            <button className="more" onClick={() => setLimit(limit + PAGE)}>
              더 보기 ({int(page.total - page.items.length)}건 남음)
            </button>
          )}
        </section>

        <aside className="nux-side">
          <section className="hud-panel">
            <h3>
              이번 주 시장을 움직인 뉴스 <span>영향 큰 순</span>
            </h3>
            <ol className="nw-top">
              {(week?.items ?? []).map((n, k) => {
                const [t, v] = topImpacts(n, 1)[0] ?? ['', 0];
                return (
                  <li key={n.id} onClick={() => openNews(n)}>
                    <i className="mono">{k + 1}</i>
                    <div>
                      <b>{n.headline}</b>
                      <span className="dim small">
                        {ago(n.time, snap.now)} · {CAT[n.category]}
                        {t && (
                          <em className={`mono ${tone(v)}`}>
                            {' '}
                            {commodityOf(t)?.name ?? t} {pp(v, 1)}
                          </em>
                        )}
                      </span>
                    </div>
                  </li>
                );
              })}
              {week && !week.items.length && <li className="dim">최근 일주일에 큰 기사가 없어요</li>}
            </ol>
          </section>
          <p className="dim small nux-note">
            기사는 지운 것 없이 이 기기에 모두 보관돼요(하루 25건 안팎, 1년에 2~3MB). 주요 뉴스는 종목·업종 시세를 크게 움직였거나 움직일 기사, 속보는 그중에서도 가장 큰 기사예요. 공용 세계라 다른 기기에서 열어도 같은 기사가 같은 시각에 나와요.
          </p>
        </aside>
      </div>
    </div>
  );
}
