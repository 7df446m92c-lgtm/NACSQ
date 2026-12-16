// 기사 원문과 한눈에 보기. 저장하지 않고 (시드, 기사)로 정해지는 함수라 다시 열어도 같은 글이 나온다.
import { PRESIDENT } from './data/president';
import { COMPANIES, SECTORS, TICKER_INDEX } from './data/companies';
import { Rng, strKey } from './rng';
import type { NewsItem } from './types';

const STREAM = strKey('news-article');

const FIRMS = ['고담 캐피털 리서치', '나이트시티 증권', '쿠앗 파이낸셜', '미드가르 투자증권', 'NUCA 경제연구소', '뉴욕 연합은행 리서치', '하이포트 자산운용', '실리콘 하이랜드 증권'];
const ROLES = ['수석 애널리스트', '리서치센터장', '선임 연구원', '주식전략팀장', '산업분석팀장'];
const SURN = ['김', '이', '박', '최', '정', '한', '윤', '로웰', '카터', '나카무라', '오코예', '레예스'];
const GIVEN = ['서연', '민준', '도윤', '하은', '지호', '유나', '마커스', '에밀리', '켄지', '아마라', '다니엘', '소피아'];

const QUOTE_UP = [
  '단기 재료에 그치지 않고 실적 추정치를 끌어올릴 수 있는 소식이다',
  '시장이 아직 이 변화를 다 반영하지 못했다고 본다',
  '다음 분기 가이던스에서 숫자로 확인될 가능성이 크다',
  '수급이 몰릴 수 있는 구간이라 변동성은 커질 것',
];
const QUOTE_DOWN = [
  '당분간 투자 심리가 회복되기 어려워 보인다',
  '이익 추정치 하향은 피하기 어려울 것',
  '불확실성이 걷힐 때까지 보수적으로 볼 필요가 있다',
  '단기 낙폭이 과도하다는 의견도 있지만 바닥 확인이 먼저다',
];
const QUOTE_MACRO = [
  '연합준비은행이 다음 회의에서 이 숫자를 무겁게 볼 것',
  '금리 경로에 대한 시장 기대가 다시 흔들릴 수 있다',
  '한 번의 지표로 방향을 단정하긴 이르다',
];
const QUOTE_RUMOR = ['사실로 확인되기 전까지는 신중하게 볼 필요가 있다', '소문만으로 움직이는 장은 되돌림도 빠르다'];

export interface Article {
  /** 본문 문단 (첫 문단은 기사 요약 그대로) */
  paragraphs: string[];
  quote?: { who: string; text: string };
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
  if (ch < 0xac00 || ch > 0xd7a3) return '은';
  return (ch - 0xac00) % 28 ? '은' : '는';
}

function sizeWord(v: number): string {
  const a = Math.abs(v);
  return a >= 15 ? '크게' : a >= 6 ? '눈에 띄게' : a >= 2 ? '어느 정도' : '조금';
}

export function newsArticle(seed: number, n: NewsItem): Article {
  const rng = Rng.of(seed, STREAM, strKey(n.id));
  const imp = Object.entries(n.impact)
    .filter(([t]) => t in TICKER_INDEX)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const wide = n.tickers.length > 3;
  const main = wide ? undefined : (n.tickers.find((t) => t in TICKER_INDEX) ?? imp[0]?.[0]);
  const co = main ? COMPANIES[TICKER_INDEX[main]] : undefined;
  const strongest = imp[0]?.[1] ?? 0;
  const ps: string[] = [n.body];

  if (co) ps.push(`${co.name}(${co.ticker})${eunNeun(co.name)} ${co.home}에 본거지를 둔 ${SECTORS[co.sector]} 기업이다. ${co.role}.`);

  if (n.eventId?.startsWith('earn-')) {
    ps.push(
      n.eventPhase === 'preview'
        ? '실적 발표를 앞두고 옵션 시장에서는 발표 당일 주가가 크게 움직일 것이라는 쪽에 베팅이 늘었다. 회사는 발표 직후 컨퍼런스콜을 열고 다음 분기 가이던스를 내놓을 예정이다.'
        : strongest >= 0
          ? '회사는 컨퍼런스콜에서 수요가 예상보다 단단하다며 다음 분기 가이던스도 시장 예상 위로 제시했다. 발표 직후 시간외 거래에서 매수 주문이 몰렸다.'
          : '회사는 컨퍼런스콜에서 비용 부담과 수요 둔화를 언급하며 다음 분기 가이던스를 시장 예상보다 낮게 잡았다. 발표 직후 시간외 거래에서 매도 물량이 쏟아졌다.',
    );
  } else if (n.category === 'macro') {
    ps.push('이번 발표는 연합준비은행이 다음 회의에서 금리를 어떻게 움직일지 가늠하는 재료다. 채권 금리와 지수 선물이 발표 직후 먼저 반응했다.');
  } else if (n.category === 'commodity') {
    ps.push('비브라늄과 언옵테늄 가격은 방산·우주·에너지 기업의 원가와 직결된다. 생산 기업에는 호재, 많이 쓰는 기업에는 부담이 되는 구조다.');
  } else if (n.category === 'politics') {
    ps.push(
      wide
        ? `${PRESIDENT.name} 대통령의 ${PRESIDENT.platform} 글은 올라오자마자 지수 선물을 움직인다. 관세 위협 뒤에는 결국 물러서는 경우가 많아 월가에서는 "RABD(Rex Always Backs Down) 트레이드"라는 말까지 생겼지만, 실제로 밀어붙인 적도 있어 시장은 매번 긴장한다.`
        : `${PRESIDENT.name} 대통령이 특정 기업을 직접 언급한 글이다. 대통령의 칭찬이나 저격 한마디에 해당 종목이 하루 몇 퍼센트씩 움직이는 일이 잦다. 저격 뒤 정부가 지분을 사들이는 쪽으로 바뀐 적도 있다.`,
    );
  } else if (n.category === 'arc') {
    ps.push('판도라 상황은 언옵테늄 공급과 RDA 실적을 좌우하는 변수다. 현지 소식은 늦게, 그리고 부정확하게 전해지는 경우가 많다.');
  }

  if (imp.length) {
    const ups = imp.filter(([, v]) => v > 0).map(([t]) => t);
    const downs = imp.filter(([, v]) => v < 0).map(([t]) => t);
    const parts: string[] = [];
    if (co && n.impact[co.ticker] !== undefined) parts.push(`시장에서는 이번 소식이 ${co.name} 주가에 ${sizeWord(n.impact[co.ticker])} ${n.impact[co.ticker] >= 0 ? '긍정적' : '부정적'}일 것으로 본다.`);
    const others = [...ups, ...downs].filter((t) => t !== co?.ticker).slice(0, 4);
    if (others.length) parts.push(`${others.map((t) => COMPANIES[TICKER_INDEX[t]].name).join(', ')} 등 공급망과 경쟁 관계로 엮인 종목들도 함께 영향을 받을 수 있다.`);
    if (parts.length) ps.push(parts.join(' '));
  }

  if (n.certainty === '루머') ps.push(`이 내용은 아직 회사가 공식 확인하지 않았다. ${n.source}는 익명의 관계자를 인용했고, 회사 측은 "시장의 추측에는 답하지 않는다"고만 밝혔다.`);
  else if (n.certainty === '보도') ps.push('회사 측은 보도 내용에 대해 "확정된 바 없다"는 입장을 냈다.');

  let quote: Article['quote'];
  if (n.category !== 'market' && n.category !== 'system') {
    const pool = n.certainty === '루머' ? QUOTE_RUMOR : n.category === 'macro' ? QUOTE_MACRO : strongest >= 0 ? QUOTE_UP : QUOTE_DOWN;
    quote = { who: `${rng.pick(FIRMS)} ${rng.pick(SURN)}${rng.pick(GIVEN)} ${rng.pick(ROLES)}`, text: rng.pick(pool) };
  }

  const points: string[] = [];
  points.push(n.headline.replace('[루머] ', ''));
  if (imp.length) {
    const up = imp.filter(([, v]) => v > 0).length;
    const dn = imp.filter(([, v]) => v < 0).length;
    points.push(`영향 받는 종목 ${imp.length}개 · 호재 ${up}개, 악재 ${dn}개`);
  }
  if (n.category === 'politics') points.push(`대통령이 ${PRESIDENT.platform}에 직접 올린 글이에요. 나중에 말을 바꾸는 경우가 많아요`);
  else points.push(n.certainty === '공식' ? '회사·기관이 직접 발표한 내용이에요' : n.certainty === '보도' ? '언론 보도예요. 공식 확인 전이에요' : '확인되지 않은 소문이에요. 사실이 아닐 수 있어요');

  const byline = `${n.source} ${rng.pick(SURN)}${rng.pick(GIVEN)} 기자`;
  const chars = ps.join('').length + (quote?.text.length ?? 0);
  return { paragraphs: ps, quote, points, byline, readMin: Math.max(1, Math.round(chars / 500)) };
}
