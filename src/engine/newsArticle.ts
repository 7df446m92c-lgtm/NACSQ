// 기사 원문과 한눈에 보기. 저장하지 않고 (시드, 기사)로 정해지는 함수라 다시 열어도 같은 글이 나온다.
import { PRESIDENT } from './data/president';
import { ARTICLE_TOPICS, GENERIC } from './data/articleTopics';
import { ALL_COMPANIES, ALL_INDEX, COMPANIES, TICKER_INDEX } from './data/companies';
import { IPO_CONTEXT } from './data/ipoTalk';
import { listingOf } from './listings';
import type { IpoStage } from './listings/types';
import { shortName } from './data/nicknames';
import { reportSections, type ReportSection } from './earningsReport';
import { Rng, strKey } from './rng';
import type { NewsItem } from './types';

const STREAM = strKey('news-article');

const FIRMS = ['고담 캐피털 리서치', '나이트시티 증권', '쿠앗 파이낸셜', '미드가르 투자증권', 'NUCA 경제연구소', '뉴욕 연합은행 리서치', '하이포트 자산운용', '실리콘 하이랜드 증권'];
const ROLES = ['수석 애널리스트', '리서치센터장', '선임 연구원', '주식전략팀장', '산업분석팀장'];
const SURN = ['김', '이', '박', '최', '정', '한', '윤', '로웰', '카터', '나카무라', '오코예', '레예스'];
const GIVEN = ['서연', '민준', '도윤', '하은', '지호', '유나', '마커스', '에밀리', '켄지', '아마라', '다니엘', '소피아'];

const QUOTE_MACRO = ['한 번의 지표로 흐름을 단정하긴 이르다', '세부 항목을 같이 봐야 한다', '연합준비은행이 이 숫자를 무겁게 볼 것'];
const QUOTE_POLITICS = ['발표 내용이 실제 예산으로 이어지는지 봐야 한다', '의회 표결 일정이 다음 관문이다', '정책 방향 자체는 분명하다'];

export interface Article {
  /** 본문 문단 (첫 문단은 기사 요약 그대로) */
  paragraphs: string[];
  quote?: { who: string; text: string };
  /** 실적 발표 숫자 목록 */
  sections?: ReportSection[];
  /** 한눈에 보기 */
  points: string[];
  /** 기자 */
  byline: string;
  /** 읽는 데 걸리는 시간 (분) */
  readMin: number;
}

/** 받침에 따라 은/는 */
function eunNeun(word: string): string {
  const ch = word.charCodeAt(word.length - 1);
  if (ch < 0xac00 || ch > 0xd7a3) return '는';
  return (ch - 0xac00) % 28 ? '은' : '는';
}

export function newsArticle(seed: number, n: NewsItem): Article {
  const rng = Rng.of(seed, STREAM, strKey(n.id));
  const imp = Object.entries(n.impact)
    .filter(([t]) => t in TICKER_INDEX)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const wide = n.tickers.length > 3;
  const main = n.ipo ? n.ipo : wide ? undefined : (n.tickers.find((t) => t in TICKER_INDEX) ?? imp[0]?.[0]);
  const co = main ? ALL_COMPANIES[ALL_INDEX[main]] : undefined;
  // 실적 발표 기사는 숫자 목록이 본문이다 (다음 분기 가이던스 → 분기 실적 → 부문별 매출 → 주주환원)
  const sections = n.report && n.eventPhase === 'result' ? reportSections(n.report) : undefined;
  const ps: string[] = sections ? [] : [n.body];

  // 기사에는 사안 자체만 쓴다. 주가·증시 방향, 수혜·부담 종목 같은 시장 전망은 쓰지 않는다
  if (sections) {
    // 문단 없이 숫자만
  } else if (n.ipo) {
    ps.push(...(IPO_CONTEXT[n.eventId!.split('-').pop() as IpoStage] ?? []));
  } else if (n.eventId?.startsWith('earn-') && n.eventPhase === 'transcript') {
    ps.push('숫자는 회사가 밝힌 조정 기준이다. 발언은 콜에서 나온 순서대로 옮겼다.');
  } else if (n.eventId?.startsWith('earn-')) {
    ps.push(
      n.eventPhase === 'preview'
        ? '회사는 분기 숫자와 다음 분기 가이던스를 함께 내고, 이어서 컨퍼런스콜을 연다. 이번 분기에는 원가와 신규 수주 규모가 주요 확인 항목으로 꼽힌다.'
        : n.eventPhase === 'call'
          ? '어닝콜은 보통 CEO 발표, CFO의 숫자와 전망 설명, 애널리스트 질의응답 순서로 한 시간쯤 이어진다. 이번 콜에서는 연간 전망과 수주 잔고, 원가에 질문이 몰렸다.'
          : '연간 전망은 이어지는 어닝콜에서 나온다. 회사는 사업부별 세부 실적을 분기 보고서로 함께 공개했다.',
    );
  } else if (n.category === 'macro') {
    ps.push('이번 발표는 연합준비은행이 다음 회의에서 금리를 정할 때 참고하는 지표다.');
  } else if (n.category === 'politics') {
    ps.push(
      wide
        ? `${PRESIDENT.call}은 SNS 없이 공식 성명과 연설로만 말하고, 발표한 정책은 대부분 실행해 왔다. 정책은 몇 주 뒤 연합의회 표결을 거쳐 확정된다.`
        : '연합 정부가 특정 기업을 직접 언급한 발표다. 조달 계약은 연합 조달청이, 감사는 특허장청이 맡는다.',
    );
  } else if (n.category === 'arc') {
    ps.push('판도라는 언옵테늄의 유일한 대량 산지다. 현지 소식은 늦게, 그리고 부정확하게 전해지는 경우가 많다.');
  }

  // 주제별 배경·사안 설명·다음 일정
  const nm = co ? shortName(co.ticker, co.name) : '';
  const fillT = (x: string) => x.replaceAll('{name}', nm || '회사').replaceAll('{t}', co?.ticker ?? '');
  const text = `${n.headline} ${n.body}`;
  const followUp = /보도 부인|관련 보도 사실 확인/.test(n.headline);
  const topic = n.ipo || n.eventId?.startsWith('earn-') || followUp ? undefined : (ARTICLE_TOPICS.find((tp) => tp.re.test(text)) ?? (n.category === 'company' || n.category === 'sector' ? GENERIC : undefined));
  if (topic && n.category !== 'market' && n.category !== 'system') {
    if (n.category !== 'macro' && rng.chance(0.85)) ps.push(fillT(rng.pick(topic.context)));
    ps.push(fillT(rng.pick(topic.detail)));
    if (rng.chance(0.85)) ps.push(fillT(rng.pick(topic.watch)));
  }

  if (n.certainty === '루머') ps.push(`이 내용은 아직 회사가 공식 확인하지 않았다. ${n.source}${eunNeun(n.source)} 익명의 관계자를 인용했고, 회사 측은 "추측에는 답하지 않는다"고만 밝혔다.`);
  else if (n.certainty === '보도' && co && !n.ipo) ps.push('회사 측은 보도 내용에 대해 "확정된 바 없다"는 입장을 냈다.');

  let quote: Article['quote'];
  const lead = n.ipo && n.eventId?.endsWith('-s1') ? listingOf(n.ipo)?.s1.leader : undefined;
  if (lead?.quote) quote = { who: `${lead.name} ${lead.title}`, text: lead.quote };
  if (!n.ipo && n.category !== 'market' && n.category !== 'system') {
    const pool = n.category === 'macro' ? QUOTE_MACRO : n.category === 'politics' ? QUOTE_POLITICS : topic ? topic.quote : null;
    if (pool) quote = { who: `${rng.pick(FIRMS)} ${rng.pick(SURN)}${rng.pick(GIVEN)} ${rng.pick(ROLES)}`, text: rng.pick(pool) };
  }

  const points: string[] = [];
  points.push(n.headline.replace('[루머] ', ''));
  const named = n.ipo ? [] : n.tickers.filter((t) => t in TICKER_INDEX).slice(0, 4);
  if (n.ipo && co) points.push(`상장 기업: ${shortName(co.ticker, co.name)} (${co.ticker})`);
  if (named.length) points.push(`관련 기업: ${named.map((t) => shortName(t, COMPANIES[TICKER_INDEX[t]].name)).join(', ')}`);
  if (n.category === 'politics') points.push(n.certainty === '루머' ? '확인되지 않은 소문이에요. 공식 브리핑을 기다려야 해요' : `${PRESIDENT.call} 쪽 공식 발표예요. 발표한 정책은 대부분 실행돼 왔어요`);
  else points.push(n.certainty === '공식' ? '회사·기관이 직접 발표한 내용이에요' : n.certainty === '보도' ? '언론 보도예요. 공식 확인 전이에요' : '확인되지 않은 소문이에요. 사실이 아닐 수 있어요');

  const byline = `${n.source} ${rng.pick(SURN)}${rng.pick(GIVEN)} 기자`;
  const chars = ps.join('').length + (sections?.flatMap((x) => x.lines).join('').length ?? 0) + (quote?.text.length ?? 0);
  return { paragraphs: ps, sections, quote, points, byline, readMin: Math.max(1, Math.round(chars / 500)) };
}
