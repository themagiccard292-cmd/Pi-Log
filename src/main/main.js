const path = require('node:path');
const { app, BrowserWindow, Menu, ipcMain, net, safeStorage, session: electronSession } = require('electron');
const { createSettings } = require('./settings');
const { createSession } = require('./session');
const { needsNoSandbox } = require('./platform');

if (needsNoSandbox({ platform: process.platform, env: process.env })) app.commandLine.appendSwitch('no-sandbox');

const str = (v) => (typeof v === 'string' ? v : '');
let win = null;
let pilog = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 480,
    minHeight: 560,
    title: 'Pi-Log',
    backgroundColor: '#0b0d10',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  for (const e of ['hide', 'minimize']) win.on(e, () => pilog?.setVisible(false));
  for (const e of ['show', 'restore']) win.on(e, () => pilog?.setVisible(true));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const settings = createSettings({
    dir: app.getPath('userData'),
    crypto: {
      isAvailable: () => safeStorage.isEncryptionAvailable(),
      encrypt: (s) => safeStorage.encryptString(s),
      decrypt: (b) => safeStorage.decryptString(b),
    },
  });
  pilog = createSession({
    settings,
    send: (channel, payload) => win && !win.isDestroyed() && win.webContents.send(channel, payload),
    // net.fetch uses Chromium's network stack, so the certificate rule below applies to it.
    fetchImpl: (url, init) => net.fetch(url, init),
  });
  // Self-signed HTTPS is accepted only for hosts the user explicitly chose to trust.
  electronSession.defaultSession.setCertificateVerifyProc((request, callback) =>
    callback(pilog.isTrusted(request.hostname) ? 0 : -3));
  electronSession.defaultSession.setPermissionRequestHandler((_wc, _perm, callback) => callback(false));

  ipcMain.handle('pilog:connect', (_e, o = {}) =>
    pilog.connect({
      address: str(o.address),
      password: str(o.password),
      totp: str(o.totp) || undefined,
      remember: o.remember === true,
      trustCert: o.trustCert === true,
    }));
  ipcMain.handle('pilog:connect-saved', () => pilog.connectSaved());
  ipcMain.handle('pilog:load-saved', () => pilog.loadSaved());
  ipcMain.handle('pilog:disconnect', () => pilog.disconnect());

  createWindow();
});

app.on('window-all-closed', () => app.quit());
