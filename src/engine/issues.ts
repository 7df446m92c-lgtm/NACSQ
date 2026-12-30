// 실시간 이슈: 최근 뉴스를 중요도·관련 종목·충격·새로움으로 점수 매겨 순위를 낸다.
// 시장 탭의 "실시간 이슈"와 커뮤니티 글감이 같은 순위를 쓴다.
import { isEtfNews } from './etfNews';
import { isFilingNews } from './filingNews';
import { isRecordNews } from './records';
import { storyKey } from './stories/key';
import type { NewsItem } from './types';

const HOUR = 3600_000;

export function issueScore(n: NewsItem, now: number): number {
  const age = Math.max(0, now - n.time) / HOUR;
  const impact = Math.max(0, ...Object.values(n.impact).map((v) => Math.abs(v)));
  const w = n.importance === 3 ? 6 : n.importance === 2 ? 2.5 : 1;
  const cert = n.certainty === '공식' ? 1.1 : n.certainty === '루머' ? 0.8 : 1;
  return w * cert * (1 + Math.min(4, n.tickers.length) * 0.25 + Math.min(6, impact) * 0.35) * Math.exp(-age / 3);
}

/** 이슈 순위에 오를 수 있는 기사: 최근 24시간, 알림과 장 시작·마감 같은 일상 시황은 뺀다 (뉴스 해석 시황은 넣는다) */
export function isIssue(n: NewsItem, now: number): boolean {
  return n.category !== 'system' && !(n.category === 'market' && n.importance < 3 && !n.read && !n.rest && !isRecordNews(n) && !isFilingNews(n.story?.kind) && !isEtfNews(n.story?.kind)) && n.time <= now && now - n.time < 24 * HOUR;
}

export function rankIssues(news: NewsItem[], now: number, limit = 10): NewsItem[] {
  const seen = new Set<string>();
  return news
    .filter((n) => isIssue(n, now))
    .map((n) => ({ n, s: issueScore(n, now) }))
    .sort((a, b) => b.s - a.s)
    .filter(({ n }) => {
      // 같은 줄거리·같은 제목은 한 번만
      const k = n.arc ?? (n.ipo ? undefined : storyKey(n)) ?? n.eventId ?? n.headline;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit)
    .map(({ n }) => n);
}
