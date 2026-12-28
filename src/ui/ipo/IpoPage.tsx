// 신규상장 (#/ipo, #/ipo/티커): 상장 진행 상황, 공모 조건, 첫날 예상 체결가, 기업 상세정보.
// 다른 거래소에서 옮겨 오는 회사(이전 상장)는 공모 대신 옛 거래소 종가와 이전 일정을 보여 준다.
// 회사별 내용은 모두 src/engine/listings/의 자료에서 온다. 회사가 늘면 위쪽에 고르는 줄이 생긴다.
import { useMemo } from 'react';
import { SECTORS, TICKER_INDEX, sharesOf } from '../../engine/data/companies';
import { listingOf } from '../../engine/listings';
import { STAGE_INFO } from '../../engine/listings/schedule';
import type { IpoStage, ListingSpec } from '../../engine/listings/types';
import { VENUES } from '../../engine/listings/venues';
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
const crossOf = (v: IpoView) => v.stages.find((s) => s.stage === 'cross')!.time;
const shortDay = (t: number) => {
  const d = new Date(t + KST);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

export function IpoPage({ eng, ticker, open }: { eng: EngineView; ticker: string | null; open: (t: string) => void }) {
  const snap = eng.snap!;
  // 이 화면의 주인은 발표 전 회사도 미리 본다. 뉴스·커뮤니티·캘린더·시세는 발표된 뒤에야 안다
  const known = snap.ipos.filter((x) => x.stage);
  const v = snap.ipos.find((x) => x.ticker === ticker) ?? current(known.length ? known : snap.ipos);
  if (!v) return null;
  const l = listingOf(v.ticker)!;
  return (
    <div className="hud page ipo">
      <PageTop page="ipo" title="신규상장" sub="NACSQ에 새로 들어오는 회사와 상장 절차" />
      {snap.ipos.length > 1 && (
        <nav className="ipo-picks" aria-label="상장 회사">
          <Pick title="공모 상장" list={known.filter((x) => !x.move)} v={v} />
          {Object.values(VENUES).map((m) => (
            <Pick key={m.key} title={`${m.name}에서 옮겨 와요`} list={known.filter((x) => x.move?.venue === m.key)} v={v} />
          ))}
          <Pick title="발표 전 미리 보기" list={snap.ipos.filter((x) => !x.stage)} v={v} />
        </nav>
      )}
      <div className="ipo-grid">
        <div className="ipo-main">
          {!v.stage && <Preview v={v} />}
          <Head v={v} l={l} eng={eng} open={open} />
          {v.move ? <MoveTerms v={v} l={l} move={v.move} /> : <Terms v={v} l={l} now={snap.now} />}
          <Company l={l} />
        </div>
        <Timeline v={v} eng={eng} />
      </div>
    </div>
  );
}

/** 아직 발표되지 않은 상장이라고 알려 주는 안내 */
function Preview({ v }: { v: IpoView }) {
  const at = v.stages[0].time;
  return (
    <p className="ipo-pre" role="note">
      <b>발표 전 미리 보기</b>
      {dayText(at)} {hm(at)}에 뉴스로 발표돼요. 그때까지 다른 시장 참여자는 이 상장을 몰라요.
    </p>
  );
}

function Pick({ title, list, v }: { title: string; list: IpoView[]; v: IpoView }) {
  if (!list.length) return null;
  return (
    <div>
      <h3>{title}</h3>
      <div className="ipo-pick">
        {list.map((x) => (
          <a key={x.ticker} href={`#/ipo/${x.ticker}`} className={x === v ? 'on' : ''}>
            <CompanyLogo ticker={x.ticker} size={22} />
            {listingOf(x.ticker)!.nick}
            <i className="tnum">{x.status === 'listed' ? '거래 중' : shortDay(crossOf(x))}</i>
          </a>
        ))}
      </div>
    </div>
  );
}

function Head({ v, l, eng, open }: { v: IpoView; l: ListingSpec; eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const c = l.company;
  const cross = crossOf(v);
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
      {v.move && (
        <div className="ipo-live">
          <span>{q ? '지금 가격' : `${VENUES[v.move.venue].short} 최근 종가`}</span>
          <strong className="tnum">{price(q?.price ?? v.move.close)}</strong>
          {q && (
            <em className={`tnum ${tone(q.price - v.move.close)}`}>
              {VENUES[v.move.venue].short} 마지막 종가보다 {pp((q.price / v.move.close - 1) * 100)}
            </em>
          )}
          {q ? <button onClick={() => open(c.ticker)}>종목 화면 보기</button> : <p>옮겨 오기 전날 종가가 NACSQ 첫 거래의 기준가예요.</p>}
        </div>
      )}
      <p className="ipo-role">{l.profile.about}</p>
    </section>
  );
}

function Terms({ v, l, now }: { v: IpoView; l: ListingSpec; now: number }) {
  const at = (s: IpoStage) => v.stages.find((x) => x.stage === s)!.time;
  const total = sharesOf(l.company);
  // 희망 범위가 나오기 전에는 계획한 범위를 미리 보여 준다
  const [lo, hi] = v.range ?? l.range;
  const px = v.offer ?? (lo + hi) / 2;
  const basis = v.range ? '희망 범위 가운데 값 기준' : '계획한 범위 가운데 값 기준';
  const later = (s: IpoStage) => `${dayText(at(s))} 공개`;
  const rows: [string, string, string?][] = [
    ['공모가 희망 범위', `${lo}~${hi} NUD`, !v.range ? `계획한 값이에요. ${later('road')}` : v.moved ? `처음 ${l.range[0]}~${l.range[1]} NUD에서 ${v.moved > 0 ? '올렸어요' : '내렸어요'}` : undefined],
    ['공모가', v.offer ? `${v.offer} NUD` : later('price')],
    ...(v.open ? ([['시초가', `${price(v.open)} NUD`, `공모가보다 ${pp((v.open / v.offer! - 1) * 100)}`]] as [string, string, string][]) : []),
    ['첫 거래', `${dayText(at('cross'))}`, at('cross') > now ? '개장 뒤 호가를 모아 새벽에 시작해요' : hm(at('cross'))],
    ['공모 주식', `${eok(l.offered)} 주`, `전체 ${eok(total)} 주의 ${pct(l.offered / total, 1)}`],
    ['조달 금액', money(px * l.offered), v.offer ? undefined : basis],
    ['예상 시가총액', money(px * total), v.offer ? '공모가 기준' : basis],
    ['초과배정 옵션', `${eok(l.offered * l.greenshoe)} 주`, v.green === 'used' ? '모두 행사했어요' : v.green === 'bought' ? '시장에서 되사 채웠어요' : '상장 뒤 30일 안에 결정'],
    ['주관사', l.underwriters[0], l.underwriters.slice(1).join(', ')],
  ];
  return <TermList title="공모 조건" rows={rows} />;
}

/** 이전 상장: 새 주식을 팔지 않으므로 공모 조건 대신 옮겨 오는 조건을 보여 준다 */
function MoveTerms({ v, l, move }: { v: IpoView; l: ListingSpec; move: NonNullable<IpoView['move']> }) {
  const venue = VENUES[move.venue];
  const total = sharesOf(l.company);
  const [y, m] = l.transfer!.since.split('-').map(Number);
  const rows: [string, string, string?][] = [
    ['옛 거래소', venue.short, `RE${y - 2000}년 ${m}월부터 거래`],
    ['첫 거래', dayText(crossOf(v)), `${hm(crossOf(v))} 개장과 함께`],
    [`${venue.short} ${v.status === 'listed' ? '마지막' : '최근'} 종가`, `${price(move.close)} NUD`],
    ...(v.open ? ([['NACSQ 첫 가격', `${price(v.open)} NUD`, `마지막 종가보다 ${pp((v.open / move.close - 1) * 100)}`]] as [string, string, string][]) : []),
    ['새로 파는 주식', '없음', '갖고 있던 주식 수는 그대로예요'],
    ['시가총액', money(move.close * total), `${venue.short} 종가 기준`],
    ['유동 주식', `${eok(v.float)} 주`, `전체 ${eok(total)} 주의 ${pct(v.float / total, 0)}`],
  ];
  return <TermList title="이전 조건" note={venue.about} rows={rows} />;
}

function TermList({ title, note, rows }: { title: string; note?: string; rows: [string, string, string?][] }) {
  return (
    <section className="ipo-card">
      <h3>{title}</h3>
      {note && <p className="ipo-p ipo-lead">{note}</p>}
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

      {s.proceeds.length > 0 ? (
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
      ) : (
        <section className="ipo-card">
          <h3>주주</h3>
          <Bars list={s.holders} />
        </section>
      )}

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
    for (const n of news) {
      if (n.ipo === v.ticker && n.eventId) m.set(n.eventId.split('-').pop()!, n);
      if (v.move && n.eventId === `venue-${v.move.venue}`) m.set('deal', n);
    }
    return m;
  }, [news, v.ticker, v.move?.venue]);
  const next = v.stages.findIndex((s) => !s.done);
  return (
    <aside className="ipo-card ipo-steps">
      <h3>{v.move ? '이전 절차' : '상장 절차'}</h3>
      <p className="ipo-note">실제 미국 증시에서 {v.move ? '거래소를 옮기는' : '상장하는'} 순서를 따라요. 한국 시각이에요.</p>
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
              <p>{v.move && s.stage === 'cross' ? '정규장 개장과 함께 거래를 시작해요. 옵션은 다음 거래일부터 생겨요.' : STAGE_INFO[s.stage].real}</p>
              {n && <button onClick={() => openNews(n)}>{n.headline} ›</button>}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
