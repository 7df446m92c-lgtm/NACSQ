import type { NewsItem } from '../types';

/** 같은 이야기로 묶이는 기사인가. 일정 예고·결과와 그 뒤 이야기는 일정 번호로 이어진다 */
export function storyKey(n: NewsItem): string | undefined {
  return n.story?.id ?? n.read?.of ?? (n.ipo ? `ipo:${n.ipo}` : n.eventId ? `e:${n.eventId}` : undefined);
}
