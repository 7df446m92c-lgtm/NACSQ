// 뉴스 상세: 원문, 한눈에 보기, 영향 받는 종목(바로 가기), 관련 일정·기사, 댓글
import { PRESIDENT } from '../../engine/data/president';
import { createContext, useContext, useEffect, useMemo } from 'react';
import { COMPANIES, SECTORS, TICKER_INDEX } from '../../engine/data/companies';
import { articleComments } from '../../engine/articleComments';
import { newsArticle } from '../../engine/newsArticle';
import { storyKey } from '../../engine/stories/key';
import { institutionOf } from '../../engine/data/institutions';
import { InstIcon } from '../inst/InstIcon';
import { eventsBetween } from '../../engine/events';
import type { NewsItem } from '../../engine/types';
import { COMMODITIES, commodityQuote, openCommodity } from '../commodity';
import type { EngineView } from '../useEngine';
import { ago, hm, pp, price, tone } from '../format';
import { CommentList } from './CommentList';
import { shortName } from '../../engine/data/nicknames';
import { CompanyLogo } from '../components/CompanyLogo';
import { EarningsCall } from './EarningsCall';

export const NewsOpen = createContext<(n: NewsItem) => void>(() => {});
export const useOpenNews = () => useContext(NewsOpen);

export const CAT: Record<NewsItem['category'], string> = { company: '기업', sector: '업종', commodity: '원자재', macro: '경제', arc: '판도라', market: '시황', system: '알림', politics: '대통령', society: '사회' };

const DAY = 86400_000;

function fullTime(t: number): string {
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()} ${hm(t)}`;
}

export function NewsDetail({ n, eng, open, close }: { n: NewsItem; eng: EngineView; open: (t: string) => void; close: (then?: () => void) => void }) {
  const snap = eng.snap!;
  const openNews = useOpenNews();
  const seed = eng.seed ?? 0;
  const art = useMemo(() => newsArticle(n), [n]);
  const minute = Math.floor(snap.now / 60_000);
  const comments = useMemo(() => articleComments(seed, n, minute * 60_000 + 59_999), [seed, n, minute]);
  const own = n.tickers.length <= 3 ? n.tickers.map((t): [string, number] => [t, n.impact[t] ?? 0]) : [];
  const imp = [...new Map([...own, ...Object.entries(n.impact)])]
    .filter(([t]) => t in TICKER_INDEX)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 8);
  const cms = COMMODITIES.filter((c) => n.impact[c.key] !== undefined);
  const ev = useMemo(() => (n.eventId ? eventsBetween(n.time - 3 * DAY, n.time + 3 * DAY).find((e) => e.id === n.eventId) : undefined), [n]);
  // 같은 이야기의 기사들을 일어난 순서대로
  const chain = useMemo(() => {
    const k = storyKey(n);
    const list = k ? eng.news.filter((x) => storyKey(x) === k).sort((a, b) => a.time - b.time) : [];
    return list.length > 1 ? list : [];
  }, [eng.news, n]);
  const related = useMemo(() => {
    // 같은 종목이 주인공인 기사, 경제 기사면 다른 경제 기사
    const main = n.tickers.find((t) => t in TICKER_INDEX) ?? imp[0]?.[0];
    return eng.news
      .filter((x) => x.id !== n.id && !chain.includes(x) && x.category !== 'market' && (n.ipo ? x.ipo === n.ipo : n.category === 'macro' ? x.category === 'macro' : !!main && x.category !== 'macro' && x.tickers[0] === main))
      .slice(0, 5);
  }, [eng.news, n, chain]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [close]);

  const inst = n.inst ? institutionOf(n.inst) : undefined;
  const earn = ev?.kind === 'earnings' && !!n.report;
  const go = (t: string) => close(() => open(t));

  return (
    <div className="nd-back" onClick={() => close()}>
      <article className="nd hud-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="뉴스 상세">
        <button className="nd-close" onClick={() => close()} aria-label="닫기">
          ✕
        </button>
        <div className="nd-meta small">
          <span className={`cat c-${n.category}`}>{CAT[n.category]}</span>
          <span>{n.source}</span>
          {n.certainty !== '공식' && <span className={`cert ${n.certainty === '루머' ? 'rumor' : ''}`}>{n.certainty}</span>}
          <span className="dim">
            {fullTime(n.time)} · {ago(n.time, snap.now)}
          </span>
        </div>
        <h2 className="nd-title">{n.headline}</h2>
        {n.certainty !== '공식' && <p className="nd-status small dim">{n.certainty === '루머' ? '확인되지 않은 소문이에요. 사실이 아닐 수 있어요.' : '언론이 전한 소식이에요. 회사나 기관이 직접 낸 자료는 아니에요.'}</p>}

        {art.paragraphs.length > 0 && (
          <section className="nd-body">
            {art.paragraphs.map((p, k) => (
              <p key={k}>{p}</p>
            ))}
            {art.quote && (
              <blockquote>
                “{art.quote.text}”<cite> {art.quote.who}</cite>
              </blockquote>
            )}
          </section>
        )}

        {n.post && (
          <div className="nd-post">
            <div className="who">
              <span className="av">BS</span>
              <b>{PRESIDENT.call}</b>
              <span className="dim">{n.source}</span>
            </div>
            <p>{n.post}</p>
          </div>
        )}

        {chain.length > 0 && (
          <section className="nd-chain">
            <h4>이어진 이야기</h4>
            <ol>
              {chain.map((x) => (
                <li key={x.id} className={x.id === n.id ? 'on' : ''}>
                  <button onClick={() => openNews(x)} disabled={x.id === n.id} aria-current={x.id === n.id || undefined}>
                    <i>
                      {fullTime(x.time).slice(5)}
                      {x.id === n.id && ' · 지금 보는 기사'}
                    </i>
                    <span>{x.headline}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        )}

        {art.sections && (
          <section className="nd-report">
            <button className="nd-chip" onClick={() => go(n.report!.t)}>
              <CompanyLogo ticker={n.report!.t} size={26} />
              {COMPANIES[TICKER_INDEX[n.report!.t]].name} <i>{n.report!.t}</i>
            </button>
            {art.sections.map((s) => (
              <div key={s.title}>
                <h4>{s.title}</h4>
                <ul>
                  {s.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        {earn && <EarningsCall ev={ev} seed={seed} now={snap.now} report={n.report!} />}

        {(ev?.kind === 'earnings' || n.agm || n.eventId?.startsWith('egm-')) && (
          <section className="nd-stocks">
            <button className="ipo-link" onClick={() => close(() => (location.hash = `#/earn/${n.tickers[0]}/${n.eventId}`))}>
              <CompanyLogo ticker={n.tickers[0]} size={34} />
              <span>
                <b>{n.agm || n.eventId!.startsWith('egm-') ? '주주총회 자세히 보기' : '실적과 어닝콜 자세히 보기'}</b>
                <i>{n.agm ? '안건별 표결 결과와 질의응답' : n.eventId!.startsWith('egm-') ? '안건과 최근 보도된 이슈' : '실적 상세, 어닝콜, 그동안 보도된 이슈'}</i>
              </span>
              ›
            </button>
          </section>
        )}

        {n.ipo && (
          <section className="nd-stocks">
            <h4>신규 상장</h4>
            <button className="ipo-link" onClick={() => close(() => (location.hash = `#/ipo/${n.ipo}`))}>
              <CompanyLogo ticker={n.ipo} size={34} />
              <span>
                <b>{shortName(n.ipo, '')}</b>
                <i>상장 일정과 기업 상세정보</i>
              </span>
              ›
            </button>
          </section>
        )}

        {inst && (
          <section className="nd-stocks">
            <h4>공시한 기관</h4>
            <button className="ipo-link" onClick={() => close(() => (location.hash = `#/inst/${inst.key}`))}>
              <InstIcon id={inst.key} type={inst.type} size={34} />
              <span>
                <b>{inst.name}</b>
                <i>보유 종목과 지난 분기 변화</i>
              </span>
              ›
            </button>
          </section>
        )}
        {n.inst === 'all' && (
          <section className="nd-stocks">
            <h4>기관 공시</h4>
            <button className="ipo-link" onClick={() => close(() => (location.hash = '#/inst'))}>
              <span>
                <b>기관별 보유 종목</b>
                <i>기관과 상장사가 신고한 내역 전체</i>
              </span>
              ›
            </button>
          </section>
        )}

        {cms.length > 0 && (
          <section className="nd-stocks">
            <h4>이 뉴스와 관련된 원자재</h4>
            {cms.map((c) => {
              const q = commodityQuote(snap, c.key);
              return (
                <button key={c.key} className="nd-stock" onClick={() => close(() => openCommodity(c.key))}>
                  <span className="nd-sn">
                    <b>{c.name}</b>
                    <i className="mono dim">{c.key} · 원자재</i>
                  </span>
                  {q && (
                    <span className="mono r">
                      {price(q.price)} <em className={tone(q.chgPct)}>{pp(q.chgPct)}</em>
                    </span>
                  )}
                  <span className="nd-go">›</span>
                </button>
              );
            })}
          </section>
        )}

        {imp.length > 0 && (
          <section className="nd-stocks">
            <h4>이 뉴스와 관련된 종목</h4>
            {imp.map(([t]) => {
              const q = snap.quotes[TICKER_INDEX[t]];
              const c = COMPANIES[TICKER_INDEX[t]];
              return (
                <button key={t} className="nd-stock" onClick={() => go(t)}>
                  <span className="nd-sn">
                    <b>{c.name}</b>
                    <i className="mono dim">
                      {t} · {SECTORS[c.sector]}
                    </i>
                  </span>
                  <span className="mono r">
                    {price(q.price)} <em className={tone(q.chgPct)}>{pp(q.chgPct)}</em>
                  </span>
                  <span className="nd-go">›</span>
                </button>
              );
            })}
          </section>
        )}

        {ev && (
          <section className="nd-event small">
            <h4>연결된 일정</h4>
            <div>
              <b>{ev.title}</b> <span className="dim">· {fullTime(ev.time)}</span>
              <div className="dim">{ev.detail}</div>
            </div>
          </section>
        )}

        {related.length > 0 && (
          <section className="nd-related">
            <h4>관련 뉴스</h4>
            {related.map((x) => (
              <button key={x.id} onClick={() => openNews(x)}>
                <span>{x.headline}</span>
                <i className="dim small">{ago(x.time, snap.now)}</i>
              </button>
            ))}
          </section>
        )}

        <section className="nd-comments">
          <h4>댓글 {comments.length}</h4>
          <CommentList comments={comments} now={snap.now} newsTime={n.time} />
        </section>
      </article>
    </div>
  );
}
