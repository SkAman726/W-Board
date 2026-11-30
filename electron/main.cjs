const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

// Hardware acceleration is ENABLED by default for smooth graphic tablet ink rendering.
// Only fall back to software rendering if the user explicitly toggled compatibility mode
// or passed --software-render.
const userDataDir = app.getPath('userData');
const gpuFlagPath = path.join(userDataDir, 'software-render.flag');
const forceSoftware = process.argv.includes('--software-render') || fs.existsSync(gpuFlagPath);

if (forceSoftware) {
  app.disableHardwareAcceleration();
} else {
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}

let mainWindow = null;
let serverProc = null;
const LOCAL_PORT = Number(process.env.NOTEFLOW_PORT) || 34817;

function waitForServer(url, timeoutMs = 12000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = async () => {
      try {
        const res = await fetch(`${url}/api/health`);
        if (res.ok) return resolve();
      } catch {
        // server still starting
      }
      if (Date.now() - start > timeoutMs) {
        return reject(new Error('Local storage server failed to start in time.'));
      }
      setTimeout(attempt, 160);
    };
    attempt();
  });
}

function startLocalServer() {
  const isDev = !app.isPackaged;
  const appRoot = isDev ? path.resolve(__dirname, '..') : app.getAppPath();
  const dataDir = path.join(userDataDir, 'noteflow-data');
  fs.mkdirSync(dataDir, { recursive: true });

  const env = {
    ...process.env,
    NODE_ENV: isDev ? 'development' : 'production',
    PORT: String(LOCAL_PORT),
    BIND_HOST: '127.0.0.1',
    DATA_DIR: dataDir,
    DIST_DIR: path.join(appRoot, 'dist'),
  };

  if (isDev) {
    // In dev mode, expect `npm run dev` on port 3000 or boot local tsx server
    return Promise.resolve(`http://127.0.0.1:${process.env.DEV_PORT || 3000}`);
  }

  const serverEntry = path.join(appRoot, 'dist-server', 'server.mjs');
  serverProc = spawn(process.execPath, [serverEntry], {
    cwd: appRoot,
    env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: 'ignore',
    windowsHide: true,
  });

  const url = `http://127.0.0.1:${LOCAL_PORT}`;
  return waitForServer(url).then(() => url);
}

async function createWindow() {
  const serverUrl = await startLocalServer();

  mainWindow = new BrowserWindow({
    title: 'W Board',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: '#18181A',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(serverUrl);
}

ipcMain.handle('noteflow:get-runtime', () => ({
  isElectron: true,
  hardwareAccelerated: !forceSoftware,
  platform: process.platform,
}));

ipcMain.handle('noteflow:set-software-fallback', (_evt, enabled) => {
  try {
    if (enabled) {
      fs.writeFileSync(gpuFlagPath, '1', 'utf8');
    } else if (fs.existsSync(gpuFlagPath)) {
      fs.unlinkSync(gpuFlagPath);
    }
    return { ok: true, restartRequired: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

app.whenReady().then(createWindow).catch((err) => {
  console.error('Failed to launch NoteFlow desktop:', err);
  app.quit();
});

app.on('window-all-closed', () => {
  if (serverProc) {
    serverProc.kill();
    serverProc = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
