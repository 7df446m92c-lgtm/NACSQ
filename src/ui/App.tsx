// 화면: 시장(#/, 첫 화면), 지수·선물(#/ix/키), 카이랄 네트워크(#/chiral), 실시간 순위(#/rank), 히트맵(#/map), 뉴스(#/news), 커뮤니티(#/nux), 캘린더(#/cal), 리포트(#/brief), 신규상장(#/ipo), 실적(#/earn, #/earn/티커), 기관 공시(#/inst), ETF(#/etf), 매크로(#/macro, #/macro/사건), 설정(#/set), 종목·ETF 상세(#/s/티커).
// 매매(주문·계좌)는 이번 버전에서 화면에서 뺐다. 엔진과 컴포넌트(OrderPanel·AccountPanel)는 남겨 두고 다듬은 뒤 다시 붙인다.
import { useCallback, useEffect, useState } from 'react';
import type { NewsItem } from '../engine/types';
import { ALL_INDEX } from '../engine/data/companies';
import { ETF_INDEX } from '../engine/data/etfs';
import { isQuoted } from './quotes';
import { EtfPage } from './etf/EtfPage';
import { useEngine } from './useEngine';
import { AwayModal } from './components/AwayModal';
import { Loading } from './components/Loading';
import { Market } from './market/Market';
import { IndexPage } from './market/IndexPage';
import { isBoardKey } from './market/board';
import { TossStock, AlertWatcher } from './toss/TossStock';
import { NuxSpace } from './hud/NuxSpace';
import { NewsPage } from './hud/NewsPage';
import { NuxCalendar } from './hud/NuxCalendar';
import { Ranking } from './hud/Ranking';
import { Heatmap } from './hud/Heatmap';
import { NewsDetail, NewsOpen } from './hud/NewsDetail';
import { Brief } from './brief/Brief';
import { Macro } from './macro/Macro';
import { IpoPage } from './ipo/IpoPage';
import { InstPage } from './inst/InstPage';
import { EarnPage } from './earn/EarnPage';
import { ChiralPage } from './chiral/ChiralPage';
import { Settings } from './settings/Settings';
import { useAwayOn, useLook, useSystemTheme } from './toss/prefs';
import { keepScroll } from './kept';
import { SiteHeader } from './tone/SiteHeader';
import './hud/panel.css';
import './hud/hud.css';
import './brief/brief.css';
import './tone/tone.css';
import './tone/updown.css';

let internalNav = false;

/** 상장을 앞둔 회사도 받아들인다. 아직 거래 전이면 신규상장 화면을 보여 준다 */
function readRoute(): string | null {
  const m = /^#\/s\/([A-Za-z0-9]+)/.exec(location.hash);
  const t = m?.[1]?.toUpperCase();
  return t && (t in ALL_INDEX || t in ETF_INDEX) ? t : null;
}

type Top = 'main' | 'ix' | 'chiral' | 'rank' | 'map' | 'news' | 'nux' | 'cal' | 'brief' | 'macro' | 'ipo' | 'inst' | 'etf' | 'earn' | 'set';
function readPage(): Top {
  const m = /^#\/(ix|chiral|rank|map|news|nux|cal|brief|macro|ipo|inst|etf|earn|set)/.exec(location.hash);
  return (m?.[1] as Top) ?? 'main';
}

const readIpo = () => /^#\/ipo\/([A-Za-z0-9]+)/.exec(location.hash)?.[1].toUpperCase() ?? null;

const readIx = () => {
  const k = /^#\/ix\/([A-Z0-9]+)/.exec(location.hash)?.[1] ?? '';
  return isBoardKey(k) ? k : 'INDEX';
};

const readInst = () => /^#\/inst\/([A-Za-z0-9]+)/.exec(location.hash)?.[1] ?? null;

const readArc = () => /^#\/macro\/([a-z0-9]+)/.exec(location.hash)?.[1] ?? null;

/** #/earn/티커/일정 */
const readEarn = () => {
  const m = /^#\/earn\/([A-Za-z0-9]+)(?:\/([\w-]+))?/.exec(location.hash);
  const t = m?.[1].toUpperCase();
  return t && t in ALL_INDEX ? { t, ev: m?.[2] } : null;
};

export function App() {
  const eng = useEngine();
  useLook();
  useSystemTheme();
  const [awayOn] = useAwayOn();
  const [ticker, setTicker] = useState<string | null>(readRoute);
  const [page, setPage] = useState(readPage);
  const [ix, setIx] = useState(readIx);
  const [inst, setInst] = useState<string | null>(readInst);
  const [earn, setEarn] = useState(readEarn);
  const [arc, setArc] = useState<string | null>(readArc);
  const [ipo, setIpo] = useState<string | null>(readIpo);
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

  // 새 화면은 맨 위에서, 뒤로 가면 보던 자리에서
  useEffect(() => {
    const spot = keepScroll();
    const on = () => {
      internalNav = true;
      setTicker(readRoute());
      setPage(readPage());
      setIx(readIx());
      setInst(readInst());
      setEarn(readEarn());
      setArc(readArc());
      setIpo(readIpo());
      spot.go();
    };
    window.addEventListener('hashchange', on);
    return () => {
      spot.stop();
      window.removeEventListener('hashchange', on);
    };
  }, []);

  if (eng.status !== 'ready' || !eng.snap) return <Loading stage={eng.progress.stage} p={eng.progress.p} error={eng.error} />;

  const open = (t: string) => {
    if (!(t in ALL_INDEX || t in ETF_INDEX)) return;
    location.hash = `#/s/${t}`;
  };
  const back = () => {
    if (internalNav) history.back();
    else location.hash = '#/';
  };

  const unlisted = ticker !== null && !isQuoted(ticker);

  return (
    <NewsOpen.Provider value={openNews}>
      <SiteHeader eng={eng} page={unlisted ? 'ipo' : ticker ? 'stock' : page === 'ix' ? 'main' : page} open={open} />
      {unlisted || (!ticker && page === 'ipo') ? (
        <IpoPage eng={eng} ticker={ticker ?? ipo} open={open} />
      ) : ticker ? (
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
      ) : page === 'cal' ? (
        <NuxCalendar eng={eng} open={open} />
      ) : page === 'brief' ? (
        <Brief eng={eng} open={open} />
      ) : page === 'macro' ? (
        <Macro eng={eng} id={arc} open={open} />
      ) : page === 'inst' ? (
        <InstPage eng={eng} id={inst} open={open} />
      ) : page === 'earn' ? (
        <EarnPage eng={eng} at={earn} open={open} />
      ) : page === 'etf' ? (
        <EtfPage eng={eng} open={open} />
      ) : page === 'set' ? (
        <Settings eng={eng} open={open} />
      ) : page === 'ix' ? (
        <IndexPage eng={eng} id={ix} back={back} />
      ) : (
        <Market eng={eng} open={open} />
      )}
      {news && <NewsDetail n={news} eng={eng} open={open} close={closeNews} />}
      <AlertWatcher eng={eng} open={open} />
      {eng.away && awayOn && <AwayModal away={eng.away} onClose={eng.dismissAway} />}
    </NewsOpen.Provider>
  );
}
