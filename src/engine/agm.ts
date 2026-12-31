// 정기·임시 주주총회 질의응답. 그동안 보도된 일(ledger.ts)을 주주가 묻고 경영진이 답한다. (시드, 일정, 결과 기록)으로 정해지는 순수 함수.
import { ALL_COMPANIES, ALL_INDEX } from './data/companies';
import { EARN_INFO } from './data/earningsData';
import { EARN_STYLE } from './data/earningsStyle';
import { EGM_TALK } from './data/egmTalk';
import { shortName } from './data/nicknames';
import { execs, nameFrom, type CallLine } from './earningsScript';
import { amount } from './earningsReport';
import { eventRng, type CalEvent } from './events';
import { issueQA, whenWord } from './ledger';
import { fillLine } from './talk/dsl';
import type { AgmRecord, EarnReport } from './types';

export interface Vote {
  item: string;
  /** 찬성 % */
  yes: number;
  pass: boolean;
}

/** 통과에 필요한 찬성 % (넘어야 한다). 합병·정관 변경·사업 분리는 3분의 2 */
export const votePass = (a: AgmRecord): number => (a.egm && EGM_TALK[a.egm.why].special ? 200 / 3 : 50);

/** 안건별 표결. 기사 제목에 나온 결과와 어긋나지 않는다 */
export function agmVotes(seed: number, ev: CalEvent, a: AgmRecord): Vote[] {
  const r = eventRng(seed, ev.id, 31);
  const st = EARN_STYLE[a.t];
  const yes = (lo: number, hi: number) => Math.round(r.range(lo, hi) * 10) / 10;
  if (a.egm) {
    const need = votePass(a);
    // 표 대결은 근소하게, 회사 안건은 넉넉하게 갈린다
    return a.egm.votes.map(([item, pass]) => ({ item, pass, yes: need > 60 ? (pass ? yes(69, 92) : yes(51, 65)) : pass ? yes(51.5, 68) : yes(31, 48.5) }));
  }
  const [lo, hi] = a.band === 'good' ? [91, 98] : a.band === 'mid' ? [80, 93] : [62, 79];
  const out: Vote[] = [
    { item: '재무제표 승인', yes: yes(Math.max(lo, 75), hi + 1), pass: true },
    { item: '이사 선임', yes: yes(lo, hi), pass: true },
    { item: '이사 보수 한도', yes: yes(lo - 4, hi - 4), pass: true },
  ];
  if (/배당 확대/.test(a.phrase) || st.dividend) out.push({ item: /배당 확대/.test(a.phrase) ? '배당 확대' : '배당 승인', yes: yes(Math.max(lo, 78), hi + 1), pass: true });
  if (/자사주 소각/.test(a.phrase)) out.push({ item: '자사주 소각', yes: yes(90, 97), pass: true });
  if (/이사 선임안 부결/.test(a.phrase)) out[1] = { item: '이사 선임', yes: yes(39, 48), pass: false };
  if (/보수안/.test(a.phrase)) out[2] = { item: '이사 보수 한도', yes: yes(50.5, 55), pass: true };
  if (/주주 제안/.test(a.phrase)) out.push({ item: '주주 제안 이사 추천', yes: yes(41, 48), pass: false });
  return out;
}

/** 주주총회 요지. last는 가장 최근 실적 발표 */
export function agmScript(seed: number, ev: CalEvent, a: AgmRecord, last?: EarnReport): CallLine[] {
  const t = a.t;
  const c = ALL_COMPANIES[ALL_INDEX[t]];
  const nm = shortName(t, c.name);
  const ex = execs(t);
  const r = eventRng(seed, ev.id, 32);
  const tone = a.band === 'good' ? 0.6 : a.band === 'bad' ? -0.6 : 0;
  const L: CallLine[] = [];
  let part: CallLine['part'] = 'talk';
  const add = (kind: CallLine['kind'], who: string, role: string, text: string) => L.push({ at: ev.time, kind, who, role, part, text });
  const ceo = (text: string) => add('ceo', ex.ceo, `${nm} ${ex.title === 'CEO' ? '최고경영자(CEO)' : ex.title}`, text);
  const cfo = (text: string) => add('cfo', ex.cfo, `${nm} 최고재무책임자(CFO)`, text);
  if (a.egm) return egmLines();
  add('op', '의장', '주주총회 진행', `${ev.title}를 시작하겠습니다. 의결권 있는 주식의 ${r.int(68, 91)}%가 참석했거나 의결권을 맡겼습니다. 경영 보고, 안건 표결, 질의응답 순서로 진행합니다.`);
  ceo(
    last
      ? `주주 여러분, 와 주셔서 감사합니다. 지난 분기 매출은 ${amount(last.cur.rev)}로 ${last.cur.rev >= last.yoy.rev ? '1년 전보다 늘었습니다' : '1년 전보다 줄었습니다'}. ${a.issues.length ? '그동안 보도된 일로 궁금한 점이 많으셨을 겁니다. 오늘 직접 답하겠습니다.' : '올해도 약속한 사업을 하나씩 마무리하겠습니다.'}`
      : `주주 여러분, 와 주셔서 감사합니다. 올해 사업 계획을 말씀드리고 질문에 직접 답하겠습니다.`,
  );
  const votes = agmVotes(seed, ev, a);
  add('op', '의장', '주주총회 진행', `표결 결과입니다. ${votes.map((v) => `${v.item} 안건은 찬성 ${v.yes}%로 ${v.pass ? '통과됐습니다' : '부결됐습니다'}`).join('. ')}.`);
  part = 'qa';
  const used = new Set<string>([ex.ceo, ex.cfo]);
  const holder = (big: boolean): [string, string] => {
    if (big) return ['연합 공무원연금', '기관 주주'];
    let who = nameFrom(r);
    while (used.has(who)) who = nameFrom(r);
    used.add(who);
    return [who, '개인 주주'];
  };
  a.issues.forEach((x, k) => {
    const qa = issueQA(x, t, ev.id, ev.time, tone);
    add('analyst', ...holder(k === 1), qa.q);
    (qa.by === 'ceo' ? ceo : cfo)(qa.a);
  });
  const info = EARN_INFO[t];
  add('analyst', ...holder(a.issues.length === 1), info.q[0]);
  ceo(tone > 0 || (tone === 0 && r.chance(0.5)) ? info.q[1] : info.q[2]);
  add('analyst', ...holder(false), EARN_STYLE[t].dividend || EARN_STYLE[t].buyback ? '주주에게 돌려주는 몫을 더 늘릴 생각은 없습니까?' : '회사가 버는 돈을 주주와는 언제쯤 나눌 생각입니까?');
  cfo(
    /배당 확대|자사주 소각/.test(a.phrase)
      ? '오늘 통과된 안건이 그 대답입니다. 투자에 필요한 현금을 남기고 나머지는 주주께 돌려드리겠습니다.'
      : EARN_STYLE[t].dividend || EARN_STYLE[t].buyback
        ? '분기마다 이사회가 현금흐름을 보고 정합니다. 지금 방침을 갑자기 바꿀 계획은 없습니다.'
        : '지금은 번 돈을 사업에 다시 넣는 시기입니다. 현금이 충분히 쌓이면 이사회에 안건을 올리겠습니다.',
  );
  add('op', '의장', '주주총회 진행', a.band === 'bad' ? '반대 의견도 회의록에 그대로 남기겠습니다. 이사회가 다시 논의해 주주들께 알려 드리겠습니다. 총회를 마칩니다.' : '더 질문이 없으시면 총회를 마치겠습니다. 감사합니다.');
  return L;

  /** 임시 주주총회: 안건 설명 → 질의응답 → 표결 */
  function egmLines(): CallLine[] {
    const { why, called, v } = a.egm!;
    const talk = EGM_TALK[why];
    const say = (x: string) => fillLine(x, { ...v, name: nm }, r) ?? '';
    const used = new Set<string>([ex.ceo, ex.cfo]);
    const holder = (): string => {
      let who = nameFrom(r);
      while (used.has(who)) who = nameFrom(r);
      used.add(who);
      return who;
    };
    const chair = (text: string) => add('op', '의장', '주주총회 진행', text);
    const need = talk.special ? '참석한 의결권의 3분의 2를 넘어야 통과됩니다' : '참석한 의결권의 절반을 넘어야 통과됩니다';
    chair(`${ev.title}를 시작하겠습니다. ${whenWord(called, ev.time)} 소집을 알린 총회입니다. 의결권 있는 주식의 ${r.int(61, 88)}%가 참석했거나 의결권을 맡겼습니다. 안건은 ${need}.`);
    if (talk.claim) {
      const fund = a.egm!.votes.some(([x]) => x.startsWith('고담 이벤트'));
      add('analyst', fund ? '고담 이벤트 파트너스' : holder(), fund ? '안건을 낸 주주' : '주주 대표', talk.claim);
    }
    ceo(say(talk.open));
    part = 'qa';
    for (const [q, ans, by] of talk.qa) {
      add('analyst', holder(), '개인 주주', say(q));
      (by === 'ceo' ? ceo : cfo)(say(ans));
    }
    a.issues.forEach((x) => {
      const qa = issueQA(x, t, ev.id, ev.time, tone);
      add('analyst', holder(), '개인 주주', qa.q);
      (qa.by === 'ceo' ? ceo : cfo)(qa.a);
    });
    part = 'talk';
    const votes = agmVotes(seed, ev, a);
    chair(`질문을 마치고 표결하겠습니다. ${votes.map((x) => `${x.item} 안건은 찬성 ${x.yes}%로 ${x.pass ? '통과됐습니다' : '부결됐습니다'}`).join('. ')}.`);
    ceo(say(votes.some((x) => x.pass) ? talk.pass : talk.fail));
    chair('임시 주주총회를 마치겠습니다. 감사합니다.');
    return L;
  }
}
