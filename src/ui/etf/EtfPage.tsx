// ETF 목록 (#/etf). 지수·레버리지·업종·테마·배당·원자재로 나눠 보고, 누르면 종목 화면(#/s/티커)으로 간다.
import { COMPANIES } from '../../engine/data/companies';
import { ETFS, ETF_GROUPS, ETF_INDEX, type EtfGroup } from '../../engine/data/etfs';
import type { EtfQuote } from '../../engine/etf';
import { CompanyLogo } from '../components/CompanyLogo';
import { big, pct, pp, price, tone } from '../format';
import { PageTop } from '../hud/Nav';
import { useKept } from '../kept';
import type { EngineView } from '../useEngine';
import './etf.css';

type Sort = 'value' | 'chg' | 'year' | 'aum';
const year = (q: EtfQuote) => q.price / q.yearAgo - 1;
const SORTS: { k: Sort; label: string; of: (q: EtfQuote) => number }[] = [
  { k: 'value', label: '거래대금 순', of: (q) => q.value },
  { k: 'chg', label: '오늘 등락률 순', of: (q) => q.chgPct },
  { k: 'year', label: '1년 수익률 순', of: year },
  { k: 'aum', label: '순자산 순', of: (q) => q.aum },
];

const HELP: Partial<Record<EtfGroup, string>> = {
  lever: '하루 수익률의 배수를 따라가요. 이틀만 지나도 지수 수익률 × 배수와 달라지고, 오르내림이 반복되면 손실이 쌓여요.',
  income: '분배금을 나눠 주는 상품이에요. 가격과 수익률에는 분배금이 들어 있지 않아요.',
  commodity: '실물 대신 선물을 담아요. 다음 선물로 갈아탈 때마다 비용이 들어요.',
};

export function EtfPage({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [group, setGroup] = useKept<EtfGroup | 'all'>('etf.group', 'all');
  const [sort, setSort] = useKept<Sort>('etf.sort', 'value');
  const by = SORTS.find((s) => s.k === sort)!.of;
  const rows = ETFS.filter((e) => group === 'all' || e.group === group)
    .map((e) => ({ e, q: snap.etfs[ETF_INDEX[e.ticker]] }))
    .sort((a, b) => by(b.q) - by(a.q));
  const help = group === 'all' ? undefined : HELP[group];
  return (
    <div className="hud page etf">
      <PageTop page="etf" title="ETF" sub="지수, 업종, 테마를 한 종목처럼" />
      <div className="etf-bar">
        <div className="rank-tabs" role="group" aria-label="ETF 종류">
          {[{ k: 'all' as const, label: '전체' }, ...ETF_GROUPS].map((g) => (
            <button key={g.k} className={group === g.k ? 'on' : ''} aria-pressed={group === g.k} onClick={() => setGroup(g.k)}>
              {g.label}
            </button>
          ))}
        </div>
        <select className="etf-sort" value={sort} onChange={(ev) => setSort(ev.target.value as Sort)} aria-label="정렬">
          {SORTS.map((s) => (
            <option key={s.k} value={s.k}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      {help && <p className="etf-help">{help}</p>}
      <div className="etf-cols" aria-hidden>
        <span>상품</span>
        <span>현재가</span>
        <span>1년</span>
        <span>거래대금</span>
        <span>순자산</span>
        <span>총보수</span>
      </div>
      <ul className="etf-list">
        {rows.map(({ e, q }) => (
          <li key={e.ticker}>
            <button onClick={() => open(e.ticker)}>
              <span className="etf-name">
                <CompanyLogo ticker={e.ticker} size={44} />
                <span>
                  <b>{e.name}</b>
                  <i>
                    {e.ticker} · {e.line}
                  </i>
                </span>
              </span>
              <span className="etf-px tnum">
                <b>{price(q.price)}</b>
                <em className={tone(q.chgPct)}>{pp(q.chgPct)}</em>
              </span>
              <span className={`etf-more tnum ${tone(year(q))}`}>{pct(year(q), 1)}</span>
              <span className="etf-more tnum">{big(q.value)}</span>
              <span className="etf-more tnum">{big(q.aum)}</span>
              <span className="etf-more tnum">{(e.fee * 100).toFixed(2)}%</span>
            </button>
          </li>
        ))}
      </ul>
      {(group === 'all' || group === 'index') && (
        <section className="etf-soon">
          <b>NACSQ 100 ETF</b>
          <p>상장사가 100곳이 되어 NACSQ 100 지수가 출범하면 함께 나와요. 지금은 {COMPANIES.length}곳이에요.</p>
        </section>
      )}
    </div>
  );
}
