// 신규상장 (#/ipo, #/ipo/티커): 상장 진행 상황, 공모 조건, 첫날 예상 체결가, 기업 상세정보.
// 회사별 내용은 모두 src/engine/listings/의 자료에서 온다. 회사가 늘면 위쪽에 고르는 줄이 생긴다.
import { useMemo } from 'react';
import { SECTORS, TICKER_INDEX, sharesOf } from '../../engine/data/companies';
import { LISTINGS, listingOf } from '../../engine/listings';
import { STAGE_INFO } from '../../engine/listings/schedule';
import type { IpoStage, ListingSpec } from '../../engine/listings/types';
import type { IpoView } from '../../engine/ipo';
import type { NewsItem } from '../../engine/types';
import type { EngineView } from '../useEngine';
import { CompanyLogo } from '../components/CompanyLogo';
import { countdown, hm, int, pp, price, tone } from '../format';
import { PageTop } from '../hud/Nav';
import { useArchive } from '../hud/useArchive';
import { useOpenNews } from '../hud/NewsDetail';
import './ipo.css';

const DAY = 86400_000;
const KST = 9 * 3600_000;
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const dayText = (t: number) => {
  const d = new Date(t + KST);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WD[d.getUTCDay()]})`;
};
const dLeft = (t: number, now: number) => Math.floor((t + KST) / DAY) - Math.floor((now + KST) / DAY);
const eok = (n: number) => `${(Math.round(n / 1e6) / 100).toLocaleString('ko-KR')}억`;
/** NUD 금액 (조·억) */
const money = (n: number) => (n >= 1e12 ? `${(n / 1e12).toFixed(2)}조 NUD` : `${Math.round(n / 1e8).toLocaleString('ko-KR')}억 NUD`);
const pct = (v: number, d = 0) => `${(v * 100).toFixed(d).replace(/\.0$/, '')}%`;

/** 화면에 보여 줄 회사: 진행 중인 상장이 먼저, 없으면 가장 최근에 상장한 회사 */
const current = (ipos: IpoView[]) => ipos.find((v) => v.status !== 'listed') ?? ipos[ipos.length - 1];

export function IpoPage({ eng, ticker, open }: { eng: EngineView; ticker: string | null; open: (t: string) => void }) {
  const snap = eng.snap!;
  const v = snap.ipos.find((x) => x.ticker === ticker) ?? current(snap.ipos);
  if (!v) return null;
  const l = listingOf(v.ticker)!;
  return (
    <div className="hud ipo">
      <PageTop page="ipo" title="신규상장" sub="NACSQ에 새로 들어오는 회사와 상장 절차" />
      {LISTINGS.length > 1 && (
        <nav className="ipo-pick" aria-label="상장 회사">
          {snap.ipos.map((x) => (
            <a key={x.ticker} href={`#/ipo/${x.ticker}`} className={x === v ? 'on' : ''}>
              <CompanyLogo ticker={x.ticker} size={22} />
              {listingOf(x.ticker)!.nick}
            </a>
          ))}
        </nav>
      )}
      <div className="ipo-grid">
        <div className="ipo-main">
          <Head v={v} l={l} eng={eng} open={open} />
          <Terms v={v} l={l} now={snap.now} />
          <Company l={l} />
        </div>
        <Timeline v={v} eng={eng} />
      </div>
    </div>
  );
}

function Head({ v, l, eng, open }: { v: IpoView; l: ListingSpec; eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const c = l.company;
  const cross = v.stages.find((s) => s.stage === 'cross')!.time;
  const q = v.status === 'listed' ? snap.quotes[TICKER_INDEX[c.ticker]] : undefined;
  const left = dLeft(cross, snap.now);
  return (
    <section className="ipo-card ipo-head">
      <div className="ipo-id">
        <CompanyLogo ticker={c.ticker} size={56} />
        <div>
          <h2>{c.name}</h2>
          <p>
            {l.profile.en} · {c.ticker} · {SECTORS[c.sector]}
          </p>
        </div>
        <span className={`ipo-badge st-${v.status}`}>{v.status === 'listed' ? '거래 중' : v.status === 'quote' ? '호가 접수 중' : left > 0 ? `첫 거래 D-${left}` : '오늘 첫 거래'}</span>
      </div>
      {v.book && v.offer && (
        <div className="ipo-live" aria-live="off">
          <span>예상 체결가</span>
          <strong className="tnum">{price(v.book.price)}</strong>
          <em className={`tnum ${tone(v.book.price - v.offer)}`}>공모가보다 {pp((v.book.price / v.offer - 1) * 100)}</em>
          <dl>
            <div>
              <dt>맞춰진 주문</dt>
              <dd className="tnum">{int(v.book.paired)}주</dd>
            </div>
            <div>
              <dt>{v.book.gap >= 0 ? '더 사려는 주문' : '더 팔려는 주문'}</dt>
              <dd className="tnum">{int(Math.abs(v.book.gap))}주</dd>
            </div>
          </dl>
          <p>5초마다 바뀌어요. 주관사가 준비되면 한 가격에 모두 체결돼요.</p>
        </div>
      )}
      {q && v.offer && v.open && (
        <div className="ipo-live">
          <span>지금 가격</span>
          <strong className="tnum">{price(q.price)}</strong>
          <em className={`tnum ${tone(q.price - v.offer)}`}>공모가보다 {pp((q.price / v.offer - 1) * 100)}</em>
          <button onClick={() => open(c.ticker)}>종목 화면 보기</button>
        </div>
      )}
      <p className="ipo-role">{l.profile.about}</p>
    </section>
  );
}

function Terms({ v, l, now }: { v: IpoView; l: ListingSpec; now: number }) {
  const at = (s: IpoStage) => v.stages.find((x) => x.stage === s)!.time;
  const total = sharesOf(l.company);
  const px = v.offer ?? (v.range ? (v.range[0] + v.range[1]) / 2 : null);
  const later = (s: IpoStage) => `${dayText(at(s))} 공개`;
  const rows: [string, string, string?][] = [
    ['공모가 희망 범위', v.range ? `${v.range[0]}~${v.range[1]} NUD` : later('road'), v.moved ? `처음 ${l.range[0]}~${l.range[1]} NUD에서 ${v.moved > 0 ? '올렸어요' : '내렸어요'}` : undefined],
    ['공모가', v.offer ? `${v.offer} NUD` : later('price')],
    ...(v.open ? ([['시초가', `${price(v.open)} NUD`, `공모가보다 ${pp((v.open / v.offer! - 1) * 100)}`]] as [string, string, string][]) : []),
    ['첫 거래', `${dayText(at('cross'))}`, at('cross') > now ? '개장 뒤 호가를 모아 새벽에 시작해요' : hm(at('cross'))],
    ['공모 주식', `${eok(l.offered)} 주`, `전체 ${eok(total)} 주의 ${pct(l.offered / total, 1)}`],
    ['조달 금액', px ? money(px * l.offered) : later('road'), px && !v.offer ? '희망 범위 가운데 값 기준' : undefined],
    ['예상 시가총액', px ? money(px * total) : later('road'), px && !v.offer ? '희망 범위 가운데 값 기준' : px ? '공모가 기준' : undefined],
    ['초과배정 옵션', `${eok(l.offered * l.greenshoe)} 주`, v.green === 'used' ? '모두 행사했어요' : v.green === 'bought' ? '시장에서 되사 채웠어요' : '상장 뒤 30일 안에 결정'],
    ['주관사', l.underwriters[0], l.underwriters.slice(1).join(', ')],
  ];
  return (
    <section className="ipo-card">
      <h3>공모 조건</h3>
      <dl className="ipo-terms">
        {rows.map(([k, val, sub]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              <b className="tnum">{val}</b>
              {sub && <span>{sub}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Bars({ list }: { list: [string, number, string?][] }) {
  const max = Math.max(...list.map(([, w]) => w));
  return (
    <ul className="ipo-bars">
      {list.map(([name, w, desc]) => (
        <li key={name}>
          <div>
            <b>{name}</b>
            <span className="tnum">{pct(w, 1)}</span>
          </div>
          <i style={{ width: `${(w / max) * 100}%` }} />
          {desc && <p>{desc}</p>}
        </li>
      ))}
    </ul>
  );
}

function Company({ l }: { l: ListingSpec }) {
  const s = l.s1;
  return (
    <>
      <section className="ipo-card">
        <h3>기업 상세정보</h3>
        {s.overview.map((p) => (
          <p key={p} className="ipo-p">
            {p}
          </p>
        ))}
        <dl className="ipo-facts">
          {s.facts.map(([k, val]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{val}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="ipo-card">
        <h3>대표</h3>
        <div className="ipo-leader">
          <b>{s.leader.name}</b>
          <span>{s.leader.title}</span>
        </div>
        {s.leader.bio.map((p) => (
          <p key={p} className="ipo-p">
            {p}
          </p>
        ))}
        {s.leader.quote && <blockquote>“{s.leader.quote}”</blockquote>}
      </section>

      <section className="ipo-card">
        <h3>무엇으로 돈을 버나요</h3>
        <Bars list={s.business} />
      </section>

      <section className="ipo-card">
        <h3>실적</h3>
        <table className="ipo-fin">
          <thead>
            <tr>
              <th>억 NUD</th>
              {s.financials.map(([k]) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(['매출', '영업이익', '순이익'] as const).map((name, j) => (
              <tr key={name}>
                <th>{name}</th>
                {s.financials.map((f) => (
                  <td key={f[0]} className="tnum">
                    {(f[j + 1] as number).toLocaleString('ko-KR')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="ipo-two">
        <section className="ipo-card">
          <h3>공모 자금은 어디에 쓰나요</h3>
          <Bars list={s.proceeds} />
        </section>
        <section className="ipo-card">
          <h3>상장 뒤 주주</h3>
          <Bars list={s.holders} />
        </section>
      </div>

      <section className="ipo-card">
        <h3>지나온 길</h3>
        <ol className="ipo-hist">
          {s.history.map(([when, what]) => (
            <li key={when}>
              <b>{when}</b>
              <span>{what}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="ipo-card">
        <h3>위험 요인</h3>
        <dl className="ipo-risks">
          {s.risks.map(([k, val]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{val}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

function Timeline({ v, eng }: { v: IpoView; eng: EngineView }) {
  const now = eng.snap!.now;
  const openNews = useOpenNews();
  const { news } = useArchive(eng, null, 3000);
  const byStage = useMemo(() => {
    const m = new Map<string, NewsItem>();
    for (const n of news) if (n.ipo === v.ticker && n.eventId) m.set(n.eventId.split('-').pop()!, n);
    return m;
  }, [news, v.ticker]);
  const next = v.stages.findIndex((s) => !s.done);
  return (
    <aside className="ipo-card ipo-steps">
      <h3>상장 절차</h3>
      <p className="ipo-note">실제 미국 증시의 상장 순서를 따라요. 한국 시각이에요.</p>
      <ol>
        {v.stages.map((s, i) => {
          const n = byStage.get(s.stage);
          const left = s.time - now;
          return (
            <li key={s.stage} className={s.done ? 'done' : i === next ? 'next' : ''}>
              <time>
                {dayText(s.time)}
                {s.stage !== 'cross' || s.done ? ` ${hm(s.time)}` : ''}
                {i === next && <em className="tnum">{left < DAY && s.stage !== 'cross' ? `${countdown(left)} 뒤` : `D-${Math.max(0, dLeft(s.time, now))}`}</em>}
              </time>
              <b>{STAGE_INFO[s.stage].name}</b>
              <p>{STAGE_INFO[s.stage].real}</p>
              {n && <button onClick={() => openNews(n)}>{n.headline} ›</button>}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
