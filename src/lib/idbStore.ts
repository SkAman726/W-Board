import type { Notebook, PageContentData, PageMeta, Section, Workspace } from '../types';

const DB_NAME = 'skribble_local_db';
const DB_VERSION = 1;

export interface LocalDataSnapshot {
  workspaces: Workspace[];
  notebooks: Notebook[];
  sections: Section[];
  pages: PageMeta[];
  contents: Record<string, PageContentData>;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv');
      }
      if (!db.objectStoreNames.contains('pageContents')) {
        db.createObjectStore('pageContents');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadLocalHierarchy(scopeKey: string): Promise<{
  workspaces: Workspace[];
  notebooks: Notebook[];
  sections: Section[];
  pages: PageMeta[];
} | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readonly');
      const store = tx.objectStore('kv');
      const req = store.get(`hierarchy:${scopeKey}`);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error('IndexedDB loadLocalHierarchy error:', err);
    return null;
  }
}

export async function saveLocalHierarchy(
  scopeKey: string,
  data: {
    workspaces: Workspace[];
    notebooks: Notebook[];
    sections: Section[];
    pages: PageMeta[];
  }
): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(data, `hierarchy:${scopeKey}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('IndexedDB saveLocalHierarchy error:', err);
  }
}

export async function loadLocalPageContent(pageId: string): Promise<PageContentData | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('pageContents', 'readonly');
      const req = tx.objectStore('pageContents').get(pageId);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error('IndexedDB loadLocalPageContent error:', err);
    return null;
  }
}

export async function saveLocalPageContent(content: PageContentData): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('pageContents', 'readwrite');
      tx.objectStore('pageContents').put(content, content.pageId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('IndexedDB saveLocalPageContent error:', err);
  }
}

export async function deleteLocalPageContent(pageId: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('pageContents', 'readwrite');
      tx.objectStore('pageContents').delete(pageId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('IndexedDB deleteLocalPageContent error:', err);
  }
}

export async function loadAllLocalPageContents(): Promise<Record<string, PageContentData>> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('pageContents', 'readonly');
      const store = tx.objectStore('pageContents');
      const result: Record<string, PageContentData> = {};
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value as PageContentData;
          if (val && typeof val.pageId === 'string') {
            result[val.pageId] = val;
          }
          cursor.continue();
        } else {
          resolve(result);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error('IndexedDB loadAllLocalPageContents error:', err);
    return {};
  }
}
