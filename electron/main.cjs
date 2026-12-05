const { app, BrowserWindow, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const FALLBACK_URL = process.env.TERCA_APP_URL || 'https://pa5x-harmony-studio.lovable.app';

function createWindow() {
  const icoPath = path.join(__dirname, 'icon.ico');
  const pngPath = path.join(__dirname, '../public/pwa-512x512.png');
  const iconPath = fs.existsSync(icoPath) ? icoPath : fs.existsSync(pngPath) ? pngPath : undefined;
  const win = new BrowserWindow({
    width: 1180,
    height: 920,
    minWidth: 880,
    minHeight: 680,
    title: 'Coceski TERCA MIDI',
    backgroundColor: '#151515',
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Automatically grant Web MIDI (Korg Pa5X / loopMIDI / Kontakt) and Web Audio permissions
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ['midi', 'midiSysex', 'media', 'audioCapture'];
    callback(allowed.includes(permission));
  });

  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    const allowed = ['midi', 'midiSysex', 'media', 'audioCapture'];
    return allowed.includes(permission);
  });

  const distIndex = path.join(__dirname, '../dist/index.html');
  if (fs.existsSync(distIndex)) {
    win.loadFile(distIndex);
  } else {
    win.loadURL(FALLBACK_URL);
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
