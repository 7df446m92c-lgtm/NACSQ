// 화면 두 개: 메인 홀로그램 HUD(#/)와 종목 상세(#/s/티커).
// 매매(주문·계좌)는 이번 버전에서 화면에서 뺐다. 엔진과 컴포넌트(OrderPanel·AccountPanel)는 남겨 두고 다듬은 뒤 다시 붙인다.
import { useEffect, useState } from 'react';
import { TICKER_INDEX } from '../engine/data/companies';
import { useEngine } from './useEngine';
import { AwayModal } from './components/AwayModal';
import { Loading } from './components/Loading';
import { MainHud } from './hud/MainHud';
import { StockDetail } from './hud/StockDetail';
import { NuxSpace } from './hud/NuxSpace';
import { NuxCalendar } from './hud/NuxCalendar';
import './hud/hud.css';

let internalNav = false;

function readRoute(): string | null {
  const m = /^#\/s\/([A-Za-z0-9]+)/.exec(location.hash);
  const t = m?.[1]?.toUpperCase();
  return t && t in TICKER_INDEX ? t : null;
}

function readPage(): 'main' | 'nux' | 'cal' {
  return location.hash.startsWith('#/nux') ? 'nux' : location.hash.startsWith('#/cal') ? 'cal' : 'main';
}

export function App() {
  const eng = useEngine();
  const [ticker, setTicker] = useState<string | null>(readRoute);
  const [page, setPage] = useState(readPage);

  useEffect(() => {
    const on = () => {
      setTicker(readRoute());
      setPage(readPage());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  if (eng.status !== 'ready' || !eng.snap) return <Loading stage={eng.progress.stage} p={eng.progress.p} error={eng.error} />;

  const open = (t: string) => {
    if (!(t in TICKER_INDEX)) return;
    internalNav = true;
    location.hash = `#/s/${t}`;
  };
  const back = () => {
    if (internalNav) history.back();
    else location.hash = '#/';
  };

  return (
    <>
      {ticker ? (
        <StockDetail eng={eng} ticker={ticker} back={back} open={open} />
      ) : page === 'nux' ? (
        <NuxSpace eng={eng} open={open} />
      ) : page === 'cal' ? (
        <NuxCalendar eng={eng} open={open} />
      ) : (
        <MainHud eng={eng} open={open} />
      )}
      {eng.away && <AwayModal away={eng.away} onClose={eng.dismissAway} />}
    </>
  );
}
