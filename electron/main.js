'use strict';

const { app, BrowserWindow, shell, dialog, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// Keep app data in %APPDATA%/TideMusic (clear, ASCII path). TIDE_USER_DATA is for automated tests.
app.setPath('userData', process.env.TIDE_USER_DATA || path.join(app.getPath('appData'), 'TideMusic'));
app.setName('TideMusic');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let serverHandle = null;
let mainWindow = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#071823',
    title: '听潮 TideMusic',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadURL(`http://127.0.0.1:${port}/`);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const u = new URL(url);
      if (u.hostname !== '127.0.0.1') {
        event.preventDefault();
        shell.openExternal(url);
      }
    } catch {}
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  if (process.env.TIDE_DEVTOOLS === '1') mainWindow.webContents.openDevTools();
}

app.whenReady().then(async () => {
  try {
    Menu.setApplicationMenu(null);
    const { startServer } = require(path.join(__dirname, '..', 'server', 'index.cjs'));
    const dataDir = path.join(app.getPath('userData'), 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    serverHandle = await startServer({ dataDir });
    createWindow(serverHandle.port);
  } catch (e) {
    console.error('[tide] startup failed', e);
    dialog.showErrorBox('听潮启动失败', String((e && e.stack) || e));
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  try { if (serverHandle && serverHandle.server) serverHandle.server.close(); } catch {}
  try { if (serverHandle && serverHandle.qqPort) { /* QQ API HTTP server closes with process */ } } catch {}
});
