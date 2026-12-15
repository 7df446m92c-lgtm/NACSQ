// PC 프로그램(데스크톱 앱)일 때만 있는 기능: 저장 파일을 PC 문서 폴더에 쓰고 읽는다.
// 웹에서는 window.nacsqDesktop이 없으므로 아무 일도 하지 않는다.
import type { SaveFile } from '../worker/protocol';

export interface DesktopBridge {
  /** 저장 파일을 쓴다. 저장된 경로를 돌려준다 */
  saveFile(json: string): Promise<string>;
  /** 저장 파일을 읽는다. 없으면 null */
  loadFile(): Promise<string | null>;
  /** 저장 폴더를 탐색기로 연다 */
  openFolder(): Promise<void>;
  saveDir: string;
}

export const desktop: DesktopBridge | undefined = (globalThis as { nacsqDesktop?: DesktopBridge }).nacsqDesktop;

export async function loadDesktopSave(): Promise<SaveFile | undefined> {
  if (!desktop) return undefined;
  try {
    const raw = await desktop.loadFile();
    return raw ? (JSON.parse(raw) as SaveFile) : undefined;
  } catch {
    return undefined;
  }
}
