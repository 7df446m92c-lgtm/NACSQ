// 종목별 개인 투자자 평단가 분포. 종목 화면 차트 탭의 "투자자 ○%가 수익이에요" 칸이 쓴다.
// 거래량만큼 예전 주주가 그날 가격에 산 새 주주로 바뀐다고 보고 최근 3년을 이어 셈한다.
// 보여 주기만 하고 시장 계산에는 쓰지 않는다.
import { Rng, hash32, strKey } from './rng';

export interface CostBar {
  /** 거래일 (UTC 초) */
  time: number;
  high: number;
  low: number;
  close: number;
  open: number;
  volume: number;
}

export interface CostBoard {
  /** 견주는 종가 (마지막으로 끝난 정규장) */
  close: number;
  /** 평단가를 아는 개인 투자자 수 */
  people: number;
  /** 평단가가 종가보다 낮은 투자자 (%) */
  profit: number;
  min: number;
  max: number;
  /** 평단가 순서로 1%마다 한 명씩 뽑은 값 100개 */
  dots: number[];
}

/** 되짚는 거래일 수 (3년) */
const LOOKBACK = 750;
/** 양 끝에서 버리는 비율. 아주 드문 평단가 때문에 최소·최대가 튀지 않게 */
const TRIM = 0.002;
/** 하루 거래를 나눠 놓는 자리 (저가 0, 고가 1) */
const SPOTS = [0.1, 0.3, 0.5, 0.7, 0.9];

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/** offer: 상장한 종목의 공모가. 되짚는 기간 안에 상장했으면 처음 주주는 이 값에 샀다 */
export function costBoard(ticker: string, daily: CostBar[], shares: number, offer?: number): CostBoard | null {
  if (!daily.length) return null;
  const bars = daily.slice(-LOOKBACK);
  const lots: { p: number; w: number }[] = [];
  // 뒤에서부터: 그 뒤로 남아 있을 확률 × 그날 바뀐 비율
  let kept = 1;
  for (let k = bars.length - 1; k >= 0; k--) {
    const b = bars[k];
    const stay = Math.exp(-b.volume / shares);
    const w = kept * (1 - stay);
    for (const s of SPOTS) lots.push({ p: b.low + (b.high - b.low) * s, w: w / SPOTS.length });
    kept *= stay;
  }
  // 3년보다 오래된 주주는 빼고, 상장한 지 3년이 안 됐으면 처음 산 값으로 남긴다
  if (daily.length <= LOOKBACK) lots.push({ p: offer ?? bars[0].open, w: kept });
  lots.sort((a, b) => a.p - b.p);
  const total = lots.reduce((a, l) => a + l.w, 0);
  if (!(total > 0)) return null;
  const close = bars[bars.length - 1].close;
  const at = (qs: number[]) => {
    const out: number[] = [];
    let sum = 0;
    let k = 0;
    for (const q of qs) {
      while (k < lots.length - 1 && sum + lots[k].w < q * total) sum += lots[k++].w;
      out.push(lots[k].p);
    }
    return out;
  };
  const [min, ...rest] = at([TRIM, ...Array.from({ length: 100 }, (_, i) => (i + 0.5) / 100), 1 - TRIM]);
  // 투자자 수: 시총이 클수록 많고, 요즘 거래가 붐비면 조금 는다
  const busy = mean(bars.slice(-20).map((b) => b.volume)) / Math.max(1, mean(bars.slice(-250).map((b) => b.volume)));
  const size = Math.pow((shares * close) / 1e12, 0.55);
  const people = Math.round(120_000 * size * Math.pow(busy, 0.3) * new Rng(hash32(strKey('holders'), strKey(ticker))).range(0.75, 1.3));
  return {
    close,
    people,
    profit: (lots.reduce((a, l) => a + (l.p < close ? l.w : 0), 0) / total) * 100,
    min,
    max: rest[100],
    dots: rest.slice(0, 100),
  };
}

export interface DotColumns {
  /** 왼쪽부터 칸마다 점 개수 */
  cols: number[];
  /** 종가 선이 놓이는 자리: 이 칸의 왼쪽 경계. 그 왼쪽은 모두 수익, 오른쪽은 모두 손실 */
  line: number;
  /** 칸 하나의 가격 폭. 모두 같은 가격이면 0 */
  step: number;
}

/** k번째 칸에 든 투자자의 평단가 범위. 양 끝 칸은 실제 최소·최대 평단가에서 멈춘다 */
export function columnRange(b: Pick<CostBoard, 'close' | 'dots'>, d: DotColumns, k: number): [number, number] {
  const lo = b.dots[0];
  const hi = b.dots[b.dots.length - 1];
  if (!d.step) return [lo, hi];
  const from = b.close + (k - d.line) * d.step;
  return [Math.max(lo, from), Math.min(hi, from + d.step)];
}

/** 점을 같은 가격 간격의 칸으로 쌓는다. 한 칸이 너무 높아지면 간격을 좁힌다 */
export function dotColumns(dots: number[], close: number): DotColumns {
  const lo = Math.min(dots[0], close);
  const hi = Math.max(dots[dots.length - 1], close);
  let out: DotColumns = { cols: [dots.length], line: dots[0] < close ? 1 : 0, step: 0 };
  if (!(hi > lo)) return out;
  for (let n = 20; n <= 32; n += 2) {
    const step = (hi - lo) / n;
    // 칸 경계 하나가 정확히 종가에 온다
    const line = Math.ceil((close - lo) / step - 1e-9);
    const cols: number[] = [];
    for (const d of dots) {
      const k = d < close ? Math.max(0, line - Math.max(1, Math.ceil((close - d) / step - 1e-9))) : line + Math.floor((d - close) / step + 1e-9);
      cols[k] = (cols[k] ?? 0) + 1;
    }
    out = { cols: Array.from(cols, (v) => v ?? 0), line, step };
    if (Math.max(...out.cols) <= 10) break;
  }
  return out;
}
