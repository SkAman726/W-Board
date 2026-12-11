import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { LocalSqliteStore, type HierarchyPayload, type StoredPageContent } from './server/sqliteStore.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const LEGACY_UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const SAFE_FILENAME_RE = /^[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;
const SAFE_PAGE_ID_RE = /^[a-zA-Z0-9_-]{1,120}$/;

async function startServer() {
  const store = new LocalSqliteStore();
  const app = express();
  app.use(express.json({ limit: '24mb' }));

  // Health & local storage status
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      mode: 'offline-local-sqlite',
      bootToken: process.env.WBOARD_BOOT_TOKEN || '',
    });
  });

  // --- App Version & Over-The-Air Update Manifest Check ---
  const readAppMeta = () => {
    try {
      const pkgPath = path.resolve(process.cwd(), 'package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        version?: string;
        wboard?: { updateManifestUrl?: string };
      };
      const configuredUrl =
        process.env.WBOARD_UPDATE_URL?.trim() ||
        (pkg.wboard?.updateManifestUrl && !pkg.wboard.updateManifestUrl.includes('<YOUR_GITHUB_')
          ? pkg.wboard.updateManifestUrl.trim()
          : '');
      return {
        version: String(pkg.version || '1.0.0').trim(),
        updateManifestUrl: configuredUrl,
      };
    } catch {
      return { version: '1.0.0', updateManifestUrl: '' };
    }
  };

  const compareSemver = (a: string, b: string): number => {
    const pa = a.replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
    const pb = b.replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) > (pb[i] || 0)) return 1;
      if ((pa[i] || 0) < (pb[i] || 0)) return -1;
    }
    return 0;
  };

  app.get('/api/app/version', (_req, res) => {
    const meta = readAppMeta();
    res.json({
      currentVersion: meta.version,
      updateManifestUrl: meta.updateManifestUrl,
    });
  });

  app.get('/api/app/check-update', async (_req, res) => {
    const meta = readAppMeta();
    if (!meta.updateManifestUrl) {
      res.json({
        status: 'not-configured',
        currentVersion: meta.version,
        checkedAt: Date.now(),
      });
      return;
    }
    try {
      const parsedUrl = new URL(meta.updateManifestUrl);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.hostname !== '127.0.0.1' && parsedUrl.hostname !== 'localhost') {
        res.json({
          status: 'error',
          currentVersion: meta.version,
          checkedAt: Date.now(),
          error: 'Update manifest URL must use HTTPS.',
        });
        return;
      }

      const fetchJson = async (url: string) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
          const resp = await fetch(url, {
            cache: 'no-store',
            headers: { Accept: 'application/json', 'User-Agent': 'W-Board-Updater' },
            signal: controller.signal,
          });
          if (!resp.ok) {
            const err = new Error(`Update server responded with HTTP ${resp.status}`) as Error & { status?: number };
            err.status = resp.status;
            throw err;
          }
          return (await resp.json()) as unknown;
        } finally {
          clearTimeout(timer);
        }
      };

      let raw: Record<string, unknown> | null = null;
      try {
        raw = (await fetchJson(meta.updateManifestUrl)) as Record<string, unknown>;
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status !== 404) throw err;

        const ghMatch = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\/latest\/download\/([^/?#]+)$/i.exec(
          meta.updateManifestUrl
        );
        if (ghMatch) {
          const [, owner, repo, assetName] = ghMatch;
          try {
            const releases = await fetchJson(
              `https://api.github.com/repos/${owner}/${repo}/releases?per_page=10`
            );
            if (Array.isArray(releases)) {
              for (const rel of releases as Array<{
                draft?: boolean;
                prerelease?: boolean;
                assets?: Array<{ name?: string; browser_download_url?: string }>;
              }>) {
                if (rel?.draft || rel?.prerelease || !Array.isArray(rel?.assets)) continue;
                const asset = rel.assets.find(
                  (a) => typeof a?.name === 'string' && a.name.toLowerCase() === assetName.toLowerCase()
                );
                if (asset?.browser_download_url) {
                  raw = (await fetchJson(asset.browser_download_url)) as Record<string, unknown>;
                  break;
                }
              }
            }
          } catch (apiErr) {
            if ((apiErr as { status?: number })?.status !== 404) throw apiErr;
          }
        }
      }

      if (raw === null) {
        res.json({
          status: 'up-to-date',
          currentVersion: meta.version,
          checkedAt: Date.now(),
        });
        return;
      }

      if (!raw || typeof raw.version !== 'string' || typeof raw.bundleUrl !== 'string') {
        res.json({
          status: 'error',
          currentVersion: meta.version,
          checkedAt: Date.now(),
          error: 'Invalid update manifest format.',
        });
        return;
      }

      const latest = {
        version: raw.version.trim().replace(/^v/i, ''),
        releasedAt: typeof raw.releasedAt === 'string' ? raw.releasedAt : undefined,
        title: typeof raw.title === 'string' ? raw.title : `W Board ${raw.version}`,
        summary: typeof raw.summary === 'string' ? raw.summary : '',
        features: Array.isArray(raw.features) ? raw.features.map(String) : [],
        fixes: Array.isArray(raw.fixes) ? raw.fixes.map(String) : [],
        bundleUrl: raw.bundleUrl.trim(),
        sha256: typeof raw.sha256 === 'string' ? raw.sha256.trim().toLowerCase() : undefined,
      };

      res.json({
        status: compareSemver(latest.version, meta.version) > 0 ? 'update-available' : 'up-to-date',
        currentVersion: meta.version,
        latest,
        checkedAt: Date.now(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach update server.';
      const isOffline =
        (err instanceof Error && err.name === 'AbortError') ||
        /fetch failed|ENOTFOUND|ECONNREFUSED|network/i.test(msg);
      res.json({
        status: isOffline ? 'offline' : 'error',
        currentVersion: meta.version,
        checkedAt: Date.now(),
        error: isOffline ? 'No internet connection.' : msg,
      });
    }
  });

  // --- Offline-First Local SQLite Notebook Storage Routes ---

  app.get('/api/storage/bootstrap', (_req, res) => {
    try {
      res.json(store.getBootstrap());
    } catch (err) {
      console.error('SQLite bootstrap error:', err);
      res.status(500).json({ error: 'Failed to load local database.' });
    }
  });

  app.put('/api/storage/hierarchy', (req, res) => {
    try {
      const body = req.body as Partial<HierarchyPayload>;
      if (
        !Array.isArray(body.workspaces) ||
        !Array.isArray(body.notebooks) ||
        !Array.isArray(body.sections) ||
        !Array.isArray(body.pages)
      ) {
        res.status(400).json({ error: 'Invalid hierarchy payload.' });
        return;
      }
      store.saveHierarchy({
        workspaces: body.workspaces,
        notebooks: body.notebooks,
        sections: body.sections,
        pages: body.pages,
      });
      res.json({ ok: true, savedAt: Date.now() });
    } catch (err) {
      console.error('SQLite saveHierarchy error:', err);
      res.status(500).json({ error: 'Failed to save notebook hierarchy.' });
    }
  });

  app.put('/api/storage/pages/:pageId', (req, res) => {
    try {
      const pageId = req.params.pageId;
      if (!SAFE_PAGE_ID_RE.test(pageId)) {
        res.status(400).json({ error: 'Invalid page ID.' });
        return;
      }
      const content = req.body as Partial<StoredPageContent>;
      if (!content || typeof content !== 'object') {
        res.status(400).json({ error: 'Invalid page content.' });
        return;
      }
      store.savePageContent(pageId, {
        pageId,
        strokes: Array.isArray(content.strokes) ? content.strokes : [],
        shapes: Array.isArray(content.shapes) ? content.shapes : [],
        textBoxes: Array.isArray(content.textBoxes) ? content.textBoxes : [],
        images: Array.isArray(content.images) ? content.images : [],
      });
      res.json({ ok: true, savedAt: Date.now() });
    } catch (err) {
      console.error('SQLite savePageContent error:', err);
      res.status(500).json({ error: 'Failed to save page content.' });
    }
  });

  app.delete('/api/storage/pages/:pageId', (req, res) => {
    try {
      const pageId = req.params.pageId;
      if (!SAFE_PAGE_ID_RE.test(pageId)) {
        res.status(400).json({ error: 'Invalid page ID.' });
        return;
      }
      store.deletePageContent(pageId);
      res.json({ ok: true });
    } catch (err) {
      console.error('SQLite deletePageContent error:', err);
      res.status(500).json({ error: 'Failed to delete page content.' });
    }
  });

  app.get('/api/storage/settings', (_req, res) => {
    try {
      res.json({ settings: store.getSettings() });
    } catch (err) {
      console.error('SQLite getSettings error:', err);
      res.status(500).json({ error: 'Failed to load settings.' });
    }
  });

  app.put('/api/storage/settings', (req, res) => {
    try {
      const settings = req.body;
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        res.status(400).json({ error: 'Invalid settings object.' });
        return;
      }
      store.saveSettings(settings as Record<string, unknown>);
      res.json({ ok: true, savedAt: Date.now() });
    } catch (err) {
      console.error('SQLite saveSettings error:', err);
      res.status(500).json({ error: 'Failed to save settings.' });
    }
  });

  app.post('/api/storage/backup', (_req, res) => {
    try {
      const result = store.createLocalBackupSnapshot();
      res.status(201).json(result);
    } catch (err) {
      console.error('Local backup error:', err);
      res.status(500).json({ error: 'Failed to create local backup snapshot.' });
    }
  });

  // --- Local Binary Asset File Storage (images & rendered PDF pages) ---

  app.post('/api/assets', (req, res) => {
    try {
      const { dataUrl } = req.body as { dataUrl?: unknown };
      if (typeof dataUrl !== 'string' || dataUrl.length < 32 || dataUrl.length > 16 * 1024 * 1024) {
        res.status(400).json({ error: 'Invalid or oversized image payload (max 12MB).' });
        return;
      }

      const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({ error: 'Unsupported image format. Use PNG, JPEG, WebP, or GIF.' });
        return;
      }

      const mimeType = match[1];
      const ext = MIME_TO_EXT[mimeType];
      if (!ext) {
        res.status(400).json({ error: 'Unsupported MIME type.' });
        return;
      }

      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.byteLength > 12 * 1024 * 1024) {
        res.status(400).json({ error: 'Decoded image exceeds 12MB limit.' });
        return;
      }

      const filename = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(store.assetsDir, filename);
      if (!targetPath.startsWith(store.assetsDir + path.sep)) {
        res.status(400).json({ error: 'Invalid destination path.' });
        return;
      }

      fs.writeFileSync(targetPath, buffer);
      res.status(201).json({
        url: `/api/assets/${filename}`,
        filename,
        size: buffer.byteLength,
      });
    } catch (err) {
      console.error('Asset upload error:', err);
      res.status(500).json({ error: 'Failed to store image asset.' });
    }
  });

  app.get('/api/assets/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!SAFE_FILENAME_RE.test(filename)) {
      res.status(400).json({ error: 'Invalid asset filename.' });
      return;
    }

    const primaryPath = path.resolve(store.assetsDir, filename);
    const legacyPath = path.resolve(LEGACY_UPLOADS_DIR, filename);

    let resolvedPath: string | null = null;
    if (primaryPath.startsWith(store.assetsDir + path.sep) && fs.existsSync(primaryPath)) {
      resolvedPath = primaryPath;
    } else if (legacyPath.startsWith(LEGACY_UPLOADS_DIR + path.sep) && fs.existsSync(legacyPath)) {
      resolvedPath = legacyPath;
    }

    if (!resolvedPath) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolvedPath);
  });

  // Mount Vite middleware in development or static dist in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = process.env.DIST_DIR
      ? path.resolve(process.env.DIST_DIR)
      : path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const host = process.env.BIND_HOST || '0.0.0.0';
  server.listen(PORT, host, () => {
    const displayHost = host === '0.0.0.0' ? 'localhost' : host;
    console.log(`W Board local server listening on http://${displayHost}:${PORT}`);
  });

  const shutdown = () => {
    store.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start local server:', err);
  process.exit(1);
});
