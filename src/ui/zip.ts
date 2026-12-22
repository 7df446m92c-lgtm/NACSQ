// 로고 묶음용 작은 zip 읽기·쓰기. 읽기는 무압축·deflate, 쓰기는 무압축만 쓴다 (그림은 이미 압축돼 있다).

export interface ZipEntry {
  name: string;
  data: Uint8Array<ArrayBuffer>;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
/** 풀었을 때 이보다 큰 파일은 로고로 보지 않고 건너뛴다 */
const MAX_ENTRY = 40e6;

/** 한국어 윈도우가 만든 zip은 파일 이름이 CP949, 맥은 표시 없는 UTF-8인 경우가 많다 */
function decodeName(b: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('euc-kr').decode(b);
  }
}

async function inflate(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === 'undefined') throw new Error('이 기기에서는 압축 파일을 풀 수 없어요. 압축을 풀고 그림을 여러 장 골라 주세요');
  const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** 압축 파일 안에서 keep이 고른 파일만 푼다 */
export async function readZip(buf: ArrayBuffer, keep: (name: string) => boolean): Promise<ZipEntry[]> {
  const v = new DataView(buf);
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== EOCD) e--;
  if (e < 0) throw new Error('압축 파일을 읽을 수 없어요');
  const out: ZipEntry[] = [];
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (p + 46 > buf.byteLength || v.getUint32(p, true) !== CENTRAL) throw new Error('압축 파일이 깨져 있어요');
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true);
    const at = v.getUint32(p + 42, true);
    const name = decodeName(new Uint8Array(buf, p + 46, nlen));
    p += 46 + nlen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (name.endsWith('/') || !keep(name) || usize > MAX_ENTRY) continue;
    if (flags & 1) throw new Error('암호가 걸린 압축 파일은 열 수 없어요');
    if (method !== 0 && method !== 8) throw new Error('지원하지 않는 압축 방식이에요. 일반 zip으로 다시 묶어 주세요');
    if (at + 30 > buf.byteLength || v.getUint32(at, true) !== LOCAL) throw new Error('압축 파일이 깨져 있어요');
    const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    if (start + csize > buf.byteLength) throw new Error('압축 파일이 깨져 있어요');
    const raw = new Uint8Array(buf, start, csize);
    out.push({ name, data: method === 8 ? await inflate(raw) : raw.slice() });
  }
  return out;
}

function crc32(b: Uint8Array): number {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
}

export function writeZip(entries: ZipEntry[]): Blob {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let off = 0;
  for (const { name, data } of entries) {
    const n = new TextEncoder().encode(name);
    const crc = crc32(data);
    // 로컬·중앙 머리글이 같이 쓰는 26바이트: 버전, UTF-8 표시, 무압축, 날짜(1980-01-01), 크기
    const common = (v: DataView, p: number) => {
      v.setUint16(p, 20, true);
      v.setUint16(p + 2, 0x800, true);
      v.setUint16(p + 8, 0x21, true);
      v.setUint32(p + 10, crc, true);
      v.setUint32(p + 14, data.length, true);
      v.setUint32(p + 18, data.length, true);
      v.setUint16(p + 22, n.length, true);
    };
    const l = new Uint8Array(30 + n.length);
    const lv = new DataView(l.buffer);
    lv.setUint32(0, LOCAL, true);
    common(lv, 4);
    l.set(n, 30);
    const c = new Uint8Array(46 + n.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, CENTRAL, true);
    cv.setUint16(4, 20, true);
    common(cv, 6);
    cv.setUint32(42, off, true);
    c.set(n, 46);
    parts.push(l, data as Uint8Array<ArrayBuffer>);
    central.push(c);
    off += l.length + data.length;
  }
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, EOCD, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, central.reduce((a, c) => a + c.length, 0), true);
  ev.setUint32(16, off, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
