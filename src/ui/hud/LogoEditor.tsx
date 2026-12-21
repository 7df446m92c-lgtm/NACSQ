// 종목 로고 바꾸기: 종목마다 기기에 있는 그림을 골라 덮어쓴다. 그림은 이 기기 안에만 저장된다.
import { useEffect, useRef, useState } from 'react';
import { COMPANIES } from '../../engine/data/companies';
import { CompanyLogo } from '../components/CompanyLogo';
import { clearLogos, customLogos, onLogosChanged, removeLogo, setLogoFromFile } from '../logoStore';

export function LogoEditor({ close }: { close: () => void }) {
  const [set, setSet] = useState(() => Object.keys(customLogos()));
  const [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const target = useRef('');
  useEffect(() => onLogosChanged(() => setSet(Object.keys(customLogos()))), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  const pick = (t: string) => {
    target.current = t;
    setErr('');
    input.current?.click();
  };

  return (
    <div className="nd-back" onClick={close}>
      <div className="hud-panel lg-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="종목 로고 바꾸기">
        <button className="nd-close" onClick={close} aria-label="닫기">
          ✕
        </button>
        <h2>종목 로고 바꾸기</h2>
        <p className="lg-note">
          고른 그림은 <b>이 기기 안에만</b> 저장돼요. 저장소나 서버로 올라가지 않아서 다른 기기에는 보이지 않아요. 정사각형, 배경이 투명한 PNG나 SVG가 가장 잘 맞아요.
        </p>
        {err && <p className="lg-err">{err}</p>}
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f || !target.current) return;
            try {
              await setLogoFromFile(target.current, f);
            } catch (x) {
              setErr(x instanceof Error ? x.message : '그림을 저장하지 못했어요');
            }
          }}
        />
        <ul className="lg-list">
          {COMPANIES.map((c) => {
            const own = set.includes(c.ticker);
            return (
              <li key={c.ticker}>
                <CompanyLogo ticker={c.ticker} size={44} />
                <span className="lg-nm">
                  <b>{c.name}</b>
                  <i>{c.ticker} · {own ? '내 그림' : '기본 로고'}</i>
                </span>
                <button onClick={() => pick(c.ticker)}>{own ? '바꾸기' : '그림 고르기'}</button>
                {own && (
                  <button className="lg-reset" onClick={() => removeLogo(c.ticker)}>
                    기본으로
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {set.length > 0 && (
          <button className="lg-clear" onClick={() => clearLogos()}>
            모두 기본 로고로
          </button>
        )}
      </div>
    </div>
  );
}
