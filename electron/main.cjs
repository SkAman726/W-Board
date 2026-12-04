const { app, BrowserWindow, ipcMain } = require('electron');
const crypto = require('crypto');
const net = require('net');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const updater = require('./updater.cjs');

// Hardware acceleration is ENABLED by default for smooth graphic tablet ink rendering.
// Only fall back to software rendering if the user explicitly toggled compatibility mode
// or passed --software-render.
const userDataDir = app.getPath('userData');
const gpuFlagPath = path.join(userDataDir, 'software-render.flag');
const forceSoftware = process.argv.includes('--software-render') || fs.existsSync(gpuFlagPath);

app.commandLine.appendSwitch('touch-events', 'enabled');

if (forceSoftware) {
  app.disableHardwareAcceleration();
} else {
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}

let mainWindow = null;
let serverProc = null;
const PREFERRED_PORT = Number(process.env.NOTEFLOW_PORT) || 34817;

function getAppRoot() {
  return app.isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, '127.0.0.1');
  });
}

function findAvailablePort(preferredPort) {
  return isPortAvailable(preferredPort).then((free) => {
    if (free) return preferredPort;
    return new Promise((resolve, reject) => {
      const srv = net.createServer();
      srv.once('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address();
        const chosen = typeof addr === 'object' && addr ? addr.port : preferredPort + 1;
        srv.close(() => resolve(chosen));
      });
    });
  });
}

function waitForServer(url, expectedBootToken, proc, timeoutMs = 12000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (err) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve();
    };

    if (proc) {
      proc.once('exit', (code) => {
        done(new Error(`Local storage server exited prematurely with code ${code}.`));
      });
    }

    const attempt = async () => {
      if (settled) return;
      try {
        const res = await fetch(`${url}/api/health`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (!expectedBootToken || !data.bootToken || data.bootToken === expectedBootToken) {
            return done();
          }
        }
      } catch {
        // server still starting
      }
      if (Date.now() - start > timeoutMs) {
        return done(new Error('Local storage server failed to start in time.'));
      }
      setTimeout(attempt, 160);
    };
    attempt();
  });
}

async function spawnPackagedServer(appRoot, dataDir, distDir, serverEntry) {
  const port = await findAvailablePort(PREFERRED_PORT);
  const bootToken = crypto.randomUUID();
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    BIND_HOST: '127.0.0.1',
    DATA_DIR: dataDir,
    DIST_DIR: distDir,
    WBOARD_BOOT_TOKEN: bootToken,
    ELECTRON_RUN_AS_NODE: '1',
  };

  const proc = spawn(process.execPath, [serverEntry], {
    cwd: appRoot,
    env,
    stdio: 'ignore',
    windowsHide: true,
  });
  serverProc = proc;

  const url = `http://127.0.0.1:${port}`;
  await waitForServer(url, bootToken, proc);
  return url;
}

async function startLocalServer() {
  const isDev = !app.isPackaged;
  const appRoot = getAppRoot();
  const dataDir = path.join(userDataDir, 'noteflow-data');
  fs.mkdirSync(dataDir, { recursive: true });

  if (isDev) {
    // In dev mode, expect `npm run dev` on port 3000 or boot local tsx server
    return `http://127.0.0.1:${process.env.DEV_PORT || 3000}`;
  }

  const active = updater.resolveActivePaths(app, appRoot);
  try {
    return await spawnPackagedServer(appRoot, dataDir, active.distDir, active.serverEntry);
  } catch (err) {
    // Safety rollback: if an OTA bundle fails to start cleanly, revert to bundled app
    if (active.isOta) {
      console.error('OTA bundle failed to boot, rolling back to bundled version:', err);
      await stopLocalServer();
      updater.rollbackOta(app);
      return await spawnPackagedServer(
        appRoot,
        dataDir,
        path.join(appRoot, 'dist'),
        path.join(appRoot, 'dist-server', 'server.mjs')
      );
    }
    throw err;
  }
}

function stopLocalServer() {
  return new Promise((resolve) => {
    const proc = serverProc;
    serverProc = null;
    if (!proc || proc.killed || proc.exitCode !== null) {
      return resolve();
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const timer = setTimeout(() => {
      if (process.platform === 'win32' && proc.pid) {
        try {
          spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
            stdio: 'ignore',
            windowsHide: true,
          });
        } catch {
          // ignore taskkill errors
        }
      } else {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
      setTimeout(finish, 200);
    }, 1000);

    proc.once('exit', () => {
      clearTimeout(timer);
      finish();
    });

    try {
      proc.kill();
    } catch {
      clearTimeout(timer);
      finish();
    }
  });
}

async function restartAppWithOtaUpdate() {
  try {
    await stopLocalServer();
    // Brief pause so Windows releases the localhost port cleanly
    await new Promise((r) => setTimeout(r, 300));
    const serverUrl = await startLocalServer();
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        await mainWindow.webContents.session.clearCache();
      } catch {
        // ignore cache clear errors
      }
      await mainWindow.loadURL(`${serverUrl}/?ota=${Date.now()}`);
      if (!mainWindow.isVisible()) {
        mainWindow.show();
      }
      mainWindow.focus();
      return;
    }
  } catch (err) {
    console.error('In-place OTA reload failed, falling back to full relaunch:', err);
  }

  await stopLocalServer();
  app.relaunch({ args: process.argv.slice(1) });
  app.quit();
}

async function createWindow() {
  const serverUrl = await startLocalServer();

  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico');

  mainWindow = new BrowserWindow({
    title: 'W Board',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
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

ipcMain.handle('wboard:get-app-version', () => {
  return updater.getVersionInfo(app, getAppRoot());
});

ipcMain.handle('wboard:check-for-updates', async (_evt, manifestUrlOverride) => {
  return updater.checkForUpdates(app, getAppRoot(), manifestUrlOverride);
});

ipcMain.handle('wboard:install-update', async (_evt, manifest) => {
  return updater.downloadAndApplyUpdate(
    app,
    manifest,
    (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('wboard:update-progress', progress);
      }
    },
    restartAppWithOtaUpdate
  );
});

app.whenReady().then(createWindow).catch((err) => {
  console.error('Failed to launch W Board desktop:', err);
  app.quit();
});

app.on('before-quit', () => {
  if (serverProc) {
    try {
      serverProc.kill();
    } catch {
      // ignore
    }
    serverProc = null;
  }
});

app.on('window-all-closed', () => {
  if (serverProc) {
    try {
      serverProc.kill();
    } catch {
      // ignore
    }
    serverProc = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
