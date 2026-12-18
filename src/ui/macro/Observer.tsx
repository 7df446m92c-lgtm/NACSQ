// 매크로 탭 관찰자 칸: 큰 사건이 언제 반영되는지 (관리자·관찰자 전용).
// 비밀번호(PIN)를 이 기기에만 해시로 저장하고, 열었을 때만 엔진에 물어본다. 시장·뉴스·커뮤니티는 이 정보를 모른다.
import { useEffect, useState } from 'react';
import type { ObserverView, ObsItem } from '../../engine/observer';
import type { EngineView } from '../useEngine';

const PIN_KEY = 'nacsq.observerPin';
const OPEN_KEY = 'nacsq.observerOpen';
const WD = ['일', '월', '화', '수', '목', '금', '토'];

const KIND: Record<ObsItem['kind'], string> = {
  regime: '국면',
  arc: '세계 사건',
  rate: '금리',
  macro: '지표',
  earnings: '실적',
  commodity: '원자재',
  politics: '정치',
  opex: '만기',
  rumor: '루머',
};

async function hash(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`nacsq-observer:${pin}`);
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (const b of data) h = Math.imul(h ^ b, 16777619);
  return `f${(h >>> 0).toString(16)}`;
}

function when(t: number, now = Date.now()): string {
  const d = new Date(t + 9 * 3600_000);
  const y = d.getUTCFullYear() !== new Date(now + 9 * 3600_000).getUTCFullYear() ? `${d.getUTCFullYear()}.` : '';
  return `${y}${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]}) ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function left(t: number, now: number): string {
  const m = Math.round((t - now) / 60_000);
  if (m < 60) return `${Math.max(0, m)}분 뒤`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}시간 뒤`;
  return `D-${Math.round(h / 24)}`;
}

function useObserver(eng: EngineView, on: boolean, now: number): ObserverView | null {
  const [v, setV] = useState<ObserverView | null>(null);
  const key = Math.floor(now / 60_000);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    eng.request({ kind: 'observer' }).then((r) => {
      if (alive && r.kind === 'observer') setV(r.view);
    });
    return () => {
      alive = false;
    };
  }, [on, key, eng.request]);
  return on ? v : null;
}

export function ObserverPanel({ eng }: { eng: EngineView }) {
  const now = eng.snap!.now;
  const [saved, setSaved] = useState<string | null>(() => localStorage.getItem(PIN_KEY));
  const [on, setOn] = useState(() => sessionStorage.getItem(OPEN_KEY) === '1' && !!localStorage.getItem(PIN_KEY));
  const [shown, setShown] = useState(false);
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState('');
  const v = useObserver(eng, on, now);

  const submit = async () => {
    if (pin.length < 4) return setMsg('4자리 이상 입력해 주세요');
    const h = await hash(pin);
    if (!saved) {
      localStorage.setItem(PIN_KEY, h);
      setSaved(h);
    } else if (h !== saved) {
      setPin('');
      return setMsg('비밀번호가 달라요');
    }
    sessionStorage.setItem(OPEN_KEY, '1');
    setOn(true);
    setPin('');
    setMsg('');
  };
  const lock = () => {
    sessionStorage.removeItem(OPEN_KEY);
    setOn(false);
    setShown(false);
  };

  if (!on) {
    return (
      <section className="mc-card ob ob-locked">
        <button className="ob-toggle" onClick={() => setShown(!shown)}>
          <span>🔒 관찰자 시점</span>
          <em>{shown ? '닫기' : '열기'}</em>
        </button>
        {shown && (
          <form
            className="ob-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <p>{saved ? '관찰자 비밀번호를 입력하세요.' : '처음 쓰는 기기예요. 관찰자 비밀번호(4자리 이상)를 정해 주세요. 이 기기에만 저장돼요.'}</p>
            <input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="비밀번호" />
            <button type="submit">{saved ? '열기' : '정하고 열기'}</button>
            {msg && <span className="ob-msg">{msg}</span>}
          </form>
        )}
      </section>
    );
  }

  return (
    <section className="mc-card ob">
      <header className="ob-head">
        <h2>👁 관찰자 시점 · 큰 사건 반영 시각</h2>
        <button onClick={lock}>잠그기</button>
      </header>
      <p className="ob-note">시장과 참여자는 모르는 정보예요. 시각은 한국 시간이고, 결과는 지금 상태와 시드로 미리 계산한 값이에요.</p>
      {!v && <div className="mc-none">계산 중…</div>}
      {v && (
        <>
          <div className="ob-regime">
            지금 국면 <b>{v.regime.label}</b> · {when(v.regime.until, now)}({left(v.regime.until, now)})에 <b>{v.regime.next}</b>(으)로 바뀜
          </div>
          <ul className="ob-list">
            {v.items.map((x, k) => (
              <li key={k} className={`s${x.size}`}>
                <span className="ob-when mono">
                  {when(x.time, now)}
                  <em>{left(x.time, now)}</em>
                </span>
                <span className={`ob-kind k-${x.kind}`}>{KIND[x.kind]}</span>
                <div className="ob-body">
                  <b>{x.title}</b>
                  <span>{x.outcome}</span>
                </div>
              </li>
            ))}
          </ul>
          <ul className="ob-fixed">
            {v.fixed.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
