// 지도처럼 두 손가락으로 벌려 확대하고 한 손가락으로 옮기는 조작. PC는 마우스 휠(트랙패드 벌리기)과 끌기.
// 화면을 통째로 늘리지 않고 배율만 알려 준다. 칸은 그 배율로 다시 놓이므로 글자가 흐려지지 않고 새로 나타난다.
import { useCallback, useEffect, useRef, type MouseEvent, type RefObject } from 'react';
import { useKept } from '../kept';

export interface Zoom {
  /** 배율 (1 = 전체 보기) */
  k: number;
  /** 옮긴 거리 (px, 0 이하) */
  x: number;
  y: number;
}
export const MAX_ZOOM = 8;
/** 휠 신호가 이만큼 끊기면 새로 굴린 것으로 본다 (ms) */
const WHEEL_GAP = 200;
const HOME: Zoom = { k: 1, x: 0, y: 0 };

export function useZoom(key: string, box: RefObject<HTMLElement | null>, dim: { w: number; h: number }, pad: number) {
  const [z, setZ] = useKept<Zoom>(key, HOME);
  const cur = useRef(z);
  const raf = useRef(0);
  const dragged = useRef(false);
  /** 부드럽게 움직이는 중인 확대의 번호. 다른 조작이 시작되면 올려서 멈춘다 */
  const run = useRef(0);
  const size = useRef(dim);
  size.current = dim;

  const put = useCallback(
    (n: Zoom) => {
      const { w, h } = size.current;
      const k = Math.min(MAX_ZOOM, Math.max(1, n.k));
      const lim = (v: number, d: number) => Math.min(0, Math.max((d + pad * 2) * (1 - k), v));
      cur.current = { k, x: lim(n.x, w), y: lim(n.y, h) };
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(() => setZ(cur.current));
    },
    [pad, setZ],
  );

  /** 화면의 점 (px,py)를 제자리에 두고 배율을 바꾼다 */
  const at = useCallback(
    (from: Zoom, k2: number, px: number, py: number) => {
      const k = Math.min(MAX_ZOOM, Math.max(1, k2));
      const mv = (p: number, t: number) => p + pad - ((p + pad - t) * k) / from.k;
      return { k, x: mv(px, from.x), y: mv(py, from.y) };
    },
    [pad],
  );

  /** 단추: 가운데를 기준으로 부드럽게 */
  const to = useCallback(
    (k2: number) => {
      const from = cur.current;
      const { w, h } = size.current;
      const t0 = performance.now();
      const id = ++run.current;
      const step = () => {
        if (id !== run.current) return;
        const p = Math.min(1, (performance.now() - t0) / 180);
        put(at(from, from.k * Math.pow(k2 / from.k, 1 - (1 - p) ** 2), w / 2, h / 2));
        if (p < 1) setTimeout(step, 16);
      };
      step();
    },
    [at, put],
  );

  // 화면 크기가 바뀌면 벗어난 만큼 되돌린다
  useEffect(() => put(cur.current), [dim, put]);
  useEffect(
    () => () => {
      run.current++;
      cancelAnimationFrame(raf.current);
    },
    [],
  );

  useEffect(() => {
    const el = box.current!;
    const spot = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      return [cx - r.left, cy - r.top] as const;
    };
    let from = HOME;
    let mode: 'pinch' | 'pan' | null = null;
    let sx = 0;
    let sy = 0;
    let gap = 1;
    let page = 0;
    const begin = (ts: TouchList) => {
      from = cur.current;
      mode = null;
      if (ts.length >= 2) {
        mode = 'pinch';
        [sx, sy] = spot((ts[0].clientX + ts[1].clientX) / 2, (ts[0].clientY + ts[1].clientY) / 2);
        gap = Math.max(20, Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY));
      } else if (ts.length === 1 && from.k > 1) {
        mode = 'pan';
        [sx, sy] = [ts[0].clientX, ts[0].clientY];
        page = window.scrollY;
      }
    };
    const start = (e: TouchEvent) => {
      run.current++;
      if (e.touches.length === 1) dragged.current = false;
      begin(e.touches);
      if (mode === 'pinch') {
        dragged.current = true;
        if (e.cancelable) e.preventDefault();
      }
    };
    const move = (e: TouchEvent) => {
      if (!mode) return;
      if (e.cancelable) e.preventDefault();
      const ts = e.touches;
      if (mode === 'pinch' && ts.length >= 2) {
        const [mx, my] = spot((ts[0].clientX + ts[1].clientX) / 2, (ts[0].clientY + ts[1].clientY) / 2);
        const d = Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY);
        const n = at(from, from.k * (d / gap), sx, sy);
        put({ k: n.k, x: n.x + mx - sx, y: n.y + my - sy });
      } else if (mode === 'pan') {
        const dx = ts[0].clientX - sx;
        const dy = ts[0].clientY - sy;
        if (!dragged.current && Math.hypot(dx, dy) < 6) return;
        dragged.current = true;
        put({ k: from.k, x: from.x + dx, y: from.y + dy });
        // 위아래 끝까지 간 뒤에는 남은 만큼 화면이 넘어간다 (지도에 갇히지 않게)
        const over = from.y + dy - cur.current.y;
        if (over) window.scrollTo(0, page - over);
      }
    };
    const end = (e: TouchEvent) => begin(e.touches);
    // 휠: 위로 굴리면 확대, 아래로 굴리면 축소. 가리킨 자리가 그대로 있다.
    // 전체 보기에서 아래로 굴리거나 화면을 넘기던 휠이 지도 위로 들어온 때는 화면이 넘어가게 둔다.
    let goal = 1;
    let easing = 0;
    let spun = { t: 0, up: false, zoom: false };
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
      const pinch = e.ctrlKey || e.metaKey;
      const up = e.deltaY < 0;
      const now = performance.now();
      const same = now - spun.t < WHEEL_GAP;
      let zoom = pinch || up || cur.current.k > 1.001;
      // 이어서 굴리는 동안에는 하던 일을 계속한다: 축소가 끝나도 화면이 튀지 않고, 넘기던 화면이 확대로 바뀌지 않는다
      if (!pinch && same && (spun.zoom || spun.up === up)) zoom = spun.zoom;
      spun = { t: now, up, zoom };
      if (!zoom) return;
      e.preventDefault();
      const [px, py] = spot(e.clientX, e.clientY);
      const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1);
      const by = Math.exp(-Math.max(-0.3, Math.min(0.3, dy * (pinch ? 0.012 : 0.003))));
      goal = Math.min(MAX_ZOOM, Math.max(1, (easing && easing === run.current ? goal : cur.current.k) * by));
      const id = (easing = ++run.current);
      const step = () => {
        if (id !== run.current) return;
        const k = cur.current.k;
        const done = Math.abs(goal / k - 1) < 0.004;
        put(at(cur.current, done ? goal : k * Math.pow(goal / k, 0.35), px, py));
        if (done) easing = 0;
        else setTimeout(step, 16);
      };
      step();
    };
    // 지도 밖에서 화면을 넘기던 휠
    const outside = (e: WheelEvent) => {
      if (!el.contains(e.target as Node)) spun = { t: performance.now(), up: e.deltaY < 0, zoom: false };
    };
    // 마우스로 끌기
    const down = (e: globalThis.MouseEvent) => {
      dragged.current = false;
      run.current++;
      if (e.button !== 0 || cur.current.k <= 1) return;
      const z0 = cur.current;
      const drag = (m: globalThis.MouseEvent) => {
        const dx = m.clientX - e.clientX;
        const dy = m.clientY - e.clientY;
        if (!dragged.current && Math.hypot(dx, dy) < 5) return;
        dragged.current = true;
        put({ k: z0.k, x: z0.x + dx, y: z0.y + dy });
      };
      window.addEventListener('mousemove', drag);
      window.addEventListener('mouseup', () => window.removeEventListener('mousemove', drag), { once: true });
    };
    // 아이폰 사파리의 화면 전체 확대를 막는다
    const stop = (e: Event) => e.preventDefault();
    const hard = { passive: false } as const;
    el.addEventListener('touchstart', start, hard);
    el.addEventListener('touchmove', move, hard);
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    el.addEventListener('wheel', wheel, hard);
    window.addEventListener('wheel', outside, { passive: true });
    el.addEventListener('mousedown', down);
    el.addEventListener('gesturestart', stop, hard);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('wheel', outside);
      el.removeEventListener('mousedown', down);
      el.removeEventListener('gesturestart', stop);
    };
  }, [at, box, put]);

  /** 끌거나 벌린 뒤에 손을 떼면 종목이 열리지 않게 한다 */
  const onClickCapture = useCallback((e: MouseEvent) => {
    if (!dragged.current) return;
    e.stopPropagation();
    e.preventDefault();
    dragged.current = false;
  }, []);

  return { z, to, onClickCapture };
}
