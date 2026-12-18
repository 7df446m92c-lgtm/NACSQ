// 관찰자 화면 (매크로 탭 잠금 칸): 시장을 크게 움직일 일이 언제 반영되는지 미리 본다.
// 시장 참여자(뉴스·커뮤니티·가격)는 이 정보를 모른다. 엔진 상태와 시드로 계산만 하고 아무것도 바꾸지 않는다.

import { COMPANIES, TICKER_INDEX } from './data/companies';
import { shortName } from './data/nicknames';
import { REGIMES, nextRegime } from './model';
import { DAY, barStart, ymdKey } from './calendar';
import { MACRO, eventRng, eventsBetween } from './events';
import { earningsPlan } from './earningsCall';
import { pendingLabel, previewPending } from './president';
import { opexCloseTime, opexDayOf } from './futures';
import type { ArcStage, MarketState } from './types';

export interface ObsItem {
  time: number;
  /** 큰 흐름 / 일정 사건 / 종목 */
  kind: 'regime' | 'arc' | 'rate' | 'macro' | 'earnings' | 'commodity' | 'politics' | 'opex' | 'rumor';
  title: string;
  /** 무엇이 정해져 있는지 (결과·방향) */
  outcome: string;
  /** 1 보통 · 2 큼 · 3 매우 큼 */
  size: 1 | 2 | 3;
}

export interface ObserverView {
  now: number;
  regime: { label: string; until: number; next: string };
  items: ObsItem[];
  /** 엔진이 시점을 정하지 않는 흐름 */
  fixed: string[];
}

const NEXT: Record<Exclude<ArcStage, '결말'>, ArcStage> = { 휴면: '전조', 전조: '발화', 발화: '확산', 확산: '정점', 정점: '결말' };
const ENDING: Record<'A' | 'B' | 'C', string> = { A: '나비족 승리 (RDA 철수, UNO 급락)', B: 'RDA 강행 (UNO 기준가 하락)', C: '공동 관리 협정' };
const nameOf = (t: string) => (t in TICKER_INDEX ? shortName(t, COMPANIES[TICKER_INDEX[t]].name) : t);
const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;

export function buildObserver(state: MarketState, now: number): ObserverView {
  const items: ObsItem[] = [];
  const seed = state.seed;

  // 1) 시장 국면 전환 (강세·평시·조정·위기)
  const reg = state.regime;
  const regEnd = barStart(reg.endBar);
  const nx = nextRegime(seed, reg.endBar, reg.kind);
  const nxLabel = REGIMES[nx.kind].label;
  items.push({
    time: regEnd,
    kind: 'regime',
    title: `시장 국면 전환: ${REGIMES[reg.kind].label} → ${nxLabel}`,
    outcome: `${nxLabel} 국면이 ${Math.round((barStart(nx.endBar) - regEnd) / DAY)}일가량 이어진다 (연 기대수익 ${Math.round(REGIMES[nx.kind].mu * 100)}%)`,
    size: nx.kind === 'crisis' ? 3 : nx.kind === 'correction' || nx.kind === 'bull' ? 2 : 1,
  });

  // 2) 판도라 분쟁 단계
  const arc = state.pandora;
  if (arc.stage !== '결말') {
    const next = NEXT[arc.stage as Exclude<ArcStage, '결말'>];
    items.push({
      time: arc.stageEnd,
      kind: 'arc',
      title: `판도라 분쟁 ${arc.stage} → ${next}`,
      outcome:
        next === '결말'
          ? `결말 ${arc.branch ?? 'A'}: ${ENDING[arc.branch ?? 'A']}`
          : next === '정점'
            ? '정점 진입 때 결말이 정해진다 (그때 UNO 수준을 보고 고름)'
            : `${next} 단계 기사 묶음이 나오고 UNO·RDA·ORCA가 반응`,
      size: next === '결말' || next === '정점' ? 3 : 2,
    });
  }

  // 3) 대통령 진행 중인 일
  for (const x of state.president?.pending ?? []) {
    items.push({ time: x.resolveAt, kind: 'politics', title: pendingLabel(x).label, outcome: previewPending(seed, x), size: x.kind === 'bill' ? 2 : 1 });
  }

  // 4) 루머 후속 (부인·확인)
  for (const f of state.schedule.followUps) {
    items.push({ time: f.time, kind: 'rumor', title: `${nameOf(f.ticker)} 루머 후속`, outcome: f.kind === 'deny' ? '회사가 부인 → 루머 반응 되돌림' : '공식 확인 → 추가 반영', size: 1 });
  }

  // 5) 와칸다 회의·RDA 가이던스·화물선
  const sch = state.schedule;
  const c = sch.wakandaConsensus;
  items.push({
    time: sch.wakandaAt,
    kind: 'commodity',
    title: '와칸다 비브라늄 수출청 회의',
    outcome:
      c === null
        ? '회의 2주 전 VIB 가격을 보고 컨센서스가 정해진다 (11,000 위 증산 · 8,000 아래 감산)'
        : c === 0
          ? '컨센서스 동결 · 결과 확률 동결 70% / 증산 15% / 감산 15%'
          : `컨센서스 ${c > 0 ? '증산' : '감산'} 4% · 결과 확률 그대로 60% / 동결 30% / 두 배 10%`,
    size: 2,
  });
  items.push({ time: sch.rdaGuidanceAt, kind: 'commodity', title: 'RDA 언옵테늄 생산 가이던스', outcome: 'UNO·RDA가 반응 (방향은 그날 정해짐)', size: 1 });
  items.push({ time: sch.nextCargo, kind: 'commodity', title: `RDA 화물선 ${sch.cargoSeq}호 도착 예정`, outcome: '정상 도착 80% / 지연 15% / 사고 5% (사고면 UNO 급등)', size: 1 });

  // 6) 일정 사건: 금리 결정·지표·실적 (시드로 결과가 이미 정해진 것)
  const ev = eventsBetween(now, now + 45 * DAY);
  for (const e of ev) {
    if (e.kind === 'rate') {
      const r = eventRng(seed, e.id);
      const surprise = r.chance(0.12) ? r.pick([-0.25, 0.25]) : 0;
      items.push({
        time: e.time,
        kind: 'rate',
        title: e.title,
        outcome: surprise ? `컨센서스보다 ${surprise > 0 ? '0.25%p 매파 (깜짝 인상 쪽)' : '0.25%p 비둘기 (깜짝 인하 쪽)'} → 2년물 크게 움직임` : '컨센서스대로 결정 (말투로만 반응)',
        size: surprise ? 3 : 2,
      });
    } else if (e.kind === 'macro' && e.code) {
      const z = eventRng(seed, e.id).t4();
      if (Math.abs(z) < 1.3 && MACRO[e.code].importance < 3) continue;
      const info = MACRO[e.code];
      const hot = (e.code === 'claims' ? -1 : 1) * z;
      const good = info.good * z;
      items.push({
        time: e.time,
        kind: 'macro',
        title: e.title,
        outcome: `예상 대비 ${z >= 0 ? '+' : ''}${z.toFixed(1)}σ · ${hot > 0 ? '뜨거움 → 국채 금리 상승' : '식음 → 국채 금리 하락'} · 주식 ${good > 0 ? '호재' : '악재'}`,
        size: Math.abs(z) > 2 ? 3 : Math.abs(z) > 1.3 ? 2 : 1,
      });
    } else if (e.kind === 'earnings' && e.tickers.length) {
      const p = earningsPlan(seed, e);
      if (Math.abs(p.A) < 0.07) continue;
      items.push({
        time: e.time,
        kind: 'earnings',
        title: `${nameOf(e.tickers[0])} ${e.quarter ?? ''} 실적`,
        outcome: `총 반응 ${pct(Math.exp(p.A) - 1)} (발표 직후 ${pct(Math.exp(p.A1) - 1)}, 어닝콜 뒤 ${p.scenario === 'reverse' ? '방향 뒤집힘' : p.scenario === 'fade' ? '일부 반납' : p.scenario === 'extend' ? '더 커짐' : '유지'})`,
        size: Math.abs(p.A) > 0.15 ? 3 : 2,
      });
    }
  }

  // 7) 옵션 만기
  const f = state.futures;
  const now0 = new Date(now);
  for (let k = 0; k < 2; k++) {
    const y = now0.getUTCFullYear() + Math.floor((now0.getUTCMonth() + k) / 12);
    const m = ((now0.getUTCMonth() + k) % 12) + 1;
    const d = opexDayOf(y, m);
    const t = opexCloseTime(d);
    if (t < now) continue;
    const key = ymdKey(d);
    const quad = m % 3 === 0;
    const p = f?.opex?.day === key ? f.opex : null;
    items.push({
      time: t - 60 * 60_000,
      kind: 'opex',
      title: quad ? '세 마녀의 날 (분기 만기)' : '월간 옵션 만기',
      outcome: p ? `${p.gamma === 'short' ? '딜러 숏 감마 · 막판 변동성 큼' : '롱 감마 · 행사가 근처에 묶임'}${p.record ? ' · 역대 최대' : ''} (${p.why})` : '만기 주에 그때 시장 흐름(한 달 수익률·국면·변동성)으로 감마 방향이 정해진다',
      size: quad ? 2 : 1,
    });
    break;
  }

  items.sort((a, b) => a.time - b.time);
  return {
    now,
    regime: { label: REGIMES[reg.kind].label, until: regEnd, next: nxLabel },
    items: items.filter((x) => x.time >= now - 60_000),
    fixed: ['클론 전쟁·와칸다 아크: 엔진이 단계를 진행시키지 않는 전조 고정 흐름이라 반영 시점이 없다', '일상 기업 뉴스·루머·원유·국채 뉴스: 바마다 확률로 생겨서 미리 정해진 시점이 없다'],
  };
}
