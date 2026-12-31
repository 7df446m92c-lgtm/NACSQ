// 개인 설정: 관심 종목(하트), 가격 알림(종), 차트 모양, 화면 전체 밝은/어두운 모드. 이 기기 브라우저에 저장한다.
import { useCallback, useEffect, useState } from 'react';

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

const listeners = new Map<string, Set<() => void>>();

const notify = (key: string) => listeners.get(key)?.forEach((f) => f());

/** localStorage 값 하나를 여러 컴포넌트가 함께 쓰는 훅 */
export function useStored<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => read(key, fallback));
  useEffect(() => {
    const on = () => setV(read(key, fallback));
    const set = listeners.get(key) ?? new Set();
    set.add(on);
    listeners.set(key, set);
    return () => {
      set.delete(on);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const save = useCallback(
    (nv: T) => {
      try {
        localStorage.setItem(key, JSON.stringify(nv));
      } catch {
        /* 저장 공간이 없으면 이번 화면에서만 */
      }
      setV(nv);
      notify(key);
    },
    [key],
  );
  return [v, save];
}

export interface PriceAlert {
  ticker: string;
  price: number;
  /** 만들 때 가격보다 위면 'up' (그 가격 이상이 되면 알림) */
  dir: 'up' | 'down';
  created: number;
}

export const useWatchlist = () => useStored<string[]>('nacsq.watch', []);
export const useAlerts = () => useStored<PriceAlert[]>('nacsq.alerts', []);
/** 종목 차트 모양. 종목 화면의 전환 버튼과 설정 화면이 같은 값을 쓴다 */
export const useChartKind = () => useStored<'candle' | 'line'>('nacsq.chartKind', 'line');
export type Theme = 'light' | 'dark';
/** 화면 전체 밝은/어두운 모드. 모든 화면이 이 값 하나를 따른다 (index.html이 첫 그리기 전에 미리 적용) */
export const THEME_KEY = 'nacsq.theme';
export const useTheme = () => useStored<Theme>(THEME_KEY, 'dark');

/** <html data-theme>와 주소창 색을 맞춘다 */
export function applyTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
  document.documentElement.style.colorScheme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#ffffff' : '#17171c');
}

/** 켜 두면 기기의 밝은/어두운 설정을 따라간다 */
const AUTO_KEY = 'nacsq.themeAuto';
export const useThemeAuto = () => useStored<boolean>(AUTO_KEY, false);
const lightQuery = () => window.matchMedia('(prefers-color-scheme: light)');

/** 기기 설정을 따르는 중이면 지금 값을 맞추고, 기기 설정이 바뀔 때마다 다시 맞춘다 */
export function useSystemTheme(): void {
  const [auto] = useThemeAuto();
  const [, setTheme] = useTheme();
  useEffect(() => {
    if (!auto) return;
    const q = lightQuery();
    const on = () => setTheme(q.matches ? 'light' : 'dark');
    on();
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, [auto, setTheme]);
}

/** 등락 색: kr = 상승 빨강·하락 파랑, us = 상승 초록·하락 빨강 (색은 tone/updown.css) */
export type UpDown = 'kr' | 'us';
const UPDOWN_KEY = 'nacsq.updown';
export const useUpDown = () => useStored<UpDown>(UPDOWN_KEY, 'kr');
/** 흐르는 지표 띠, 가격 깜빡임 같은 움직임 */
const MOTION_KEY = 'nacsq.motion';
export const useMotion = () => useStored<boolean>(MOTION_KEY, true);

/** 등락 색과 움직임 설정을 <html>에 반영한다 */
export function useLook(): void {
  const [ud] = useUpDown();
  const [motion] = useMotion();
  useEffect(() => {
    document.documentElement.dataset.updown = ud;
    document.documentElement.dataset.motion = motion ? 'on' : 'off';
  }, [ud, motion]);
}

/** 주소에 탭이 없이 열었을 때 처음 보여 줄 화면 */
export const START_PAGES = [
  { hash: '#/', label: '시장' },
  { hash: '#/rank', label: '실시간 순위' },
  { hash: '#/map', label: '히트맵' },
  { hash: '#/news', label: '뉴스' },
  { hash: '#/earn', label: '실적' },
  { hash: '#/cal', label: '캘린더' },
  { hash: '#/nux', label: '커뮤니티' },
  { hash: '#/etf', label: 'ETF' },
  { hash: '#/chiral', label: '카이랄 네트워크' },
  { hash: '#/inst', label: '기관 공시' },
  { hash: '#/ipo', label: '신규상장' },
  { hash: '#/macro', label: '매크로' },
  { hash: '#/brief', label: '리포트' },
];
const START_KEY = 'nacsq.start';
export const useStartPage = () => useStored<string>(START_KEY, '#/');
/** 첫 화면을 그리기 전에 한 번 부른다 */
export function openStartPage(): void {
  if (location.hash) return;
  const h = read(START_KEY, '#/');
  if (h !== '#/' && START_PAGES.some((p) => p.hash === h)) history.replaceState(null, '', h);
}

const PRICE_ALERT_KEY = 'nacsq.notify.price';
const BREAKING_KEY = 'nacsq.notify.breaking';
const AWAY_KEY = 'nacsq.away';
/** 가격 알림을 화면에 띄울지 */
export const usePriceAlertOn = () => useStored<boolean>(PRICE_ALERT_KEY, true);
/** 속보가 나오면 화면에 띄울지 */
export const useBreakingOn = () => useStored<boolean>(BREAKING_KEY, false);
/** 다시 들어왔을 때 "자리 비운 사이" 요약을 띄울지 */
export const useAwayOn = () => useStored<boolean>(AWAY_KEY, true);

/** 설정만 처음 값으로. 관심 종목·가격 알림 목록·로고·계좌는 그대로 둔다 */
export function resetSettings(): void {
  for (const k of [THEME_KEY, AUTO_KEY, UPDOWN_KEY, MOTION_KEY, START_KEY, PRICE_ALERT_KEY, BREAKING_KEY, AWAY_KEY, 'nacsq.chartKind']) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* 저장소를 못 쓰는 브라우저 */
    }
    notify(k);
  }
}
