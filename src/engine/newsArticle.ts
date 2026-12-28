// 뉴스 상세에 보여 줄 본문. 기사에 실제로 적힌 한두 문장만 보여 준다.
// 주제별로 돌려 쓰던 배경 설명·가상 애널리스트 인용은 제목과 어긋나는 일이 많아 쓰지 않는다.
// 본문이 제목에 새로 보탤 것이 없으면 헤드라인만 있는 뉴스로 보여 준다.
import { IPO_CONTEXT } from './data/ipoContext';
import { listingOf } from './listings';
import type { IpoStage } from './listings/types';
import { reportSections, type ReportSection } from './earningsReport';
import type { NewsItem } from './types';

export interface Article {
  /** 본문 문단. 비어 있으면 헤드라인만 있는 뉴스 */
  paragraphs: string[];
  /** 기사에 나온 실제 인물의 발언 (상장 신고서를 낸 대표) */
  quote?: { who: string; text: string };
  /** 실적 발표 숫자 목록 */
  sections?: ReportSection[];
}

const bare = (s: string) => s.replace(/^\[[^\]]+\] /, '').replace(/[^가-힣A-Za-z0-9]/g, '');

export function newsArticle(n: NewsItem): Article {
  // 실적 발표는 숫자 목록이 본문이다 (다음 분기 가이던스 → 분기 실적 → 부문별 매출 → 주주환원)
  if (n.report && n.eventPhase === 'result') return { paragraphs: [], sections: reportSections(n.report) };
  const body = n.body.trim();
  // 대통령 성명은 원문 칸에 따로 보이므로 본문에서 되풀이하지 않는다
  const repeats = !body || bare(n.headline).includes(bare(body)) || (!!n.post && bare(body).includes(bare(n.post)));
  const paragraphs = repeats ? [] : body.split('\n');
  if (!n.ipo) return { paragraphs };
  // 상장 기사는 지금 단계가 무엇인지 설명을 붙인다
  const stage = n.eventId!.split('-').pop() as IpoStage;
  const lead = stage === 's1' || stage === 'notice' ? listingOf(n.ipo)?.s1.leader : undefined;
  // 옮겨 온 첫 거래는 공모 상장의 시초가 설명과 맞지 않는다
  const context = stage === 'cross' && listingOf(n.ipo)?.transfer ? [] : (IPO_CONTEXT[stage] ?? []);
  return { paragraphs: [...paragraphs, ...context], quote: lead?.quote ? { who: `${lead.name} ${lead.title}`, text: lead.quote } : undefined };
}
