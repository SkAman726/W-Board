const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const ACTIVE_META_FILE = 'active-update.json';

function parseSemver(ver) {
  const clean = String(ver || '0.0.0')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const parts = clean.split('.').map((n) => {
    const parsed = parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

function getOtaRoot(app) {
  const dir = path.join(app.getPath('userData'), 'ota-updates');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getActiveMetaPath(app) {
  return path.join(getOtaRoot(app), ACTIVE_META_FILE);
}

function readPackageMeta(appRoot) {
  try {
    const raw = fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function getConfiguredManifestUrl(appRoot, overrideUrl) {
  if (typeof overrideUrl === 'string' && overrideUrl.trim()) {
    return overrideUrl.trim();
  }
  if (process.env.WBOARD_UPDATE_URL && process.env.WBOARD_UPDATE_URL.trim()) {
    return process.env.WBOARD_UPDATE_URL.trim();
  }
  const pkg = readPackageMeta(appRoot);
  const configured = pkg?.wboard?.updateManifestUrl;
  if (typeof configured === 'string' && configured.trim() && !configured.includes('<YOUR_GITHUB_')) {
    return configured.trim();
  }
  return '';
}

function readActiveMeta(app) {
  try {
    const metaPath = getActiveMetaPath(app);
    if (!fs.existsSync(metaPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (!parsed || typeof parsed.version !== 'string' || typeof parsed.distDir !== 'string') {
      return null;
    }
    if (!fs.existsSync(path.join(parsed.distDir, 'index.html'))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function resolveActivePaths(app, appRoot) {
  const baseVersion = app.getVersion() || '1.0.0';
  const defaultDist = path.join(appRoot, 'dist');
  const defaultServer = path.join(appRoot, 'dist-server', 'server.mjs');
  const active = readActiveMeta(app);

  if (active && compareSemver(active.version, baseVersion) > 0) {
    // Always run the installed server entrypoint right next to appRoot/node_modules
    // so Node ESM package resolution (express, dotenv) never fails with ERR_MODULE_NOT_FOUND,
    // while DIST_DIR serves the newly downloaded OTA frontend bundle.
    return {
      version: active.version,
      baseVersion,
      distDir: active.distDir,
      serverEntry: defaultServer,
      isOta: true,
    };
  }

  return {
    version: baseVersion,
    baseVersion,
    distDir: defaultDist,
    serverEntry: defaultServer,
    isOta: false,
  };
}

function rollbackOta(app) {
  try {
    const metaPath = getActiveMetaPath(app);
    if (fs.existsSync(metaPath)) {
      fs.unlinkSync(metaPath);
    }
  } catch {
    // ignore cleanup error
  }
}

function getVersionInfo(app, appRoot) {
  const resolved = resolveActivePaths(app, appRoot);
  return {
    currentVersion: resolved.version,
    baseVersion: resolved.baseVersion,
    isOta: resolved.isOta,
    updateManifestUrl: getConfiguredManifestUrl(appRoot),
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'W-Board-Updater',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`Update server responded with HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchManifestWithGithubFallback(manifestUrl) {
  try {
    return await fetchJsonWithTimeout(manifestUrl, 10000);
  } catch (err) {
    if (err?.status !== 404) throw err;

    // If /releases/latest/download/update-manifest.json returned 404 (e.g. latest release only has .exe
    // or no OTA release has been published yet), check recent GitHub releases for the manifest asset.
    const ghMatch = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\/latest\/download\/([^/?#]+)$/i.exec(
      manifestUrl
    );
    if (!ghMatch) return null;

    const [, owner, repo, assetName] = ghMatch;
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/releases?per_page=10`;
    try {
      const releases = await fetchJsonWithTimeout(apiUrl, 10000);
      if (!Array.isArray(releases)) return null;
      for (const rel of releases) {
        if (rel?.draft || rel?.prerelease || !Array.isArray(rel?.assets)) continue;
        const asset = rel.assets.find(
          (a) => typeof a?.name === 'string' && a.name.toLowerCase() === assetName.toLowerCase()
        );
        if (asset?.browser_download_url) {
          return await fetchJsonWithTimeout(asset.browser_download_url, 10000);
        }
      }
      // Repo exists & is reachable, just no OTA manifest asset published yet
      return null;
    } catch (apiErr) {
      if (apiErr?.status === 404) return null;
      throw apiErr;
    }
  }
}

async function checkForUpdates(app, appRoot, manifestUrlOverride) {
  const info = getVersionInfo(app, appRoot);
  const manifestUrl = getConfiguredManifestUrl(appRoot, manifestUrlOverride);

  if (!manifestUrl) {
    return {
      status: 'not-configured',
      currentVersion: info.currentVersion,
      checkedAt: Date.now(),
    };
  }

  try {
    const parsedUrl = new URL(manifestUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.hostname !== '127.0.0.1' && parsedUrl.hostname !== 'localhost') {
      return {
        status: 'error',
        currentVersion: info.currentVersion,
        checkedAt: Date.now(),
        error: 'Update manifest URL must use HTTPS.',
      };
    }

    const raw = await fetchManifestWithGithubFallback(manifestUrl);
    if (raw === null) {
      // No OTA update manifest has been published yet -> treat cleanly as up to date
      return {
        status: 'up-to-date',
        currentVersion: info.currentVersion,
        checkedAt: Date.now(),
      };
    }

    if (!raw || typeof raw.version !== 'string' || typeof raw.bundleUrl !== 'string') {
      return {
        status: 'error',
        currentVersion: info.currentVersion,
        checkedAt: Date.now(),
        error: 'Invalid update manifest format.',
      };
    }

    const latest = {
      version: String(raw.version).trim().replace(/^v/i, ''),
      releasedAt: typeof raw.releasedAt === 'string' ? raw.releasedAt : undefined,
      title: typeof raw.title === 'string' ? raw.title : `W Board ${raw.version}`,
      summary: typeof raw.summary === 'string' ? raw.summary : '',
      features: Array.isArray(raw.features) ? raw.features.map(String) : [],
      fixes: Array.isArray(raw.fixes) ? raw.fixes.map(String) : [],
      bundleUrl: String(raw.bundleUrl).trim(),
      sha256: typeof raw.sha256 === 'string' ? raw.sha256.trim().toLowerCase() : undefined,
    };

    if (compareSemver(latest.version, info.currentVersion) > 0) {
      return {
        status: 'update-available',
        currentVersion: info.currentVersion,
        latest,
        checkedAt: Date.now(),
      };
    }

    return {
      status: 'up-to-date',
      currentVersion: info.currentVersion,
      latest,
      checkedAt: Date.now(),
    };
  } catch (err) {
    const msg = err && err.message ? err.message : 'Unable to reach update server.';
    const isOffline =
      err?.name === 'AbortError' ||
      /fetch failed|ENOTFOUND|ECONNREFUSED|ERR_INTERNET_DISCONNECTED|network/i.test(msg);
    return {
      status: isOffline ? 'offline' : 'error',
      currentVersion: info.currentVersion,
      checkedAt: Date.now(),
      error: isOffline ? 'No internet connection.' : msg,
    };
  }
}

function extractZipArchive(zipPath, destDir) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(destDir, { recursive: true });
    if (process.platform === 'win32') {
      execFile(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          'Expand-Archive -LiteralPath $env:WBOARD_ZIP_PATH -DestinationPath $env:WBOARD_DEST_DIR -Force',
        ],
        {
          windowsHide: true,
          timeout: 60000,
          env: {
            ...process.env,
            WBOARD_ZIP_PATH: zipPath,
            WBOARD_DEST_DIR: destDir,
          },
        },
        (err, _stdout, stderr) => {
          if (err) return reject(new Error(stderr || err.message));
          resolve();
        }
      );
    } else {
      execFile('unzip', ['-o', zipPath, '-d', destDir], { timeout: 60000 }, (err, _stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve();
      });
    }
  });
}

function cleanupOldOtaDirs(otaRoot, keepFolderName) {
  try {
    const entries = fs.readdirSync(otaRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name.startsWith('v') && entry.name !== keepFolderName) {
        fs.rmSync(path.join(otaRoot, entry.name), { recursive: true, force: true });
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

async function downloadAndApplyUpdate(app, manifest, onProgress, onRestart) {
  const emit = (payload) => {
    if (typeof onProgress === 'function') {
      try {
        onProgress(payload);
      } catch {
        // ignore listener errors
      }
    }
  };

  if (!manifest || typeof manifest.version !== 'string' || typeof manifest.bundleUrl !== 'string') {
    return { ok: false, error: 'Missing update manifest data.' };
  }

  const safeVersion = manifest.version.trim().replace(/[^0-9A-Za-z._-]/g, '');
  if (!safeVersion) {
    return { ok: false, error: 'Invalid target version.' };
  }

  let parsedBundleUrl;
  try {
    parsedBundleUrl = new URL(manifest.bundleUrl);
  } catch {
    return { ok: false, error: 'Invalid update bundle URL.' };
  }
  if (
    parsedBundleUrl.protocol !== 'https:' &&
    parsedBundleUrl.hostname !== '127.0.0.1' &&
    parsedBundleUrl.hostname !== 'localhost'
  ) {
    return { ok: false, error: 'Update bundle URL must use HTTPS.' };
  }

  const otaRoot = getOtaRoot(app);
  const zipPath = path.join(otaRoot, `download-${safeVersion}.zip`);
  const stagingDir = path.join(otaRoot, `staging-${safeVersion}`);
  const finalFolderName = `v${safeVersion}`;
  const finalDir = path.join(otaRoot, finalFolderName);

  try {
    emit({ stage: 'downloading', percent: 0, message: `Downloading W Board ${safeVersion}...` });

    const res = await fetch(manifest.bundleUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: { 'User-Agent': 'W-Board-Updater' },
    });
    if (!res.ok || !res.body) {
      throw new Error(`Failed to download update bundle (HTTP ${res.status}).`);
    }

    const totalBytes = Number(res.headers.get('content-length')) || 0;
    const hash = crypto.createHash('sha256');
    const fileStream = fs.createWriteStream(zipPath);
    const reader = res.body.getReader();
    let receivedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      hash.update(chunk);
      fileStream.write(chunk);
      receivedBytes += chunk.byteLength;
      const percent = totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 50;
      emit({
        stage: 'downloading',
        percent,
        receivedBytes,
        totalBytes,
        message: `Downloading W Board ${safeVersion}...`,
      });
    }

    await new Promise((resolve, reject) => {
      fileStream.end((err) => (err ? reject(err) : resolve()));
    });

    emit({ stage: 'verifying', percent: 100, message: 'Verifying update integrity...' });

    const computedSha = hash.digest('hex').toLowerCase();
    if (manifest.sha256 && computedSha !== manifest.sha256.toLowerCase()) {
      throw new Error('Update integrity check failed (SHA-256 mismatch).');
    }

    emit({ stage: 'extracting', percent: 100, message: 'Installing update files...' });

    if (fs.existsSync(stagingDir)) {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    }
    await extractZipArchive(zipPath, stagingDir);

    const extractedDist = path.join(stagingDir, 'dist');
    const extractedServer = path.join(stagingDir, 'dist-server', 'server.mjs');
    if (!fs.existsSync(path.join(extractedDist, 'index.html'))) {
      throw new Error('Update package is missing dist/index.html.');
    }

    if (fs.existsSync(finalDir)) {
      fs.rmSync(finalDir, { recursive: true, force: true });
    }
    fs.renameSync(stagingDir, finalDir);

    const meta = {
      version: safeVersion,
      distDir: path.join(finalDir, 'dist'),
      serverEntry: fs.existsSync(path.join(finalDir, 'dist-server', 'server.mjs'))
        ? path.join(finalDir, 'dist-server', 'server.mjs')
        : null,
      appliedAt: Date.now(),
    };

    const metaPath = getActiveMetaPath(app);
    const tmpMetaPath = `${metaPath}.tmp`;
    fs.writeFileSync(tmpMetaPath, JSON.stringify(meta, null, 2), 'utf8');
    fs.renameSync(tmpMetaPath, metaPath);

    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
    cleanupOldOtaDirs(otaRoot, finalFolderName);

    emit({ stage: 'restarting', percent: 100, message: 'Applying update & restarting W Board...' });

    setTimeout(() => {
      if (typeof onRestart === 'function') {
        Promise.resolve(onRestart()).catch(() => {
          app.relaunch({ args: process.argv.slice(1) });
          app.quit();
        });
      } else {
        app.relaunch({ args: process.argv.slice(1) });
        app.quit();
      }
    }, 350);

    return { ok: true, version: safeVersion, restarting: true };
  } catch (err) {
    try {
      if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
      if (fs.existsSync(stagingDir)) fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
    const message = err && err.message ? err.message : 'Update installation failed.';
    emit({ stage: 'error', percent: 0, message });
    return { ok: false, error: message };
  }
}

module.exports = {
  compareSemver,
  getVersionInfo,
  resolveActivePaths,
  rollbackOta,
  checkForUpdates,
  downloadAndApplyUpdate,
};
