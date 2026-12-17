// 화면: 메인 퀀트 터미널(#/), Chiral Network(#/chiral), 실시간 순위(#/rank), 히트맵(#/map), 골라보기(#/screen), 뉴스(#/news), 커뮤니티(#/nux), 캘린더(#/cal), 리포트(#/brief), 매크로(#/macro), 종목 상세(#/s/티커).
// 매매(주문·계좌)는 이번 버전에서 화면에서 뺐다. 엔진과 컴포넌트(OrderPanel·AccountPanel)는 남겨 두고 다듬은 뒤 다시 붙인다.
import { useCallback, useEffect, useState } from 'react';
import type { NewsItem } from '../engine/types';
import { TICKER_INDEX } from '../engine/data/companies';
import { useEngine } from './useEngine';
import { AwayModal } from './components/AwayModal';
import { Loading } from './components/Loading';
import { Terminal } from './term/Terminal';
import { TossStock, AlertWatcher } from './toss/TossStock';
import { NuxSpace } from './hud/NuxSpace';
import { NewsPage } from './hud/NewsPage';
import { NuxCalendar } from './hud/NuxCalendar';
import { Ranking } from './hud/Ranking';
import { Heatmap } from './hud/Heatmap';
import { Screener } from './hud/Screener';
import { NewsDetail, NewsOpen } from './hud/NewsDetail';
import { Brief } from './brief/Brief';
import { Macro } from './macro/Macro';
import { ChiralPage } from './chiral/ChiralPage';
import './hud/hud.css';
import './term/term.css';
import './brief/brief.css';

let internalNav = false;

function readRoute(): string | null {
  const m = /^#\/s\/([A-Za-z0-9]+)/.exec(location.hash);
  const t = m?.[1]?.toUpperCase();
  return t && t in TICKER_INDEX ? t : null;
}

type Top = 'main' | 'chiral' | 'rank' | 'map' | 'screen' | 'news' | 'nux' | 'cal' | 'brief' | 'macro';
function readPage(): Top {
  const m = /^#\/(chiral|rank|map|screen|news|nux|cal|brief|macro)/.exec(location.hash);
  return (m?.[1] as Top) ?? 'main';
}

export function App() {
  const eng = useEngine();
  const [ticker, setTicker] = useState<string | null>(readRoute);
  const [page, setPage] = useState(readPage);
  // 뉴스 상세는 화면 위에 겹쳐 띄운다. 뒤로 가기로 닫힌다
  const [news, setNews] = useState<NewsItem | null>(null);
  const openNews = useCallback((n: NewsItem) => {
    setNews((cur) => {
      if (!cur) history.pushState({ news: true }, '');
      return n;
    });
  }, []);
  const closeNews = useCallback((then?: () => void) => {
    if (history.state?.news) {
      if (then) window.addEventListener('popstate', () => setTimeout(then, 0), { once: true });
      history.back();
    } else {
      setNews(null);
      then?.();
    }
  }, []);
  useEffect(() => {
    const on = () => setNews(null);
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);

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
    <NewsOpen.Provider value={openNews}>
      {ticker ? (
        <TossStock eng={eng} ticker={ticker} back={back} open={open} />
      ) : page === 'chiral' ? (
        <ChiralPage eng={eng} open={open} />
      ) : page === 'news' ? (
        <NewsPage eng={eng} open={open} />
      ) : page === 'nux' ? (
        <NuxSpace eng={eng} open={open} />
      ) : page === 'rank' ? (
        <Ranking eng={eng} open={open} />
      ) : page === 'map' ? (
        <Heatmap eng={eng} open={open} />
      ) : page === 'screen' ? (
        <Screener eng={eng} open={open} />
      ) : page === 'cal' ? (
        <NuxCalendar eng={eng} open={open} />
      ) : page === 'brief' ? (
        <Brief eng={eng} open={open} />
      ) : page === 'macro' ? (
        <Macro eng={eng} open={open} />
      ) : (
        <Terminal eng={eng} open={open} />
      )}
      {news && <NewsDetail n={news} eng={eng} open={open} close={closeNews} />}
      <AlertWatcher eng={eng} open={open} />
      {eng.away && <AwayModal away={eng.away} onClose={eng.dismissAway} />}
    </NewsOpen.Provider>
  );
}
