// 보관함(워커)의 기사·글과 실시간으로 들어온 것을 합친다
import { useEffect, useMemo, useState } from 'react';
import type { NewsItem, Post } from '../../engine/types';
import type { EngineView } from '../useEngine';

export function useArchive(eng: EngineView, ticker: string | null, limit = 3000): { news: NewsItem[]; posts: Post[]; loaded: boolean } {
  const [archive, setArchive] = useState<{ news: NewsItem[]; posts: Post[] } | null>(null);
  useEffect(() => {
    let alive = true;
    setArchive(null);
    eng.request({ kind: 'feed', ticker, limit }).then((r) => {
      if (alive && r.kind === 'feed') setArchive({ news: r.news, posts: r.posts });
    });
    return () => {
      alive = false;
    };
  }, [ticker, limit, eng.request]);

  const news = useMemo(() => {
    const live = ticker ? eng.news.filter((n) => n.tickers.includes(ticker) || ticker in n.impact) : eng.news;
    const seen = new Set(live.map((n) => n.id));
    return [...live, ...(archive?.news ?? []).filter((n) => !seen.has(n.id))].sort((a, b) => b.time - a.time);
  }, [eng.news, archive, ticker]);
  const posts = useMemo(() => {
    const live = ticker ? eng.posts.filter((p) => p.ticker === ticker) : eng.posts;
    const seen = new Set(live.map((p) => p.id));
    return [...live, ...(archive?.posts ?? []).filter((p) => !seen.has(p.id))].sort((a, b) => b.time - a.time);
  }, [eng.posts, archive, ticker]);
  return { news, posts, loaded: archive !== null };
}
