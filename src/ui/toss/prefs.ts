// 종목 화면 개인 설정: 관심 종목(하트), 가격 알림(종), 차트 모양, 밝은/어두운 화면. 이 기기 브라우저에 저장한다.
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
      listeners.get(key)?.forEach((f) => f());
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
export const useTheme = () => useStored<'light' | 'dark'>('nacsq.stockTheme', 'light');
