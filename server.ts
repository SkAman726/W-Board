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
    res.json({ ok: true, mode: 'offline-local-sqlite' });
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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const host = process.env.BIND_HOST || '0.0.0.0';
  server.listen(PORT, host, () => {
    console.log(`NoteFlow local server listening on http://${host}:${PORT}`);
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
