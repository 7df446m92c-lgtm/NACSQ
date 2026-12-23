import { describe, expect, it } from 'vitest';
import { ALL_COMPANIES } from '../src/engine/data/companies';
import { PROFILES } from '../src/engine/data/profiles';
import { matchTicker } from '../src/ui/logoMatch';
import { readZip, writeZip } from '../src/ui/zip';

describe('로고 한 번에 불러오기', () => {
  it('모든 회사를 티커·한글 이름·영문 이름 파일로 알아본다', () => {
    for (const c of ALL_COMPANIES) {
      for (const n of [`${c.ticker}.png`, `${c.ticker.toLowerCase()}_logo.PNG`, `${c.name}.jpg`, `${c.name.normalize('NFD')} 로고.png`, `${PROFILES[c.ticker].en}.svg`, `${PROFILES[c.ticker].en.replace(/\W+/g, '-')}-logo.webp`]) {
        expect(matchTicker(n), n).toBe(c.ticker);
      }
    }
  });

  it('흔한 표기는 알아보고, 모르거나 둘 이상이면 정하지 않는다', () => {
    expect(matchTicker('엄브렐라 로고.png')).toBe('UMBR');
    expect(matchTicker('InGen_logo.png')).toBe('INGT');
    expect(matchTicker('로고모음/WYLT.png')).toBe('WYLT');
    for (const n of ['IMG_1234.jpg', 'image.png', 'STRK-WAYN.png', 'stark vs wayne.png']) expect(matchTicker(n), n).toBeUndefined();
  });

  it('zip으로 묶었다가 풀면 그대로다', async () => {
    const data = new Uint8Array([1, 2, 3, 250]);
    const buf = await writeZip([{ name: 'STRK.png', data }, { name: '웨인.jpg', data: new Uint8Array(0) }]).arrayBuffer();
    const r = await readZip(buf, () => true);
    expect(r.map((e) => e.name)).toEqual(['STRK.png', '웨인.jpg']);
    expect([...r[0].data]).toEqual([...data]);
  });

  it('zip이 아니면 알려 준다', async () => {
    await expect(readZip(new ArrayBuffer(100), () => true)).rejects.toThrow('압축 파일');
  });
});
