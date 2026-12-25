import { afterEach, describe, expect, it, vi } from 'vitest';
import { START_PAGES, openStartPage } from '../src/ui/toss/prefs';

function open(hash: string, saved?: unknown): string | null {
  let to: string | null = null;
  vi.stubGlobal('localStorage', { getItem: () => (saved === undefined ? null : JSON.stringify(saved)) });
  vi.stubGlobal('location', { hash });
  vi.stubGlobal('history', { replaceState: (_a: unknown, _b: string, h: string) => (to = h) });
  openStartPage();
  return to;
}

describe('시작 화면 설정', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('고른 화면으로 시작하고, 주소에 화면이 있으면 그 주소를 따른다', () => {
    expect(open('', '#/rank')).toBe('#/rank');
    expect(open('#/news', '#/rank')).toBeNull();
    expect(open('#/', '#/rank')).toBeNull();
  });
  it('고르지 않았거나 없는 화면이면 메인으로 둔다', () => {
    expect(open('')).toBeNull();
    expect(open('', '#/none')).toBeNull();
    expect(START_PAGES[0].hash).toBe('#/');
  });
});
