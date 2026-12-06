import type { AwaySummary } from '../../engine/engine';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import { INDEX_NAME } from '../../engine/data/world';
import { clock, int, pct, price, tone } from '../format';

export function AwayModal({ away, onClose }: { away: AwaySummary; onClose: () => void }) {
  const hours = (away.to - away.from) / 3600_000;
  const span = hours >= 48 ? `${Math.round(hours / 24)}일` : hours >= 1 ? `${Math.round(hours)}시간` : `${Math.round(hours * 60)}분`;
  const ix = away.indexTo / away.indexFrom - 1;
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="자리 비운 사이">
        <h2>자리 비운 사이 {span}</h2>
        <p className="muted small">
          {clock(away.from)} → {clock(away.to)}
          {away.lightDays > 0 && ` · 앞쪽 ${away.lightDays}일은 5분봉 종가만으로 빠르게 계산했어요`}
        </p>
        <div className="away-grid">
          <div>
            <div className="muted small">{INDEX_NAME}</div>
            <div className="mono big">
              {price(away.indexTo)} <span className={tone(ix)}>{pct(ix)}</span>
            </div>
          </div>
          <div>
            <div className="muted small">VIB</div>
            <div className="mono">
              {price(away.vib[1])} <span className={tone(away.vib[1] - away.vib[0])}>{pct(away.vib[1] / away.vib[0] - 1)}</span>
            </div>
          </div>
          <div>
            <div className="muted small">UNO</div>
            <div className="mono">
              {price(away.uno[1])} <span className={tone(away.uno[1] - away.uno[0])}>{pct(away.uno[1] / away.uno[0] - 1)}</span>
            </div>
          </div>
        </div>
        {away.holdings.length > 0 && (
          <>
            <h3>내 보유 종목</h3>
            <ul className="away-list">
              {away.holdings.map((h) => (
                <li key={h.ticker}>
                  <span className="tk">{h.ticker}</span> <span className="muted">{COMPANIES[TICKER_INDEX[h.ticker]].name}</span>
                  <span className={`mono right ${tone(h.to - h.from)}`}>{pct(h.to / h.from - 1)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {away.fills.length > 0 && (
          <>
            <h3>그동안 체결된 주문 {away.fills.length}건</h3>
            <ul className="away-list">
              {away.fills.slice(0, 6).map((f) => (
                <li key={f.id}>
                  <span className={f.side === 'buy' ? 'up' : 'down'}>{f.side === 'buy' ? '매수' : '매도'}</span> <span className="tk">{f.ticker}</span>
                  <span className="mono right">
                    {int(f.qty)}주 @ {price(f.price)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        {away.news.length > 0 && (
          <>
            <h3>주요 뉴스</h3>
            <ul className="away-news">
              {away.news.slice(0, 8).map((n) => (
                <li key={n.id}>
                  <span className="muted small mono">{clock(n.time).slice(0, 10)}</span> {n.headline}
                </li>
              ))}
            </ul>
          </>
        )}
        <button className="submit buy" onClick={onClose}>
          시장으로 돌아가기
        </button>
      </div>
    </div>
  );
}
