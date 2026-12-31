// 임시 주주총회. 실적 발표(연 4회)·정기 주주총회(연 1회)와 달리 날짜가 정해져 있지 않고, 합병·정관 변경·사업 분리·경영권 다툼이 생기면 열린다.
//  - 소집은 두 갈래다: 뉴스 줄거리에서 이어진 것(행동주의 펀드의 분할 요구, 정기 총회 부결)과, 회사나 주주가 새로 안건을 내는 것(여기).
//  - 총회 날짜·결과·그 뒤 이야기는 모두 줄거리(stories/)가 맡는다. 소집을 알린 뒤 두 주에서 세 주 반 뒤에 열린다.
import { BAR_MS, DAY, etToUtc, etWall, isTradingDay } from './calendar';
import { COMPANIES } from './data/companies';
import { traitsOf } from './data/companyTraits';
import { EARN_STYLE } from './data/earningsStyle';
import { shortName } from './data/nicknames';
import { eventsBetween, type CalEvent } from './events';
import { emit, type NewsContext } from './news';
import { Rng, strKey } from './rng';
import { EGM_FROM, companyVars, openStories, openStory, storyVars } from './stories';
import { fillLine } from './talk/dsl';
import type { EgmWhy, MarketState } from './types';

/** 회사 하나가 한 해에 새로 안건을 내는 횟수의 평균. 줄거리에서 이어지는 총회는 따로다 */
const PER_YEAR = 0.4;
const STREAM = strKey('egm');

const TARGETS = ['노바 다이나믹스', '켈빈 랩스', '오로라 메카닉스', '블루리지 테크', '세이블 정밀', '파라곤 모듈', '이스트게이트 솔루션', '노던 릴레이', '크레스트 엔지니어링', '실버라인 시스템'];
const FIELDS = ['도시 에너지 저장', '의료 로봇', '궤도 물류', '보안 교육', '설비 재활용', '데이터 보관', '재난 구조 장비'];

type New = Exclude<EgmWhy, 'redo'>;
/** 첫 기사. 끝에 총회 날짜가 붙는다 */
const CALL: Record<New, [h: string, b: string, kind: string]> = {
  merge: ['{name}, {target} 합병 추진… 임시 주주총회 소집', '{target}은 {item} 기술을 가진 비상장 회사다. 대금 {m}억 NUD는 보유 현금과 대출로 치른다.', 'merge'],
  shares: ['{name}, 발행 주식 한도 확대 추진… 임시 주주총회 소집', '정관을 고쳐 새 주식을 낼 수 있는 한도를 {k}0% 늘리는 안이다. 당장 발행할 계획은 없다고 밝혔다.', 'dilute'],
  purpose: ['{name}, {field} 사업 추가 추진… 임시 주주총회 소집', '정관의 사업 목적을 바꾸는 안이다. 첫해 투자 규모는 {n}억 NUD로 잡았다.', 'expand'],
  spin: ['{name}, {item} 사업 자회사로 분리 추진… 임시 주주총회 소집', '새 회사 지분은 {name}이 모두 갖고 상장은 하지 않는다. 투자 결정을 빠르게 하려는 것이라고 설명했다.', 'split'],
  fight: ['{name} 주주 연대, 이사회 교체 요구… 임시 주주총회 소집', '지분 {p}%를 모아 이사 {k}명 해임을 요구했다. 회사는 요건을 갖췄다고 보고 총회를 열기로 했다.', 'feud'],
};

/** 거래일마다 한 번, 새로 총회를 부를 회사가 있는지 본다 */
export function stepEgm(ctx: NewsContext): void {
  const { state, t0 } = ctx;
  if (t0 < EGM_FROM) return;
  const w = etWall(t0);
  if (!isTradingDay(w)) return;
  const day = Math.floor(Date.UTC(w.y, w.m - 1, w.d) / DAY);
  // 시각은 날마다 다르다 (뉴욕 아침 7시~오후 5시)
  const at = etToUtc({ y: w.y, m: w.m, d: w.d }, Rng.of(state.seed, STREAM, day).int(7 * 60, 17 * 60));
  if (at < t0 || at >= t0 + BAR_MS) return;
  for (let i = 0; i < state.stocks.length; i++) {
    const c = COMPANIES[i];
    const t = c.ticker;
    const r = Rng.of(state.seed, STREAM, day, strKey(t));
    if (!r.chance(PER_YEAR / 250) || at - Date.parse(c.listed) < 120 * DAY) continue;
    // 열릴 총회가 있거나 정기 총회가 가까우면 거기서 다룬다
    if (state.stories?.some((s) => s.ticker === t && s.egm) || openStories(state, t) > 3) continue;
    if (eventsBetween(at - 20 * DAY, at + 50 * DAY).some((e) => e.kind === 'agm' && e.tickers[0] === t)) continue;
    const gov = traitsOf(t).biz.includes('gov');
    const loss = EARN_STYLE[t].stage === 'loss';
    const why = gov ? 'purpose' : r.weighted<New>(['merge', 'shares', 'purpose', 'spin', 'fight'], [0.36, loss ? 0.3 : 0.12, 0.18, 0.12, 0.22]);
    const [h, b, kind] = CALL[why];
    const m = Math.max(1, c.capT * 10_000 * r.range(0.015, 0.06));
    const unit = m >= 1000 ? 100 : m >= 100 ? 10 : 1;
    const vars = { ...storyVars(state, t, r), target: r.pick(TARGETS), field: r.pick(FIELDS), m: (Math.round(m / unit) * unit).toLocaleString('en-US') };
    const slots = { ...companyVars(t), ...vars };
    const A = 0.018 * r.normal();
    const item = emit(ctx, {
      time: at,
      category: 'company',
      source: 'NACSQ 공시',
      headline: fillLine(h, slots, r)!,
      body: fillLine(b, slots, r)!,
      certainty: '공식',
      importance: 2,
      direct: { [t]: A - 0.5 * 0.018 * 0.018 },
      read: { ticker: t, kind },
    });
    openStory(state, item, { scope: 'event', head: `egm:${why}`, ticker: t, size: 0.02, vars });
    // 커뮤니티와 이슈 장부가 어떤 일인지 알아보게 한다
    if (item.story) item.story.kind = kind;
  }
}

/** 캘린더와 실적 탭에 쓰는 일정 모양 */
export function egmEvent(id: string, t: string, time: number, items: readonly string[]): CalEvent {
  return { id, time, kind: 'agm', title: `${shortName(t, '')} 임시 주주총회`, detail: items.join(' · '), tickers: [t], importance: 2 };
}

/** 날짜가 잡혀 있고 아직 열리지 않은 임시 주주총회 */
export function pendingEgms(state: MarketState, now: number): CalEvent[] {
  return (state.stories ?? []).filter((s) => s.egm && s.egm.called <= now && s.at > now).map((s) => egmEvent(s.egm!.id, s.ticker!, s.at, s.egm!.items)).sort((a, b) => a.time - b.time);
}
