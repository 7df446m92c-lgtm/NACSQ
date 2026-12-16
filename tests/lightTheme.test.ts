import { describe, expect, it } from 'vitest';
import { lightColor, withLightTheme, LIGHT } from '../scripts/lightTheme';

describe('밝은 화면 자동 생성', () => {
  it('어두운 바탕은 밝게, 밝은 글자는 어둡게, 포인트 색은 색을 유지', () => {
    const lum = (hex: string) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
    expect(lum(lightColor('#0b0810'))).toBeGreaterThan(700);
    expect(lum(lightColor('#ddd7e6'))).toBeLessThan(200);
    const up = lightColor('#ff5d6c');
    expect(parseInt(up.slice(1, 3), 16)).toBeGreaterThan(parseInt(up.slice(5, 7), 16));
  });
  it('색 선언마다 짝 규칙을 만들고 @media 안도 따라간다', () => {
    const css = `:root{--bg:#0b0810}\n.a,.b:hover{color:#fff;padding:4px}\n@media (max-width:900px){.c{background:rgba(0,0,0,.5)}}\n@keyframes k{from{color:red}}`;
    const out = withLightTheme(css);
    expect(out).toContain(`${LIGHT} {\n  --bg:`);
    expect(out).toContain(`${LIGHT} .a,\n${LIGHT} .b:hover {\n  color: #`);
    expect(out).not.toMatch(/padding: 4px;\n}\n.*LIGHT/);
    expect(out).toMatch(/@media \(max-width:900px\) \{\n:root\[data-theme="light"\] \.c/);
  });
});
