import type { Snapshot } from '../../engine/engine';
import { EXCHANGE, EXCHANGE_KO, INDEX_NAME, INDEX_NAME_KO } from '../../engine/data/world';
import { clock, countdown, int, pp, price, tone } from '../format';

const SESSION_HINT: Record<string, string> = {
  night: '나이트 · 지정가만, ±10% 안 · 04시 미체결 취소',
  pre: '데이 세션 · 지정가만, 밴드 안',
  regular: '정규장 · 공식 종가 16시',
  post: '애프터마켓 · 지정가만, 밴드 안',
  closed: '장 마감 · 다음 세션은 나이트',
};

export function TopBar({ snap, offset, memory }: { snap: Snapshot; offset: number; memory: boolean }) {
  const ix = snap.index;
  const left = snap.sessionEnd - snap.now;
  const a = snap.account;
  return (
    <header className="topbar">
      <div className="brand" title={`${EXCHANGE_KO}`}>
        <Globe />
        <div>
          <div className="brand-name">{EXCHANGE}</div>
          <div className="brand-sub">도시 연합 증권 협회 자동 호가 시장</div>
        </div>
      </div>

      <div className="tb-block tb-clock">
        <div className="tb-label">한국 시각 {offset !== 0 && <span className="tag warn">시계 이동{memory ? ' · 임시' : ''}</span>}</div>
        <div className="tb-value mono">{clock(snap.now)}</div>
      </div>

      <div className="tb-block">
        <div className="tb-label">세션</div>
        <div className="tb-value">
          <span className={`session s-${snap.session}`}>{snap.sessionLabel}</span>
          {left > 0 && snap.session !== 'closed' && <span className="muted mono small"> {countdown(left)} 남음</span>}
        </div>
        <div className="tb-hint">{snap.cb.closed ? '서킷브레이커 3단계 · 오늘 거래 종료' : snap.cb.haltUntil > snap.now ? `서킷브레이커 ${snap.cb.level}단계 · ${countdown(snap.cb.haltUntil - snap.now)} 후 재개` : SESSION_HINT[snap.session]}</div>
      </div>

      <div className="tb-block tb-index" title={INDEX_NAME_KO}>
        <div className="tb-label">{INDEX_NAME}</div>
        <div className="tb-value mono">
          {price(ix.level)} <span className={tone(ix.chg)}>{pp(ix.chgPct)}</span>
        </div>
        <div className="tb-hint mono">
          고 {price(ix.high)} · 저 {price(ix.low)}
        </div>
      </div>

      <div className="tb-block">
        <div className="tb-label">비브라늄 VIB</div>
        <div className="tb-value mono">
          {price(snap.vib.price)} <span className={tone(snap.vib.chgPct)}>{pp(snap.vib.chgPct)}</span>
        </div>
      </div>
      <div className="tb-block">
        <div className="tb-label">언옵테늄 UNO</div>
        <div className="tb-value mono">
          {price(snap.uno.price)} <span className={tone(snap.uno.chgPct)}>{pp(snap.uno.chgPct)}</span>
        </div>
      </div>
      {snap.pandora.stage !== '휴면' && (
        <div className="tb-block">
          <div className="tb-label">판도라 정세</div>
          <div className="tb-value">
            <span className="tag hot">{snap.pandora.stage}</span>
          </div>
        </div>
      )}

      <div className="tb-block tb-account">
        <div className="tb-label">내 계좌</div>
        <div className="tb-value mono">{int(a.equity)} NUD</div>
        <div className="tb-hint mono">
          <span className={tone(a.returnPct)}>{pp(a.returnPct)}</span>
          <span className="muted"> · 지수 대비 </span>
          <span className={tone(a.vsIndexPct)}>{pp(a.vsIndexPct)}</span>
        </div>
      </div>
    </header>
  );
}

function Globe() {
  return (
    <svg className="globe" viewBox="0 0 48 48" aria-hidden>
      <defs>
        <radialGradient id="gg" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#ffe3a3" stopOpacity="0.9" />
          <stop offset="0.6" stopColor="#d9a441" stopOpacity="0.35" />
          <stop offset="1" stopColor="#d9a441" stopOpacity="0.05" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="20" fill="url(#gg)" stroke="#f2c46d" strokeWidth="1.2" />
      <ellipse cx="24" cy="24" rx="20" ry="7" fill="none" stroke="#f2c46d" strokeOpacity="0.6" />
      <ellipse cx="24" cy="24" rx="8" ry="20" fill="none" stroke="#f2c46d" strokeOpacity="0.6" />
      <ellipse cx="24" cy="24" rx="15" ry="20" fill="none" stroke="#f2c46d" strokeOpacity="0.35" />
      <line x1="4" y1="24" x2="44" y2="24" stroke="#f2c46d" strokeOpacity="0.5" />
    </svg>
  );
}
