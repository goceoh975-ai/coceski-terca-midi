import JSZip from 'jszip';

/**
 * Generates and downloads a complete Electron + electron-builder Windows (.exe)
 * Desktop Application wrapper package for Coceski TERCA MIDI.
 */
export async function downloadWindowsElectronZip(appUrl: string): Promise<void> {
  const zip = new JSZip();
  const targetUrl = appUrl || 'https://pa5x-harmony-studio.lovable.app';

  const packageJson = {
    name: 'coceski-terca-midi',
    productName: 'Coceski TERCA MIDI',
    version: '1.0.0',
    description: 'Offline MIDI хармонизер со терци, сопствени скали, интервали и пресети за Korg Pa5X',
    author: 'Goce Coceski',
    main: 'electron/main.cjs',
    scripts: {
      start: 'electron .',
      'dist:win': 'electron-builder --win portable nsis --publish=never',
    },
    build: {
      appId: 'com.coceski.tercamidi',
      productName: 'Coceski TERCA MIDI',
      publish: null,
      directories: {
        output: 'dist-win',
      },
      win: {
        target: [
          { target: 'nsis', arch: ['x64'] },
          { target: 'portable', arch: ['x64'] },
        ],
        requestedExecutionLevel: 'asInvoker',
      },
      nsis: {
        oneClick: false,
        allowToChangeInstallationDirectory: true,
        createDesktopShortcut: true,
        createStartMenuShortcut: true,
        shortcutName: 'Coceski TERCA MIDI',
      },
    },
    devDependencies: {
      electron: '^33.2.0',
      'electron-builder': '^25.1.8',
    },
  };

  const electronMain = `const { app, BrowserWindow, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_URL = process.env.TERCA_APP_URL || ${JSON.stringify(targetUrl)};

function createWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 920,
    minWidth: 880,
    minHeight: 680,
    title: 'Coceski TERCA MIDI — хармонизер за Korg Pa5X',
    backgroundColor: '#151515',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Automatska dozvola za Web MIDI (Korg Pa5X / loopMIDI) i Audio na Windows
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowed = ['midi', 'midiSysex', 'media', 'audioCapture'];
    callback(allowed.includes(permission));
  });

  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    const allowed = ['midi', 'midiSysex', 'media', 'audioCapture'];
    return allowed.includes(permission);
  });

  const localHtml = path.join(__dirname, '../app/index.html');
  if (fs.existsSync(localHtml)) {
    win.loadFile(localHtml);
  } else {
    win.loadURL(APP_URL);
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
`;

  const electronPreload = `const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('coceskiDesktop', {
  platform: process.platform,
  isElectron: true,
  version: '1.0.0',
});
`;

  const buildBat = `@echo off
title Coceski TERCA MIDI - Windows .EXE Builder
echo ==========================================================
echo   Coceski TERCA MIDI - Kreiranje na Windows .EXE (x64)
echo ==========================================================
echo.
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [GRESKA] Node.js ne e instaliran. Prezemete go od https://nodejs.org
  pause
  exit /b 1
)
echo [1/2] Instalacija na Electron i electron-builder...
call npm install
if %errorlevel% neq 0 (
  echo [GRESKA] npm install ne uspea.
  pause
  exit /b 1
)
echo.
echo [2/2] Kompajliranje na Windows Setup .EXE i Portable .EXE...
call npm run dist:win
if %errorlevel% neq 0 (
  echo [GRESKA] Build ne uspea.
  pause
  exit /b 1
)
echo.
echo GOTOVO! Vasite .EXE fajlovi se vo folderot "dist-win".
start "" "dist-win"
pause
`;

  const runBat = `@echo off
title Coceski TERCA MIDI
if not exist node_modules (
  call npm install
)
call npm start
`;

  const readme = `Coceski TERCA MIDI — Windows Desktop (.EXE) Upatstvo
====================================================

1. Preduslov: Instaliran Node.js (https://nodejs.org - LTS verzija) na Windows 10/11.
2. Otpakuvajte go ovoj ZIP folder i kliknete dvapati na "build-windows-exe.bat".
3. Skriptata avtomatski ke gi kreira slednite Windows .EXE fajlovi vo folderot "dist-win":
   - Coceski TERCA MIDI Setup 1.0.0.exe (Instaler so ikona na Desktop i Start Menu)
   - Coceski TERCA MIDI 1.0.0.exe (Portable verzija — raboti direktno bez instalacija)
4. Web MIDI (Korg Pa5X USB MIDI, loopMIDI, VSTHost) i Web Audio synth se avtomatski dozvoleni.

Za direktno startuvanje bez build, mozete da kliknete i na "run-desktop.bat".
`;

  zip.file('package.json', JSON.stringify(packageJson, null, 2));
  zip.file('electron/main.cjs', electronMain);
  zip.file('electron/preload.cjs', electronPreload);
  zip.file('build-windows-exe.bat', buildBat);
  zip.file('run-desktop.bat', runBat);
  zip.file('README-WINDOWS.txt', readme);

  try {
    const pngRes = await fetch('/pwa-512x512.png');
    if (pngRes.ok) {
      const pngBuf = await pngRes.arrayBuffer();
      zip.file('electron/icon.png', pngBuf);
      (packageJson.build.win as Record<string, unknown>).icon = 'electron/icon.png';
      zip.file('package.json', JSON.stringify(packageJson, null, 2));
    }
  } catch {
    // optional icon
  }

  // If running from a production Vite build (/assets/...), embed offline app/ bundle into ZIP
  try {
    const assetLinks = Array.from(
      document.querySelectorAll('script[src^="/assets/"], link[href^="/assets/"]')
    );
    if (assetLinks.length > 0) {
      const htmlRes = await fetch('/index.html');
      if (htmlRes.ok) {
        let htmlText = await htmlRes.text();
        htmlText = htmlText.replace(/(src|href)="\/assets\//g, '$1="./assets/');
        zip.file('app/index.html', htmlText);

        await Promise.all(
          assetLinks.map(async (el) => {
            const rawUrl = el.getAttribute('src') || el.getAttribute('href');
            if (!rawUrl) return;
            const assetRes = await fetch(rawUrl);
            if (assetRes.ok) {
              const buf = await assetRes.arrayBuffer();
              const relPath = rawUrl.replace(/^\//, '');
              zip.file(`app/${relPath}`, buf);
            }
          })
        );
      }
    }
  } catch {
    // Fallback to APP_URL inside electron/main.cjs
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Coceski-TERCA-MIDI-Windows-EXE.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
