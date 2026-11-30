import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const changelogPath = path.join(root, 'changelog.json');
const changelog = fs.existsSync(changelogPath)
  ? JSON.parse(fs.readFileSync(changelogPath, 'utf8'))
  : {};

const version = String(changelog.version || pkg.version || '1.0.0').trim().replace(/^v/i, '');
const distDir = path.join(root, 'dist');
const distServerDir = path.join(root, 'dist-server');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('Error: dist/index.html not found. Run `npm run build` first.');
  process.exit(1);
}
if (!fs.existsSync(path.join(distServerDir, 'server.mjs'))) {
  console.error('Error: dist-server/server.mjs not found. Run `npm run build:server` first.');
  process.exit(1);
}

const outDir = path.join(root, 'release-ota');
fs.mkdirSync(outDir, { recursive: true });

const zipName = `wboard-update-${version}.zip`;
const zipPath = path.join(outDir, zipName);
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

// Package ONLY dist/ and dist-server/ (tiny ~1-3MB delta bundle, no .exe needed!)
if (process.platform === 'win32') {
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Compress-Archive -Path @($env:WBOARD_DIST_DIR, $env:WBOARD_SERVER_DIR) -DestinationPath $env:WBOARD_ZIP_PATH -Force',
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        WBOARD_DIST_DIR: distDir,
        WBOARD_SERVER_DIR: distServerDir,
        WBOARD_ZIP_PATH: zipPath,
      },
    }
  );
} else {
  execFileSync('zip', ['-r', '-q', zipPath, 'dist', 'dist-server'], {
    cwd: root,
    stdio: 'inherit',
  });
}

const sha256 = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');

// Determine hosted bundle download URL from env (GitHub Actions) or package.json
const repoSlug = process.env.GITHUB_REPOSITORY || '';
const configuredManifestUrl = pkg?.wboard?.updateManifestUrl || '';
let bundleUrl = process.env.WBOARD_BUNDLE_URL || '';

if (!bundleUrl && repoSlug) {
  bundleUrl = `https://github.com/${repoSlug}/releases/latest/download/${zipName}`;
} else if (!bundleUrl && configuredManifestUrl && configuredManifestUrl.endsWith('/update-manifest.json')) {
  bundleUrl = configuredManifestUrl.replace(/\/update-manifest\.json$/, `/${zipName}`);
} else if (!bundleUrl) {
  bundleUrl = `https://github.com/<YOUR_GITHUB_USER>/<YOUR_REPO>/releases/latest/download/${zipName}`;
}

const manifest = {
  version,
  releasedAt: new Date().toISOString(),
  title: changelog.title || `W Board ${version}`,
  summary: changelog.summary || '',
  features: Array.isArray(changelog.features) ? changelog.features : [],
  fixes: Array.isArray(changelog.fixes) ? changelog.fixes : [],
  bundleUrl,
  sha256,
};

const manifestPath = path.join(outDir, 'update-manifest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

const sizeKb = (fs.statSync(zipPath).size / 1024).toFixed(1);
console.log(`\nOTA update bundle ready:`);
console.log(`  Bundle:   release-ota/${zipName} (${sizeKb} KB)`);
console.log(`  Manifest: release-ota/update-manifest.json`);
console.log(`  SHA-256:  ${sha256}\n`);
