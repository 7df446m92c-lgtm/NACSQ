// 종목 로고 바꾸기: 종목마다 기기에 있는 그림을 골라 덮어쓴다. 그림은 이 기기 안에만 저장된다.
import { useEffect, useRef, useState } from 'react';
import { COMPANIES } from '../../engine/data/companies';
import { upcomingListings } from '../../engine/listings';
import { CompanyLogo } from '../components/CompanyLogo';
import { clearLogos, customLogos, exportLogos, importLogos, onLogosChanged, removeLogo, setLogoFromFile, type ImportResult } from '../logoStore';

/** 회사를 못 알아본 그림 한 장: 미리보기와 회사 고르기 */
function PendingRow({ item, onPick }: { item: ImportResult['pending'][number]; onPick: (t: string) => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(item.file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [item]);
  return (
    <li>
      {url && <img className="co-logo co-img" src={url} width={44} height={44} alt="" />}
      <span className="lg-nm">
        <b>{item.name}</b>
        <i>어느 회사인지 골라 주세요</i>
      </span>
      <select value="" onChange={(e) => onPick(e.target.value)} aria-label={`${item.name} 회사`}>
        <option value="" disabled>
          회사 고르기
        </option>
        {COMPANIES.map((c) => (
          <option key={c.ticker} value={c.ticker}>
            {c.ticker} · {c.name}
          </option>
        ))}
      </select>
    </li>
  );
}

export function LogoEditor({ now, close }: { now: number; close: () => void }) {
  // 상장을 앞둔 회사 로고도 미리 바꿀 수 있다
  const companies = [...COMPANIES, ...upcomingListings(now).map((l) => l.company).filter((c) => !COMPANIES.includes(c))];
  const [set, setSet] = useState(() => Object.keys(customLogos()));
  const [err, setErr] = useState('');
  const [res, setRes] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const many = useRef<HTMLInputElement>(null);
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

  const importMany = async (files: File[]) => {
    setErr('');
    setRes(null);
    setBusy(true);
    try {
      setRes(await importLogos(files));
    } catch (x) {
      setErr(x instanceof Error ? x.message : '로고를 불러오지 못했어요');
    }
    setBusy(false);
  };

  const assign = async (item: ImportResult['pending'][number], t: string) => {
    setErr('');
    try {
      await setLogoFromFile(t, item.file);
      setRes((r) => r && { ...r, done: [...new Set([...r.done, t])], pending: r.pending.filter((p) => p !== item) });
    } catch (x) {
      setErr(x instanceof Error ? x.message : '그림을 저장하지 못했어요');
    }
  };

  const exportAll = async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await exportLogos());
    a.download = 'nacsq-logos.zip';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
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
        <div className="lg-bulk">
          <button className="lg-main" disabled={busy} onClick={() => many.current?.click()}>
            {busy ? '불러오는 중' : '로고 한 번에 불러오기'}
          </button>
          {set.length > 0 && <button onClick={() => void exportAll()}>로고 내보내기</button>}
        </div>
        <p className="lg-note">
          그림 여러 장이나 zip 파일 하나를 고르세요. 파일 이름이 <b>STRK.png</b>처럼 티커거나 회사 이름이면 알아서 들어가요.
        </p>
        <input
          ref={many}
          className="lg-many"
          type="file"
          accept="image/*,.zip,application/zip"
          multiple
          hidden
          onChange={(e) => {
            const fs = [...(e.target.files ?? [])];
            e.target.value = '';
            if (fs.length) void importMany(fs);
          }}
        />
        {res && (
          <div className="lg-res" role="status">
            <b>{res.done.length ? `${res.done.length}곳에 로고를 넣었어요` : '이름으로 알아본 회사가 없어요'}</b>
            {res.failed.length > 0 && <p>열 수 없는 파일: {res.failed.join(', ')}</p>}
            {res.pending.length > 0 && (
              <ul className="lg-list">
                {res.pending.map((p, i) => (
                  <PendingRow key={`${p.name}-${i}`} item={p} onPick={(t) => void assign(p, t)} />
                ))}
              </ul>
            )}
          </div>
        )}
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
          {companies.map((c) => {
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
