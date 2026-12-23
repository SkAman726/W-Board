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
const FOLDER_PARENTS_KEY = 'wboard_folder_parents_v1';
const pageSyncTimers = new Map<string, number>();
let hierarchySyncTimer: number | null = null;
let settingsSyncTimer: number | null = null;
let lastSavedFolderParentsJson = '';

function sanitizeFolderParentsMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && typeof v === 'string' && k && v && k !== v) {
      out[k] = v;
    }
  }
  return out;
}

export function buildFolderParentsMap(notebooks: Notebook[]): Record<string, string> {
  const validIds = new Set(notebooks.map((n) => n.id));
  const out: Record<string, string> = {};
  for (const nb of notebooks) {
    if (nb.parentId && nb.parentId !== nb.id && validIds.has(nb.parentId)) {
      out[nb.id] = nb.parentId;
    }
  }
  return out;
}

function loadLocalFolderParents(): { exists: boolean; map: Record<string, string> } {
  try {
    const raw = localStorage.getItem(FOLDER_PARENTS_KEY);
    if (raw === null) return { exists: false, map: {} };
    return { exists: true, map: sanitizeFolderParentsMap(JSON.parse(raw)) };
  } catch {
    return { exists: false, map: {} };
  }
}

export function saveLocalFolderParents(notebooks: Notebook[]): {
  map: Record<string, string>;
  changed: boolean;
} {
  const map = buildFolderParentsMap(notebooks);
  const serialized = JSON.stringify(map);
  const changed = serialized !== lastSavedFolderParentsJson;
  lastSavedFolderParentsJson = serialized;
  try {
    localStorage.setItem(FOLDER_PARENTS_KEY, serialized);
  } catch {
    // ignore storage quota errors
  }
  return { map, changed };
}

function applySavedFolderParents(
  notebooks: Notebook[],
  settingsParents?: unknown
): Notebook[] {
  const localState = loadLocalFolderParents();
  const fallbackMap = localState.exists
    ? localState.map
    : sanitizeFolderParentsMap(settingsParents);
  const hasFallback = Object.keys(fallbackMap).length > 0;
  if (!hasFallback) return notebooks;

  const validIds = new Set(notebooks.map((n) => n.id));
  // Build provisional parent lookup to guard against cycles
  const resolvedParent = new Map<string, string>();
  for (const nb of notebooks) {
    if (nb.parentId && nb.parentId !== nb.id && validIds.has(nb.parentId)) {
      resolvedParent.set(nb.id, nb.parentId);
    }
  }

  const wouldCycle = (childId: string, parentId: string): boolean => {
    const seen = new Set<string>([childId]);
    let cur: string | undefined = parentId;
    while (cur) {
      if (seen.has(cur)) return true;
      seen.add(cur);
      cur = resolvedParent.get(cur);
    }
    return false;
  };

  let restoredAny = false;
  const result = notebooks.map((nb) => {
    if (nb.parentId && nb.parentId !== nb.id && validIds.has(nb.parentId)) {
      return nb;
    }
    const candidate = fallbackMap[nb.id];
    if (candidate && candidate !== nb.id && validIds.has(candidate) && !wouldCycle(nb.id, candidate)) {
      resolvedParent.set(nb.id, candidate);
      restoredAny = true;
      return { ...nb, parentId: candidate };
    }
    return nb;
  });

  if (restoredAny || !localState.exists) {
    saveLocalFolderParents(result);
  }
  return result;
}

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
        settings: (Partial<AppPreferences> & { folderParents?: Record<string, string> }) | null;
      };

      const settingsParents = data.settings?.folderParents;

      if (data.hierarchy && data.hierarchy.workspaces.length > 0 && data.hierarchy.notebooks.length > 0) {
        const restoredNotebooks = applySavedFolderParents(data.hierarchy.notebooks, settingsParents);
        const restoredHierarchy: LocalHierarchy = {
          ...data.hierarchy,
          notebooks: restoredNotebooks,
        };
        lastSavedFolderParentsJson = JSON.stringify(buildFolderParentsMap(restoredNotebooks));
        // Keep IndexedDB mirror warm for instant offline fallback
        void saveIdbHierarchy(LOCAL_SCOPE, restoredHierarchy);
        return {
          hierarchy: restoredHierarchy,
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
        const restoredNotebooks = applySavedFolderParents(idbHierarchy.notebooks, settingsParents);
        const restoredHierarchy: LocalHierarchy = {
          ...idbHierarchy,
          notebooks: restoredNotebooks,
        };
        lastSavedFolderParentsJson = JSON.stringify(buildFolderParentsMap(restoredNotebooks));
        void syncHierarchyToSqlite(restoredHierarchy);
        for (const content of Object.values(idbContents)) {
          void syncPageToSqlite(content);
        }
        return {
          hierarchy: restoredHierarchy,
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
  const restoredIdbHierarchy = idbHierarchy
    ? {
        ...idbHierarchy,
        notebooks: applySavedFolderParents(idbHierarchy.notebooks),
      }
    : null;
  if (restoredIdbHierarchy) {
    lastSavedFolderParentsJson = JSON.stringify(
      buildFolderParentsMap(restoredIdbHierarchy.notebooks)
    );
  }
  return {
    hierarchy: restoredIdbHierarchy,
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
      keepalive: true,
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

export function persistHierarchy(data: LocalHierarchy, immediate = false): {
  folderParentsChanged: boolean;
} {
  const { changed: folderParentsChanged } = saveLocalFolderParents(data.notebooks);
  void saveIdbHierarchy(LOCAL_SCOPE, data);
  if (hierarchySyncTimer !== null) {
    clearTimeout(hierarchySyncTimer);
    hierarchySyncTimer = null;
  }
  if (immediate || folderParentsChanged) {
    void syncHierarchyToSqlite(data);
  } else {
    hierarchySyncTimer = window.setTimeout(() => {
      hierarchySyncTimer = null;
      void syncHierarchyToSqlite(data);
    }, 180);
  }
  return { folderParentsChanged };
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
    const localParents = loadLocalFolderParents();
    const payload = localParents.exists
      ? { ...prefs, folderParents: localParents.map }
      : prefs;
    void fetch('/api/storage/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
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
