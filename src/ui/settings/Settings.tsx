// 설정 (#/set): 화면 · 기업 로고 · 알림 · 저장 · 정보. 고른 값은 이 기기에만 저장된다 (toss/prefs.ts).
import { useId, useState, type ReactNode } from 'react';
import type { EngineView } from '../useEngine';
import { COMPANIES, TICKER_INDEX } from '../../engine/data/companies';
import { INDEX_NAME } from '../../engine/data/world';
import { customLogos } from '../logoStore';
import { price } from '../format';
import { desktop } from '../desktop';
import { CompanyLogo } from '../components/CompanyLogo';
import { LogoEditor } from '../hud/LogoEditor';
import { PageTop } from '../hud/Nav';
import { SavePanel } from '../hud/SavePanel';
import {
  START_PAGES,
  resetSettings,
  useAlerts,
  useAwayOn,
  useBreakingOn,
  useChartKind,
  useMotion,
  usePriceAlertOn,
  useStartPage,
  useTheme,
  useThemeAuto,
  useUpDown,
} from '../toss/prefs';
import './settings.css';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="st-sec">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, sub, id, children }: { label: string; sub?: ReactNode; id?: string; children?: ReactNode }) {
  return (
    <div className="st-row">
      <div className="st-txt">
        <b id={id}>{label}</b>
        {sub && <span>{sub}</span>}
      </div>
      {children}
    </div>
  );
}

function Choice<T extends string>({ label, sub, value, set, options }: { label: string; sub?: ReactNode; value: T; set: (v: T) => void; options: { v: T; label: ReactNode }[] }) {
  const id = useId();
  return (
    <Row label={label} sub={sub} id={id}>
      <div className="st-seg" role="group" aria-labelledby={id}>
        {options.map((o) => (
          <button key={o.v} className={o.v === value ? 'on' : ''} aria-pressed={o.v === value} onClick={() => set(o.v)}>
            {o.label}
          </button>
        ))}
      </div>
    </Row>
  );
}

function Switch({ label, sub, on, set }: { label: string; sub?: ReactNode; on: boolean; set: (v: boolean) => void }) {
  const id = useId();
  return (
    <Row label={label} sub={sub} id={id}>
      <button className={`st-sw ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-labelledby={id} onClick={() => set(!on)}>
        <i />
      </button>
    </Row>
  );
}

export function Settings({ eng, open }: { eng: EngineView; open: (t: string) => void }) {
  const snap = eng.snap!;
  const [theme, setTheme] = useTheme();
  const [auto, setAuto] = useThemeAuto();
  const [ud, setUd] = useUpDown();
  const [motion, setMotion] = useMotion();
  const [start, setStart] = useStartPage();
  const [kind, setKind] = useChartKind();
  const [priceOn, setPriceOn] = usePriceAlertOn();
  const [breaking, setBreaking] = useBreakingOn();
  const [away, setAway] = useAwayOn();
  const [alerts, setAlerts] = useAlerts();
  const [logoEdit, setLogoEdit] = useState(false);
  const [asked, setAsked] = useState(false);
  const own = Object.keys(customLogos()).length;
  const startId = useId();

  return (
    <div className="hud page">
      <div className="hud-bg" aria-hidden />
      <PageTop page="set" title="설정" sub="여기서 바꾼 내용은 이 기기에만 저장돼요" />
      <div className="st">
        <Section title="화면">
          <Choice
            label="화면 테마"
            value={auto ? 'auto' : theme}
            set={(v) => {
              setAuto(v === 'auto');
              if (v !== 'auto') setTheme(v);
            }}
            options={[
              { v: 'auto', label: '기기 설정' },
              { v: 'light', label: '라이트' },
              { v: 'dark', label: '다크' },
            ]}
          />
          <Choice
            label="등락 색"
            sub="시세, 차트, 히트맵에 함께 적용돼요"
            value={ud}
            set={setUd}
            options={[
              { v: 'kr', label: <Dots up="#f04452" down="#3182f6" text="한국식" /> },
              { v: 'us', label: <Dots up="#12a164" down="#f04452" text="미국식" /> },
            ]}
          />
          <Choice
            label="종목 차트 모양"
            value={kind}
            set={setKind}
            options={[
              { v: 'candle', label: '캔들' },
              { v: 'line', label: '선' },
            ]}
          />
          <Row label="시작 화면" sub="앱을 열었을 때 처음 보여 줄 화면이에요" id={startId}>
            <select className="st-select" value={start} onChange={(e) => setStart(e.target.value)} aria-labelledby={startId}>
              {START_PAGES.map((p) => (
                <option key={p.hash} value={p.hash}>
                  {p.label}
                </option>
              ))}
            </select>
          </Row>
          <Switch label="화면 움직임" sub="흐르는 지표 띠와 가격 깜빡임을 보여 줘요" on={motion} set={setMotion} />
        </Section>

        <Section title="기업 로고">
          <div className="st-row">
            <div className="st-logos" aria-hidden>
              {COMPANIES.slice(0, 4).map((c) => (
                <CompanyLogo key={c.ticker} ticker={c.ticker} size={36} />
              ))}
            </div>
            <div className="st-txt">
              <b>기업 로고 변경</b>
              <span>{own ? `${own}곳에 내 그림을 쓰고 있어요` : '모두 기본 로고를 쓰고 있어요'}</span>
            </div>
            <button className="st-btn" onClick={() => setLogoEdit(true)}>
              변경
            </button>
          </div>
        </Section>

        <Section title="알림">
          <Switch label="가격 알림" sub="정해 둔 가격에 닿으면 화면 아래에 알려 줘요" on={priceOn} set={setPriceOn} />
          {alerts.length > 0 && (
            <ul className="st-alerts">
              {alerts.map((a) => (
                <li key={`${a.ticker}-${a.price}-${a.created}`}>
                  <button className="st-alert-go" onClick={() => open(a.ticker)}>
                    <CompanyLogo ticker={a.ticker} size={32} />
                    <b>{COMPANIES[TICKER_INDEX[a.ticker]]?.name ?? a.ticker}</b>
                    <span className="tnum">
                      {price(a.price)} NUD {a.dir === 'up' ? '이상' : '이하'}
                    </span>
                  </button>
                  <button className="st-btn" onClick={() => setAlerts(alerts.filter((x) => x !== a))} aria-label={`${a.ticker} 알림 삭제`}>
                    삭제
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Switch label="속보 알림" sub="가장 중요한 기사가 나오면 화면 아래에 알려 줘요" on={breaking} set={setBreaking} />
          <Switch label="자리 비운 사이 요약" sub="다시 들어왔을 때 그동안의 시장을 정리해 보여 줘요" on={away} set={setAway} />
        </Section>

        <Section title="저장">
          <SavePanel eng={eng} />
        </Section>

        <Section title="정보">
          <dl className="st-info">
            <dt>대표 지수</dt>
            <dd>{INDEX_NAME}</dd>
            <dt>상장 종목</dt>
            <dd>{snap.quotes.length}개</dd>
            <dt>실행 환경</dt>
            <dd>{desktop ? 'PC 프로그램' : '웹'}</dd>
          </dl>
          <Row label="설정 초기화" sub="관심 종목, 가격 알림 목록, 로고, 계좌는 지워지지 않아요">
            {asked ? (
              <div className="st-ask">
                <button className="st-btn" onClick={() => setAsked(false)}>
                  취소
                </button>
                <button
                  className="st-btn danger"
                  onClick={() => {
                    resetSettings();
                    setAsked(false);
                  }}
                >
                  초기화
                </button>
              </div>
            ) : (
              <button className="st-btn" onClick={() => setAsked(true)}>
                초기화
              </button>
            )}
          </Row>
        </Section>
      </div>
      {logoEdit && <LogoEditor now={snap.now} close={() => setLogoEdit(false)} />}
    </div>
  );
}

function Dots({ up, down, text }: { up: string; down: string; text: string }) {
  return (
    <>
      <i className="st-dot" style={{ background: up }} />
      <i className="st-dot" style={{ background: down }} />
      {text}
    </>
  );
}
