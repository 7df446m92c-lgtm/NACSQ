// 화면에 window.nacsqDesktop 을 열어 준다 (저장 파일 쓰기·읽기·폴더 열기만)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nacsqDesktop', {
  saveFile: (json) => ipcRenderer.invoke('nacsq:save', json),
  loadFile: () => ipcRenderer.invoke('nacsq:load'),
  openFolder: () => ipcRenderer.invoke('nacsq:open-folder'),
  saveDir: ipcRenderer.sendSync('nacsq:save-dir'),
});
