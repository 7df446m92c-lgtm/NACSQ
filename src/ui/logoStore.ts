// 사용자가 직접 고른 종목 로고. 이 기기(브라우저·PC 프로그램) 안에만 저장하고 저장소·서버로는 보내지 않는다.
// 그림은 160×160으로 줄여 data URL로 localStorage에 둔다 (한 장 약 10~30KB).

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

/** 그림 파일을 정사각 160px로 맞춰(비율 유지, 가운데) 저장한다 */
export async function setLogoFromFile(ticker: string, file: File): Promise<void> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('그림을 읽을 수 없어요'));
      i.src = url;
    });
    const S = 160;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d')!;
    const w = img.naturalWidth || S;
    const h = img.naturalHeight || S;
    const k = Math.min(S / w, S / h);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (S - w * k) / 2, (S - h * k) / 2, w * k, h * k);
    const m = read();
    m[ticker] = c.toDataURL('image/png');
    try {
      write(m);
    } catch {
      throw new Error('기기 저장 공간이 부족해요');
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
