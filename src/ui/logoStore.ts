// 사용자가 직접 고른 종목 로고. 이 기기(브라우저·PC 프로그램) 안에만 저장하고 저장소·서버로는 보내지 않는다.
// 그림은 160×160으로 줄여 data URL로 localStorage에 둔다 (한 장 약 10~30KB).

import { matchTicker } from './logoMatch';
import { readZip, writeZip } from './zip';

const KEY = 'nacsq-logos';
const EVT = 'nacsq-logos-changed';

function read(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export function customLogo(ticker: string): string | undefined {
  return read()[ticker];
}

export function customLogos(): Record<string, string> {
  return read();
}

function write(m: Record<string, string>) {
  localStorage.setItem(KEY, JSON.stringify(m));
  window.dispatchEvent(new Event(EVT));
}

export function removeLogo(ticker: string) {
  const m = read();
  delete m[ticker];
  write(m);
}

export function clearLogos() {
  write({});
}

export function onLogosChanged(fn: () => void): () => void {
  window.addEventListener(EVT, fn);
  const st = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener('storage', st);
  return () => {
    window.removeEventListener(EVT, fn);
    window.removeEventListener('storage', st);
  };
}

const S = 160;
/** PNG가 이보다 크면(사진 등) 흰 바탕 JPEG로 바꿔 기기 저장 한도(약 5MB) 안에 30곳이 다 들어가게 한다 */
const MAX_URL = 40_000;

function dataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(new Error('그림을 읽을 수 없어요'));
    r.readAsDataURL(b);
  });
}

/** 그림을 정사각 160px(비율 유지, 가운데) data URL로 바꾼다 */
async function toLogo(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('그림을 읽을 수 없어요'));
      i.src = url;
    });
    const w = img.naturalWidth || S;
    const h = img.naturalHeight || S;
    // 내보낸 로고를 다시 불러온 경우: 이미 맞는 크기라 그대로 둔다
    if (w === S && h === S && /^image\/(png|jpeg)$/.test(file.type) && file.size * 1.4 < MAX_URL) return await dataUrl(file);
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d')!;
    const k = Math.min(S / w, S / h);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (S - w * k) / 2, (S - h * k) / 2, w * k, h * k);
    const png = c.toDataURL('image/png');
    if (png.length <= MAX_URL) return png;
    // 화면에서도 로고 뒤는 흰색(.co-img)이라 보이는 모습은 같다
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, S, S);
    return c.toDataURL('image/jpeg', 0.92);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function save(add: Record<string, string>) {
  try {
    write({ ...read(), ...add });
  } catch {
    throw new Error('기기 저장 공간이 부족해요');
  }
}

export async function setLogoFromFile(ticker: string, file: Blob): Promise<void> {
  save({ [ticker]: await toLogo(file) });
}

export interface ImportResult {
  /** 로고가 들어간 종목 */
  done: string[];
  /** 이름만으로 회사를 정하지 못한 그림. 사용자가 직접 고른다 */
  pending: { name: string; file: Blob }[];
  /** 그림으로 열리지 않은 파일 */
  failed: string[];
}

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
};
const typeOf = (name: string) => TYPES[name.split('.').pop()!.toLowerCase()];
const baseName = (p: string) => p.split('/').pop()!.normalize('NFC');

/** 그림 여러 장이나 zip을 받아 파일 이름으로 회사를 찾아 한꺼번에 저장한다 */
export async function importLogos(files: File[]): Promise<ImportResult> {
  const imgs: { name: string; file: Blob }[] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name) || /zip/.test(f.type)) {
      // 맥이 만든 zip에 섞이는 __MACOSX/._파일은 그림이 아니다
      const es = await readZip(await f.arrayBuffer(), (n) => !!typeOf(n) && !baseName(n).startsWith('.'));
      for (const e of es) imgs.push({ name: baseName(e.name), file: new Blob([e.data], { type: typeOf(e.name) }) });
    } else {
      imgs.push({ name: baseName(f.name), file: f });
    }
  }
  const add: Record<string, string> = {};
  const r: ImportResult = { done: [], pending: [], failed: [] };
  for (const im of imgs) {
    let url: string;
    try {
      url = await toLogo(im.file);
    } catch {
      r.failed.push(im.name);
      continue;
    }
    const t = matchTicker(im.name);
    // 같은 회사 그림이 두 장이면 먼저 온 것을 쓰고 나머지는 사용자가 고르게 둔다
    if (t && !add[t]) add[t] = url;
    else r.pending.push(im);
  }
  r.done = Object.keys(add);
  if (r.done.length) save(add);
  return r;
}

/** 지금 넣어 둔 로고를 티커 이름의 zip 하나로 묶는다 */
export async function exportLogos(): Promise<Blob> {
  const es = Object.entries(read()).map(([t, url]) => {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    return { name: `${t}.${url.startsWith('data:image/jpeg') ? 'jpg' : 'png'}`, data: Uint8Array.from(bin, (c) => c.charCodeAt(0)) };
  });
  return writeZip(es);
}
