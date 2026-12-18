// 엔진 시작 화면: 퀀트 터미널 톤 (보랏빛 검정, 가는 테두리, 모노 머리글, 주황·파랑·보라)
import { useEffect, useState } from 'react';
import { NacsqMark } from './Logo';
import './loading.css';

const STEPS = ['과거 차트와 시장 상태 불러오기', '꺼져 있던 동안의 시장 따라잡기', '화면 준비'];

/** 흐르는 가짜 시세 줄 (장식) */
function Wave() {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT((x) => x + 1), 120);
    return () => clearInterval(id);
  }, []);
  const pts = Array.from({ length: 48 }, (_, i) => {
    const k = i + t;
    const y = 22 + Math.sin(k * 0.35) * 7 + Math.sin(k * 0.11) * 6 + Math.sin(k * 0.9) * 2;
    return `${i ? 'L' : 'M'}${(i * 6).toFixed(0)},${y.toFixed(1)}`;
  }).join('');
  return (
    <svg className="ld-wave" viewBox="0 0 282 44" preserveAspectRatio="none" aria-hidden>
      <path d={pts} />
    </svg>
  );
}

export function Loading({ stage, p, error }: { stage: string; p: number; error: string | null }) {
  const at = stage.includes('따라잡') ? 1 : p >= 1 ? 2 : 0;
  const pct = Math.round(Math.min(1, Math.max(0, p)) * 100);
  return (
    <div className="ld">
      <div className="ld-grid" aria-hidden />
      <div className="ld-panel">
        <div className="ld-head mono">
          <NacsqMark className="ld-logo" size={40} />
          <div>
            <b>NACSQ</b>
            <small>NATIONAL ASSOCIATION OF CITIES STOCK QUOTATIONS</small>
          </div>
          <span className="ld-tag">{error ? 'ERROR' : 'BOOT'}</span>
        </div>
        <Wave />
        {!error ? (
          <>
            <ol className="ld-steps mono">
              {STEPS.map((s, k) => (
                <li key={s} className={k < at ? 'done' : k === at ? 'on' : ''}>
                  <i>{k < at ? '✓' : k === at ? '▸' : '·'}</i>
                  <span>{s}</span>
                  {k === at && k === 1 && <em>{pct}%</em>}
                </li>
              ))}
            </ol>
            <div className="ld-bar">
              <i style={{ width: `${Math.max(3, at === 0 ? 6 : at === 1 ? 10 + pct * 0.85 : 100)}%` }} />
            </div>
            <p className="ld-note">{stage}</p>
          </>
        ) : (
          <>
            <p className="ld-note err-t">엔진을 켜지 못했어요</p>
            <pre className="ld-err">{error}</pre>
          </>
        )}
      </div>
    </div>
  );
}
