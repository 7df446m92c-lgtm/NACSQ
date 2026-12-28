// 화면을 떠났다 돌아와도 고른 탭·필터가 그대로 남는 상태와, 뒤로 가기 때 보던 자리로 돌아가는 스크롤.
// 앱을 새로 열면 처음 상태로 돌아간다 (기기에 저장하지 않는다).
import { useCallback, useState } from 'react';

const store = new Map<string, unknown>();

/** useState와 같지만, 다른 화면에 다녀와도 값이 남는다 */
export function useKept<T>(key: string, init: T | (() => T)): [T, (v: T | ((p: T) => T)) => void] {
  const [v, setV] = useState<T>(() => (store.has(key) ? (store.get(key) as T) : init instanceof Function ? init() : init));
  const set = useCallback(
    (x: T | ((p: T) => T)) =>
      setV((p) => {
        const n = x instanceof Function ? x(p) : x;
        store.set(key, n);
        return n;
      }),
    [key],
  );
  return [v, set];
}

const spots = new Map<number, number>();
let entry = 0;

/** 방문 기록 한 칸마다 번호를 붙여 두고, 이미 번호가 있으면(뒤로·앞으로 가기) 그때 보던 높이를 돌려준다 */
function mark(): number {
  const k = history.state?.spot as number | undefined;
  if (k !== undefined && spots.has(k)) return spots.get(k)!;
  // 새로고침한 뒤에도 예전 번호와 겹치지 않게 시각으로 시작한다
  entry = Math.max(entry + 1, Date.now());
  spots.set(entry, 0);
  history.replaceState({ ...history.state, spot: entry }, '');
  return 0;
}

/** 스크롤 위치 기억을 시작한다. 돌려준 go()를 화면이 바뀔 때마다 부른다 */
export function keepScroll(): { go: () => void; stop: () => void } {
  history.scrollRestoration = 'manual';
  mark();
  let raf = 0;
  const cancel = () => cancelAnimationFrame(raf);
  const on = () => {
    const k = history.state?.spot as number | undefined;
    if (k !== undefined) spots.set(k, window.scrollY);
  };
  // 사용자가 직접 움직이기 시작하면 자리를 되돌리지 않는다
  const acts = ['touchstart', 'wheel', 'keydown', 'mousedown'] as const;
  window.addEventListener('scroll', on, { passive: true });
  for (const a of acts) window.addEventListener(a, cancel, { passive: true });
  return {
    go() {
      cancel();
      const y = mark();
      window.scrollTo(0, 0);
      if (!y) return;
      // 목록은 조금 늦게 채워지므로, 그 높이까지 내려갈 수 있을 때까지 잠깐 기다린다
      const until = performance.now() + 1500;
      const step = () => {
        window.scrollTo(0, y);
        if (Math.abs(window.scrollY - y) > 2 && performance.now() < until) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(() => (raf = requestAnimationFrame(step)));
    },
    stop() {
      cancel();
      window.removeEventListener('scroll', on);
      for (const a of acts) window.removeEventListener(a, cancel);
    },
  };
}
