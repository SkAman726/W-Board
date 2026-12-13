import type {
  AppPreferences,
  Notebook,
  PageContentData,
  PageMeta,
  Section,
  Workspace,
} from '../types';
import {
  deleteLocalPageContent as deleteIdbPageContent,
  loadAllLocalPageContents as loadAllIdbPageContents,
  loadLocalHierarchy as loadIdbHierarchy,
  loadLocalPageContent as loadIdbPageContent,
  saveLocalHierarchy as saveIdbHierarchy,
  saveLocalPageContent as saveIdbPageContent,
} from './idbStore';

export interface LocalHierarchy {
  workspaces: Workspace[];
  notebooks: Notebook[];
  sections: Section[];
  pages: PageMeta[];
}

export interface BootstrapLocalResult {
  hierarchy: LocalHierarchy | null;
  contents: Record<string, PageContentData>;
  settings: Partial<AppPreferences> | null;
  storageEngine: 'sqlite' | 'indexeddb';
}

const LOCAL_SCOPE = 'local';
const pageSyncTimers = new Map<string, number>();
let hierarchySyncTimer: number | null = null;
let settingsSyncTimer: number | null = null;

/**
 * Load notebooks, sections, pages, contents, and settings from local SQLite first,
 * migrating any pre-existing IndexedDB data into SQLite automatically, and falling back
 * transparently to IndexedDB if the local server is unavailable.
 */
export async function bootstrapLocalStorage(): Promise<BootstrapLocalResult> {
  try {
    const res = await fetch('/api/storage/bootstrap', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        hierarchy: LocalHierarchy | null;
        contents: Record<string, PageContentData>;
        settings: Partial<AppPreferences> | null;
      };

      if (data.hierarchy && data.hierarchy.workspaces.length > 0 && data.hierarchy.notebooks.length > 0) {
        // Keep IndexedDB mirror warm for instant offline fallback
        void saveIdbHierarchy(LOCAL_SCOPE, data.hierarchy);
        return {
          hierarchy: data.hierarchy,
          contents: data.contents || {},
          settings: data.settings || null,
          storageEngine: 'sqlite',
        };
      }

      // First run with SQLite: migrate existing IndexedDB notes seamlessly if present
      const [idbHierarchy, idbContents] = await Promise.all([
        loadIdbHierarchy(LOCAL_SCOPE),
        loadAllIdbPageContents(),
      ]);
      if (idbHierarchy && idbHierarchy.workspaces.length > 0 && idbHierarchy.notebooks.length > 0) {
        void syncHierarchyToSqlite(idbHierarchy);
        for (const content of Object.values(idbContents)) {
          void syncPageToSqlite(content);
        }
        return {
          hierarchy: idbHierarchy,
          contents: idbContents,
          settings: data.settings || null,
          storageEngine: 'sqlite',
        };
      }

      return {
        hierarchy: null,
        contents: {},
        settings: data.settings || null,
        storageEngine: 'sqlite',
      };
    }
  } catch {
    // Offline or standalone browser fallback below
  }

  const [idbHierarchy, idbContents] = await Promise.all([
    loadIdbHierarchy(LOCAL_SCOPE),
    loadAllIdbPageContents(),
  ]);
  return {
    hierarchy: idbHierarchy,
    contents: idbContents,
    settings: null,
    storageEngine: 'indexeddb',
  };
}

async function syncHierarchyToSqlite(data: LocalHierarchy): Promise<void> {
  try {
    await fetch('/api/storage/hierarchy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  } catch {
    // IndexedDB already persisted locally; SQLite will sync on next write
  }
}

async function syncPageToSqlite(content: PageContentData): Promise<void> {
  try {
    await fetch(`/api/storage/pages/${encodeURIComponent(content.pageId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(content),
    });
  } catch {
    // IndexedDB already persisted locally
  }
}

export function persistHierarchy(data: LocalHierarchy): void {
  void saveIdbHierarchy(LOCAL_SCOPE, data);
  if (hierarchySyncTimer !== null) clearTimeout(hierarchySyncTimer);
  hierarchySyncTimer = window.setTimeout(() => {
    hierarchySyncTimer = null;
    void syncHierarchyToSqlite(data);
  }, 180);
}

export function persistPageContentLocal(content: PageContentData, immediate = false): void {
  void saveIdbPageContent(content);
  const existing = pageSyncTimers.get(content.pageId);
  if (existing !== undefined) clearTimeout(existing);

  if (immediate) {
    pageSyncTimers.delete(content.pageId);
    void syncPageToSqlite(content);
    return;
  }

  const timer = window.setTimeout(() => {
    pageSyncTimers.delete(content.pageId);
    void syncPageToSqlite(content);
  }, 220);
  pageSyncTimers.set(content.pageId, timer);
}

export async function loadPageContentLocal(pageId: string): Promise<PageContentData | null> {
  return loadIdbPageContent(pageId);
}

export function deletePageContentLocal(pageId: string): void {
  void deleteIdbPageContent(pageId);
  void fetch(`/api/storage/pages/${encodeURIComponent(pageId)}`, { method: 'DELETE' }).catch(() => {});
}

export function persistSettingsLocal(prefs: AppPreferences, immediate = false): void {
  if (settingsSyncTimer !== null) {
    clearTimeout(settingsSyncTimer);
    settingsSyncTimer = null;
  }
  const send = () => {
    void fetch('/api/storage/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(prefs),
      keepalive: true,
    }).catch(() => {});
  };
  if (immediate) {
    send();
    return;
  }
  settingsSyncTimer = window.setTimeout(() => {
    settingsSyncTimer = null;
    send();
  }, 220);
}

export async function createLocalBackupOnDisk(): Promise<{ filename: string; sizeBytes: number } | null> {
  try {
    const res = await fetch('/api/storage/backup', { method: 'POST' });
    if (!res.ok) return null;
    return (await res.json()) as { filename: string; sizeBytes: number };
  } catch {
    return null;
  }
}
