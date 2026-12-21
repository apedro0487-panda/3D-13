const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let gameWindow = null;
let gameServer = null;
let gamePort = null;
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else app.on('second-instance', () => {
  if (gameWindow) {
    if (gameWindow.isMinimized()) gameWindow.restore();
    gameWindow.focus();
  }
});

async function startServer() {
  process.env.PORT = '0';
  process.env.HOST = '0.0.0.0';

  const serverPath = path.join(__dirname, '..', 'server.mjs');
  const serverURL = pathToFileURL(serverPath).href;

  const serverModule = await import(serverURL);

  gameServer = serverModule.server;

  const address = await new Promise((resolve, reject) => {
    if (gameServer.listening) return resolve(gameServer.address());

    gameServer.once('listening', () => resolve(gameServer.address()));
    gameServer.once('error', reject);
  });

  if (!address || typeof address === 'string') {
    throw new Error('게임 서버 포트를 확인할 수 없습니다.');
  }

  gamePort = address.port;
}

function createWindow() {
  gameWindow = new BrowserWindow({
    width: 1500,
    height: 980,
    minWidth: 1050,
    minHeight: 720,
    show: false,
    title: 'ANCIENT EMPIRE: DOMINION',
    backgroundColor: '#0c1419',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });
  gameWindow.once('ready-to-show', () => gameWindow?.show());
  gameWindow.loadURL(`http://127.0.0.1:${gamePort}`);
  gameWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  gameWindow.on('closed', () => { gameWindow = null; });
}

if (gotLock) {
  app.whenReady().then(async () => {
    try {
      await startServer();
      createWindow();
      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
      });
    } catch (error) {
      console.error('Unable to start ANCIENT EMPIRE:', error);
      dialog.showErrorBox('ANCIENT EMPIRE 시작 오류', `게임을 시작하지 못했습니다.\n\n${error.message}`);
      app.quit();
    }
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('before-quit', () => {
    if (gameServer?.listening) gameServer.close();
  });
}
