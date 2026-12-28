// 밝은 화면(라이트 모드) 자동 생성.
// 어두운 화면 CSS(styles.css, hud.css, panel.css)의 색 관련 선언마다 `:root[data-theme="light"]` 짝을 만들어 파일 끝에 붙인다.
// 색은 OKLab에서 밝기를 뒤집는다: 어두운 바탕 → 밝은 바탕, 밝은 글자 → 어두운 글자, 진한 포인트 색은 흰 바탕에서 읽히게 조금 어둡게.
// 같은 규칙에 같은 접두어를 붙이므로 어두운 화면에서 이기던 규칙이 밝은 화면에서도 그대로 이긴다.
// 토스식 종목 화면(toss.css)은 자체 밝은/어두운 색이 있어서 여기서 다루지 않는다.

export const LIGHT = ':root[data-theme="light"]';

// ── 색 변환 ──
type RGBA = [number, number, number, number];

const srgbToLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linToSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function toOklab([r, g, b]: RGBA): [number, number, number] {
  const R = srgbToLin(r / 255);
  const G = srgbToLin(g / 255);
  const B = srgbToLin(b / 255);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function fromOklab(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const to = (v: number) => Math.round(Math.min(1, Math.max(0, linToSrgb(Math.max(0, v)))) * 255);
  return [to(R), to(G), to(B)];
}

/** 무채색 계열 밝기 뒤집기 (바탕·글자·테두리) */
// 가장 어두운 바닥(배경)은 옅은 회색, 그보다 조금 밝은 패널은 흰색이 되게 살짝 꺾는다 (밝은 화면은 흰 카드가 회색 바닥 위에 뜬다)
const CURVE: [number, number][] = [
  [0, 0.95],
  [0.15, 0.962],
  [0.165, 0.998],
  [0.18, 0.995],
  [0.2, 0.975],
  [0.25, 0.915],
  [0.3, 0.87],
  [0.4, 0.78],
  [0.55, 0.58],
  [0.7, 0.45],
  [0.85, 0.32],
  [0.93, 0.24],
  [1, 0.16],
];
function flip(L: number): number {
  for (let k = 1; k < CURVE.length; k++) {
    const [x1, y1] = CURVE[k];
    const [x0, y0] = CURVE[k - 1];
    if (L <= x1) return y0 + ((L - x0) / (x1 - x0)) * (y1 - y0);
  }
  return CURVE[CURVE.length - 1][1];
}

export function mapRgba(c: RGBA): RGBA {
  const [L, a, b] = toOklab(c);
  const C = Math.hypot(a, b);
  let L2: number;
  let k = 1;
  if (C >= 0.09 && L >= 0.45) {
    // 또렷한 포인트 색(상승 빨강·하락 파랑·주황 등): 색은 두고 흰 바탕에서 읽히게만 어둡게
    L2 = Math.min(L, 0.6);
  } else if (L < 0.4) {
    // 어두운 바탕(색이 살짝 섞인 것 포함): 밝은 바탕으로, 색기는 줄인다
    L2 = flip(L);
    k = 0.45;
  } else {
    L2 = flip(L);
    k = 0.85;
  }
  const [r, g, bb] = fromOklab(L2, a * k, b * k);
  return [r, g, bb, c[3]];
}

function parseColor(s: string): RGBA | null {
  const t = s.trim().toLowerCase();
  if (t === 'white') return [255, 255, 255, 1];
  if (t === 'black') return [0, 0, 0, 1];
  if (t.startsWith('#')) {
    const h = t.slice(1);
    const x = (i: number, n: number) => parseInt(n === 1 ? h[i] + h[i] : h.slice(i, i + 2), 16);
    if (h.length === 3 || h.length === 4) return [x(0, 1), x(1, 1), x(2, 1), h.length === 4 ? x(3, 1) / 255 : 1];
    if (h.length === 6 || h.length === 8) return [x(0, 2), x(2, 2), x(4, 2), h.length === 8 ? x(6, 2) / 255 : 1];
    return null;
  }
  const m = /^rgba?\(([^)]*)\)$/.exec(t);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const ch = (p: string) => (p.endsWith('%') ? (parseFloat(p) / 100) * 255 : parseFloat(p));
    const al = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    return [ch(parts[0]), ch(parts[1]), ch(parts[2]), al];
  }
  return null;
}

function fmt([r, g, b, a]: RGBA): string {
  if (a >= 1) return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
}

const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b/g;

/** 값 안의 색을 모두 밝은 화면 색으로 바꾼다 */
export function lightValue(v: string): string {
  return v.replace(COLOR_RE, (s) => {
    const c = parseColor(s);
    return c ? fmt(mapRgba(c)) : s;
  });
}

/** 색 하나 (JS에서 쓰는 색) */
export function lightColor(s: string): string {
  const c = parseColor(s);
  return c ? fmt(mapRgba(c)) : s;
}

// ── CSS 읽기 ──
const COLOR_PROP = /^(--|color$|background|border(?!-radius|-width|-style|-collapse|-spacing)|box-shadow|text-shadow|outline-color|outline$|fill$|stroke$|caret-color|accent-color|text-decoration-color|column-rule-color|filter$|-webkit-text-fill-color|-webkit-text-stroke)/;

function stripComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** 최상위 기준으로 구분자 나누기 (괄호·따옴표 안은 건너뜀) */
function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let q: string | null = null;
  let cur = '';
  for (const ch of s) {
    if (q) {
      cur += ch;
      if (ch === q) q = null;
      continue;
    }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === sep && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

interface Block {
  prelude: string;
  body: string;
}

/** `prelude { body }` 묶음들로 나눈다 */
function blocks(s: string): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf('{', i);
    if (open < 0) break;
    const prelude = s.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    let q: string | null = null;
    for (; j < s.length && depth > 0; j++) {
      const ch = s[j];
      if (q) {
        if (ch === q) q = null;
      } else if (ch === '"' || ch === "'") q = ch;
      else if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    out.push({ prelude: prelude.replace(/^[^{}]*;/, '').trim(), body: s.slice(open + 1, j - 1) });
    i = j;
  }
  return out;
}

function prefixSelector(sel: string): string {
  return splitTop(sel, ',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      if (x.startsWith(':root')) return LIGHT + x.slice(5);
      if (/^html\b/.test(x)) return LIGHT + x.slice(4);
      return `${LIGHT} ${x}`;
    })
    .join(',\n');
}

function lightRules(css: string): string {
  let out = '';
  for (const b of blocks(css)) {
    if (b.prelude.startsWith('@media') || b.prelude.startsWith('@supports')) {
      const inner = lightRules(b.body);
      if (inner.trim()) out += `${b.prelude} {\n${inner}}\n`;
      continue;
    }
    if (b.prelude.startsWith('@')) continue; // @keyframes, @font-face
    const decls = splitTop(b.body, ';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const c = d.indexOf(':');
        if (c < 0) return null;
        const prop = d.slice(0, c).trim().toLowerCase();
        if (!COLOR_PROP.test(prop)) return null;
        return `  ${d.slice(0, c).trim()}: ${lightValue(d.slice(c + 1).trim())};`;
      })
      .filter((d): d is string => !!d);
    if (decls.length) out += `${prefixSelector(b.prelude)} {\n${decls.join('\n')}\n}\n`;
  }
  return out;
}

/** 어두운 화면 CSS 뒤에 밝은 화면 짝 규칙을 붙인다 */
export function withLightTheme(css: string): string {
  return `${css}\n/* ── 밝은 화면 (자동 생성) ── */\n${lightRules(stripComments(css))}`;
}
