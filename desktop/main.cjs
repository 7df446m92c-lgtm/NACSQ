// NACSQ PC 프로그램 (Electron). 웹과 같은 화면·엔진을 그대로 띄우고, 진행 상황을 PC 문서 폴더의 저장 파일에 남긴다.
// - 시장은 공용 세계라 웹(폰)과 같은 시세가 보인다.
// - 저장 파일: 문서/NACSQ/nacsq-save.json (직전 3개는 .bak1~3으로 보관)
const { app, BrowserWindow, ipcMain, protocol, net, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const APP_DIR = path.join(__dirname, 'app');
const SAVE_DIR = path.join(app.getPath('documents'), 'NACSQ');
const SAVE_FILE = path.join(SAVE_DIR, 'nacsq-save.json');

// file:// 에서는 모듈 워커가 막히므로 app:// 로 화면 파일을 내보낸다
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

async function writeSave(json) {
  await fs.mkdir(SAVE_DIR, { recursive: true });
  // 이전 저장을 .bak1 → .bak2 → .bak3 로 밀어 둔다
  for (let k = 2; k >= 1; k--) await fs.rename(`${SAVE_FILE}.bak${k}`, `${SAVE_FILE}.bak${k + 1}`).catch(() => {});
  await fs.rename(SAVE_FILE, `${SAVE_FILE}.bak1`).catch(() => {});
  // 쓰는 중에 꺼져도 파일이 깨지지 않게 임시 파일에 쓰고 바꾼다
  await fs.writeFile(`${SAVE_FILE}.tmp`, json, 'utf8');
  await fs.rename(`${SAVE_FILE}.tmp`, SAVE_FILE);
  return SAVE_FILE;
}

async function readSave() {
  for (const f of [SAVE_FILE, `${SAVE_FILE}.bak1`, `${SAVE_FILE}.bak2`, `${SAVE_FILE}.bak3`]) {
    try {
      const raw = await fs.readFile(f, 'utf8');
      JSON.parse(raw);
      return raw;
    } catch {
      /* 다음 백업 */
    }
  }
  return null;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#07090d',
    title: 'NACSQ',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.loadURL('app://nacsq/index.html');
  // 바깥 링크는 기본 브라우저로
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(APP_DIR, decodeURIComponent(pathname)));
    if (!file.startsWith(APP_DIR)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  ipcMain.handle('nacsq:save', (_e, json) => writeSave(String(json)));
  ipcMain.handle('nacsq:load', () => readSave());
  ipcMain.handle('nacsq:open-folder', async () => {
    await fs.mkdir(SAVE_DIR, { recursive: true });
    await shell.openPath(SAVE_DIR);
  });
  ipcMain.on('nacsq:save-dir', (e) => (e.returnValue = SAVE_DIR));
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on('window-all-closed', () => app.quit());
