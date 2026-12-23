import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export interface StoredWorkspace {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
}

export interface StoredNotebook {
  id: string;
  workspaceId: string;
  parentId?: string;
  ownerId: string;
  name: string;
  description?: string;
  color: string;
  icon: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface StoredSection {
  id: string;
  notebookId: string;
  ownerId: string;
  name: string;
  color: string;
  icon: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface StoredPageMeta {
  id: string;
  notebookId: string;
  sectionId: string;
  ownerId: string;
  parentPageId?: string;
  title: string;
  order: number;
  pageMode: string;
  pageSize: string;
  orientation: string;
  customWidth?: number;
  customHeight?: number;
  paperStyle: string;
  backgroundColor: string;
  templateId?: string;
  lastViewport?: { x: number; y: number; scale: number };
  lastOpenedAt?: number;
  deletedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface StoredPageContent {
  pageId: string;
  strokes: unknown[];
  shapes: unknown[];
  textBoxes: unknown[];
  images: unknown[];
}

export interface HierarchyPayload {
  workspaces: StoredWorkspace[];
  notebooks: StoredNotebook[];
  sections: StoredSection[];
  pages: StoredPageMeta[];
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,120}$/;

function sanitizeId(value: unknown, fallbackPrefix: string): string {
  if (typeof value === 'string' && SAFE_ID_RE.test(value)) return value;
  return `${fallbackPrefix}-${crypto.randomUUID().slice(0, 12)}`;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class LocalSqliteStore {
  readonly dataDir: string;
  readonly assetsDir: string;
  readonly backupsDir: string;
  readonly dbPath: string;
  private db: DatabaseSync;

  constructor(baseDataDir?: string) {
    let resolvedDir = path.resolve(baseDataDir || process.env.DATA_DIR || path.join(process.cwd(), 'data'));
    try {
      fs.mkdirSync(resolvedDir, { recursive: true });
      fs.accessSync(resolvedDir, fs.constants.W_OK);
    } catch {
      resolvedDir = path.join(os.tmpdir(), 'noteflow-data');
      fs.mkdirSync(resolvedDir, { recursive: true });
    }

    this.dataDir = resolvedDir;
    this.assetsDir = path.join(this.dataDir, 'assets');
    this.backupsDir = path.join(this.dataDir, 'backups');
    this.dbPath = path.join(this.dataDir, 'noteflow.db');

    fs.mkdirSync(this.assetsDir, { recursive: true });
    fs.mkdirSync(this.backupsDir, { recursive: true });

    this.db = this.openHealthyDatabase();
  }

  private isCorruptError(err: unknown): boolean {
    if (!err) return false;
    const msg = err instanceof Error ? err.message : String(err);
    const code = typeof err === 'object' && err !== null && 'errcode' in err
      ? Number((err as { errcode?: unknown }).errcode)
      : NaN;
    // SQLite primary error codes: 11 = SQLITE_CORRUPT, 26 = SQLITE_NOTADB
    if (code === 11 || code === 26) return true;
    return /database disk image is malformed|file is not a database|SQLITE_CORRUPT|SQLITE_NOTADB/i.test(
      msg
    );
  }

  private verifyIntegrity(db: DatabaseSync): void {
    const check = db.prepare('PRAGMA quick_check(1)').get() as Record<string, unknown> | undefined;
    const status = check ? String(Object.values(check)[0] ?? '').toLowerCase() : '';
    if (status !== 'ok') {
      throw new Error(`database disk image is malformed (quick_check: ${status || 'unknown'})`);
    }
    // Probe primary tables to catch corruption in secondary indexes/pages
    db.prepare('SELECT id FROM workspaces LIMIT 1').all();
    db.prepare('SELECT id FROM notebooks LIMIT 1').all();
    db.prepare('SELECT id FROM sections LIMIT 1').all();
    db.prepare('SELECT id FROM pages LIMIT 1').all();
    db.prepare('SELECT page_id FROM page_contents LIMIT 1').all();
    db.prepare('SELECT key FROM app_settings LIMIT 1').all();
  }

  private quarantineCorruptFiles(): string {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const quarantineDir = path.join(this.backupsDir, `corrupt-${stamp}`);
    fs.mkdirSync(quarantineDir, { recursive: true });

    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const src = `${this.dbPath}${suffix}`;
      if (!fs.existsSync(src)) continue;
      const dst = path.join(quarantineDir, path.basename(src));
      try {
        fs.renameSync(src, dst);
      } catch {
        try {
          fs.copyFileSync(src, dst);
        } catch {
          // ignore backup copy failure
        }
        try {
          fs.unlinkSync(src);
        } catch {
          // ignore cleanup failure
        }
      }
    }
    return quarantineDir;
  }

  private openHealthyDatabase(): DatabaseSync {
    try {
      const db = new DatabaseSync(this.dbPath);
      this.db = db;
      this.initSchema();
      this.verifyIntegrity(db);
      return db;
    } catch (err) {
      if (!this.isCorruptError(err)) throw err;
      try {
        this.db?.close();
      } catch {
        // ignore close error on corrupt handle
      }
      const backupDir = this.quarantineCorruptFiles();
      console.warn(
        `Recovered from malformed SQLite database. Quarantined copy saved to ${backupDir}.`
      );
      const fresh = new DatabaseSync(this.dbPath);
      this.db = fresh;
      this.initSchema();
      return fresh;
    }
  }

  private rebuildDatabase(): void {
    try {
      this.db?.close();
    } catch {
      // ignore close error on corrupt handle
    }
    const backupDir = this.quarantineCorruptFiles();
    console.warn(
      `Recovered from runtime malformed SQLite database. Quarantined copy saved to ${backupDir}.`
    );
    const fresh = new DatabaseSync(this.dbPath);
    this.db = fresh;
    this.initSchema();
  }

  private withRecovery<T>(operation: () => T): T {
    try {
      return operation();
    } catch (err) {
      if (!this.isCorruptError(err)) throw err;
      this.rebuildDatabase();
      return operation();
    }
  }

  private initSchema() {
    // WAL mode provides fast, crash-safe offline writes and reliable autosave recovery
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA temp_store = MEMORY;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notebooks (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        parent_id TEXT,
        name TEXT NOT NULL,
        description TEXT,
        color TEXT NOT NULL,
        icon TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sections (
        id TEXT PRIMARY KEY,
        notebook_id TEXT NOT NULL,
        name TEXT NOT NULL,
        color TEXT NOT NULL,
        icon TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pages (
        id TEXT PRIMARY KEY,
        notebook_id TEXT NOT NULL,
        section_id TEXT NOT NULL,
        parent_page_id TEXT,
        title TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        page_mode TEXT NOT NULL DEFAULT 'infinite',
        page_size TEXT NOT NULL DEFAULT 'A4',
        orientation TEXT NOT NULL DEFAULT 'portrait',
        custom_width INTEGER,
        custom_height INTEGER,
        paper_style TEXT NOT NULL DEFAULT 'ruled',
        background_color TEXT NOT NULL DEFAULT '#1C2126',
        template_id TEXT,
        last_viewport_json TEXT,
        last_opened_at INTEGER,
        deleted_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS page_contents (
        page_id TEXT PRIMARY KEY,
        strokes_json TEXT NOT NULL,
        shapes_json TEXT NOT NULL,
        text_boxes_json TEXT NOT NULL,
        images_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS autosave_recovery (
        page_id TEXT PRIMARY KEY,
        content_json TEXT NOT NULL,
        saved_at INTEGER NOT NULL
      );
    `);

    // Ensure parent_id column exists on pre-existing SQLite databases
    try {
      const nbCols = this.db.prepare('PRAGMA table_info(notebooks)').all() as Array<{ name?: string }>;
      if (!nbCols.some((c) => c.name === 'parent_id')) {
        this.db.exec('ALTER TABLE notebooks ADD COLUMN parent_id TEXT');
      }
    } catch {
      // ignore if already present
    }
  }

  getBootstrap(): {
    hierarchy: HierarchyPayload | null;
    contents: Record<string, StoredPageContent>;
    settings: Record<string, unknown> | null;
  } {
    return this.withRecovery(() => this.getBootstrapInternal());
  }

  private getBootstrapInternal(): {
    hierarchy: HierarchyPayload | null;
    contents: Record<string, StoredPageContent>;
    settings: Record<string, unknown> | null;
  } {
    const wsRows = this.db
      .prepare('SELECT id, name, description, created_at, updated_at FROM workspaces ORDER BY created_at ASC')
      .all() as Array<Record<string, unknown>>;

    const nbRows = this.db
      .prepare(
        'SELECT id, workspace_id, parent_id, name, description, color, icon, sort_order, created_at, updated_at FROM notebooks ORDER BY sort_order ASC, created_at ASC'
      )
      .all() as Array<Record<string, unknown>>;

    const secRows = this.db
      .prepare(
        'SELECT id, notebook_id, name, color, icon, sort_order, created_at, updated_at FROM sections ORDER BY sort_order ASC, created_at ASC'
      )
      .all() as Array<Record<string, unknown>>;

    const pgRows = this.db
      .prepare(
        `SELECT id, notebook_id, section_id, parent_page_id, title, sort_order, page_mode, page_size,
                orientation, custom_width, custom_height, paper_style, background_color, template_id,
                last_viewport_json, last_opened_at, deleted_at, created_at, updated_at
         FROM pages ORDER BY sort_order ASC, created_at ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const contentRows = this.db
      .prepare('SELECT page_id, strokes_json, shapes_json, text_boxes_json, images_json FROM page_contents')
      .all() as Array<Record<string, unknown>>;

    const contents: Record<string, StoredPageContent> = {};
    for (const r of contentRows) {
      const pageId = String(r.page_id);
      contents[pageId] = {
        pageId,
        strokes: safeJsonParse<unknown[]>(r.strokes_json, []),
        shapes: safeJsonParse<unknown[]>(r.shapes_json, []),
        textBoxes: safeJsonParse<unknown[]>(r.text_boxes_json, []),
        images: safeJsonParse<unknown[]>(r.images_json, []),
      };
    }

    // Apply any newer autosave_recovery records transparently if a crash occurred mid-save
    const recoveryRows = this.db
      .prepare('SELECT page_id, content_json FROM autosave_recovery')
      .all() as Array<Record<string, unknown>>;
    for (const rec of recoveryRows) {
      const pid = String(rec.page_id);
      if (!contents[pid]) {
        const parsed = safeJsonParse<StoredPageContent | null>(rec.content_json, null);
        if (parsed && parsed.pageId === pid) {
          contents[pid] = parsed;
        }
      }
    }

    const settingsRow = this.db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('preferences') as Record<string, unknown> | undefined;

    const hierarchy: HierarchyPayload | null =
      wsRows.length > 0 && nbRows.length > 0
        ? {
            workspaces: wsRows.map((r) => ({
              id: String(r.id),
              name: String(r.name),
              description: r.description ? String(r.description) : undefined,
              ownerId: 'local',
              createdAt: Number(r.created_at),
              updatedAt: Number(r.updated_at),
            })),
            notebooks: nbRows.map((r) => ({
              id: String(r.id),
              workspaceId: String(r.workspace_id),
              parentId: r.parent_id ? String(r.parent_id) : undefined,
              ownerId: 'local',
              name: String(r.name),
              description: r.description ? String(r.description) : undefined,
              color: String(r.color),
              icon: String(r.icon),
              order: Number(r.sort_order),
              createdAt: Number(r.created_at),
              updatedAt: Number(r.updated_at),
            })),
            sections: secRows.map((r) => ({
              id: String(r.id),
              notebookId: String(r.notebook_id),
              ownerId: 'local',
              name: String(r.name),
              color: String(r.color),
              icon: String(r.icon),
              order: Number(r.sort_order),
              createdAt: Number(r.created_at),
              updatedAt: Number(r.updated_at),
            })),
            pages: pgRows.map((r) => ({
              id: String(r.id),
              notebookId: String(r.notebook_id),
              sectionId: String(r.section_id),
              ownerId: 'local',
              parentPageId: r.parent_page_id ? String(r.parent_page_id) : undefined,
              title: String(r.title),
              order: Number(r.sort_order),
              pageMode: String(r.page_mode || 'infinite'),
              pageSize: String(r.page_size || 'A4'),
              orientation: String(r.orientation || 'portrait'),
              customWidth: r.custom_width != null ? Number(r.custom_width) : undefined,
              customHeight: r.custom_height != null ? Number(r.custom_height) : undefined,
              paperStyle: String(r.paper_style || 'ruled'),
              backgroundColor: String(r.background_color || '#1C2126'),
              templateId: r.template_id ? String(r.template_id) : 'none',
              lastViewport: safeJsonParse(r.last_viewport_json, undefined),
              lastOpenedAt: r.last_opened_at != null ? Number(r.last_opened_at) : undefined,
              deletedAt: r.deleted_at != null ? Number(r.deleted_at) : undefined,
              createdAt: Number(r.created_at),
              updatedAt: Number(r.updated_at),
            })),
          }
        : null;

    return {
      hierarchy,
      contents,
      settings: settingsRow ? safeJsonParse<Record<string, unknown> | null>(settingsRow.value_json, null) : null,
    };
  }

  saveHierarchy(payload: HierarchyPayload): void {
    this.withRecovery(() => this.saveHierarchyInternal(payload));
  }

  private saveHierarchyInternal(payload: HierarchyPayload): void {
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM workspaces').run();
      this.db.prepare('DELETE FROM notebooks').run();
      this.db.prepare('DELETE FROM sections').run();
      this.db.prepare('DELETE FROM pages').run();

      const insWs = this.db.prepare(
        'INSERT INTO workspaces (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      );
      for (const w of payload.workspaces) {
        insWs.run(
          sanitizeId(w.id, 'ws'),
          String(w.name || 'Personal Studio').slice(0, 120),
          w.description ? String(w.description).slice(0, 500) : null,
          Number(w.createdAt) || now,
          Number(w.updatedAt) || now
        );
      }

      const insNb = this.db.prepare(
        'INSERT INTO notebooks (id, workspace_id, parent_id, name, description, color, icon, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const n of payload.notebooks) {
        insNb.run(
          sanitizeId(n.id, 'nb'),
          sanitizeId(n.workspaceId, 'ws'),
          n.parentId ? sanitizeId(n.parentId, 'nb') : null,
          String(n.name || 'Untitled Notebook').slice(0, 120),
          n.description ? String(n.description).slice(0, 500) : null,
          String(n.color || '#3B82F6').slice(0, 24),
          String(n.icon || '📓').slice(0, 16),
          Number(n.order) || 0,
          Number(n.createdAt) || now,
          Number(n.updatedAt) || now
        );
      }

      const insSec = this.db.prepare(
        'INSERT INTO sections (id, notebook_id, name, color, icon, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const s of payload.sections) {
        insSec.run(
          sanitizeId(s.id, 'sec'),
          sanitizeId(s.notebookId, 'nb'),
          String(s.name || 'Section').slice(0, 120),
          String(s.color || '#3B82F6').slice(0, 24),
          String(s.icon || '📐').slice(0, 16),
          Number(s.order) || 0,
          Number(s.createdAt) || now,
          Number(s.updatedAt) || now
        );
      }

      const insPg = this.db.prepare(
        `INSERT INTO pages (
          id, notebook_id, section_id, parent_page_id, title, sort_order, page_mode, page_size,
          orientation, custom_width, custom_height, paper_style, background_color, template_id,
          last_viewport_json, last_opened_at, deleted_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const p of payload.pages) {
        insPg.run(
          sanitizeId(p.id, 'page'),
          sanitizeId(p.notebookId, 'nb'),
          sanitizeId(p.sectionId, 'sec'),
          p.parentPageId ? sanitizeId(p.parentPageId, 'page') : null,
          String(p.title || 'Untitled Note').slice(0, 160),
          Number(p.order) || 0,
          String(p.pageMode || 'infinite').slice(0, 24),
          String(p.pageSize || 'A4').slice(0, 24),
          String(p.orientation || 'portrait').slice(0, 24),
          p.customWidth != null ? Number(p.customWidth) : null,
          p.customHeight != null ? Number(p.customHeight) : null,
          String(p.paperStyle || 'ruled').slice(0, 24),
          String(p.backgroundColor || '#1C2126').slice(0, 24),
          p.templateId ? String(p.templateId).slice(0, 32) : 'none',
          p.lastViewport ? JSON.stringify(p.lastViewport) : null,
          p.lastOpenedAt != null ? Number(p.lastOpenedAt) : null,
          p.deletedAt != null ? Number(p.deletedAt) : null,
          Number(p.createdAt) || now,
          Number(p.updatedAt) || now
        );
      }

      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback error if handle is corrupt
      }
      throw err;
    }
  }

  savePageContent(pageId: string, content: StoredPageContent): void {
    this.withRecovery(() => this.savePageContentInternal(pageId, content));
  }

  private savePageContentInternal(pageId: string, content: StoredPageContent): void {
    const safePageId = sanitizeId(pageId, 'page');
    const now = Date.now();
    const strokesJson = JSON.stringify(Array.isArray(content.strokes) ? content.strokes : []);
    const shapesJson = JSON.stringify(Array.isArray(content.shapes) ? content.shapes : []);
    const textBoxesJson = JSON.stringify(Array.isArray(content.textBoxes) ? content.textBoxes : []);
    const imagesJson = JSON.stringify(Array.isArray(content.images) ? content.images : []);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO page_contents (page_id, strokes_json, shapes_json, text_boxes_json, images_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(page_id) DO UPDATE SET
             strokes_json = excluded.strokes_json,
             shapes_json = excluded.shapes_json,
             text_boxes_json = excluded.text_boxes_json,
             images_json = excluded.images_json,
             updated_at = excluded.updated_at`
        )
        .run(safePageId, strokesJson, shapesJson, textBoxesJson, imagesJson, now);

      // Update crash-safe autosave recovery record
      this.db
        .prepare(
          `INSERT INTO autosave_recovery (page_id, content_json, saved_at)
           VALUES (?, ?, ?)
           ON CONFLICT(page_id) DO UPDATE SET
             content_json = excluded.content_json,
             saved_at = excluded.saved_at`
        )
        .run(safePageId, JSON.stringify({ ...content, pageId: safePageId }), now);

      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback error if handle is corrupt
      }
      throw err;
    }
  }

  deletePageContent(pageId: string): void {
    this.withRecovery(() => {
      const safePageId = sanitizeId(pageId, 'page');
      this.db.prepare('DELETE FROM page_contents WHERE page_id = ?').run(safePageId);
      this.db.prepare('DELETE FROM autosave_recovery WHERE page_id = ?').run(safePageId);
    });
  }

  getSettings(): Record<string, unknown> | null {
    return this.withRecovery(() => {
      const row = this.db
        .prepare('SELECT value_json FROM app_settings WHERE key = ?')
        .get('preferences') as Record<string, unknown> | undefined;
      return row ? safeJsonParse<Record<string, unknown> | null>(row.value_json, null) : null;
    });
  }

  saveSettings(settings: Record<string, unknown>): void {
    this.withRecovery(() => {
      const now = Date.now();
      this.db
        .prepare(
          `INSERT INTO app_settings (key, value_json, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET
             value_json = excluded.value_json,
             updated_at = excluded.updated_at`
        )
        .run('preferences', JSON.stringify(settings), now);
    });
  }

  createLocalBackupSnapshot(): { filename: string; createdAt: number; sizeBytes: number } {
    const bootstrap = this.getBootstrap();
    const createdAt = Date.now();
    const stamp = new Date(createdAt).toISOString().replace(/[:.]/g, '-');
    const filename = `noteflow-backup-${stamp}.json`;
    const targetPath = path.resolve(this.backupsDir, filename);
    if (!targetPath.startsWith(this.backupsDir + path.sep)) {
      throw new Error('Invalid backup path.');
    }
    const payload = JSON.stringify({ version: 2, exportedAt: createdAt, ...bootstrap });
    fs.writeFileSync(targetPath, payload, 'utf8');

    // Keep the 15 most recent rolling local backups so disk usage stays lightweight
    const existing = fs
      .readdirSync(this.backupsDir)
      .filter((f) => f.startsWith('noteflow-backup-') && f.endsWith('.json'))
      .sort()
      .reverse();
    for (const stale of existing.slice(15)) {
      const stalePath = path.resolve(this.backupsDir, stale);
      if (stalePath.startsWith(this.backupsDir + path.sep)) {
        try {
          fs.unlinkSync(stalePath);
        } catch {
          // ignore cleanup failure
        }
      }
    }

    return { filename, createdAt, sizeBytes: Buffer.byteLength(payload, 'utf8') };
  }

  close(): void {
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      // ignore checkpoint failure on shutdown
    }
    this.db.close();
  }
}
