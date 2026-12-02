import type { PageContentData, PageMeta } from '../types';

export interface PageHistoryEntry {
  label: string;
  content: PageContentData;
  paperMeta?: Pick<
    PageMeta,
    | 'backgroundColor'
    | 'paperStyle'
    | 'pageMode'
    | 'pageSize'
    | 'orientation'
    | 'customWidth'
    | 'customHeight'
    | 'templateId'
  >;
}

const MAX_HISTORY = 80;

export class PageHistoryManager {
  private stacks = new Map<string, { past: PageHistoryEntry[]; future: PageHistoryEntry[] }>();

  private getStack(pageId: string) {
    let s = this.stacks.get(pageId);
    if (!s) {
      s = { past: [], future: [] };
      this.stacks.set(pageId, s);
    }
    return s;
  }

  push(pageId: string, entry: PageHistoryEntry) {
    const stack = this.getStack(pageId);
    // Deep-clone entry safely so later mutations never corrupt history
    const cloned: PageHistoryEntry = structuredClone(entry);
    stack.past.push(cloned);
    if (stack.past.length > MAX_HISTORY) {
      stack.past.shift();
    }
    stack.future = [];
  }

  canUndo(pageId: string): boolean {
    return this.getStack(pageId).past.length > 0;
  }

  canRedo(pageId: string): boolean {
    return this.getStack(pageId).future.length > 0;
  }

  undo(pageId: string, current: PageHistoryEntry): PageHistoryEntry | null {
    const stack = this.getStack(pageId);
    const prev = stack.past.pop();
    if (!prev) return null;
    stack.future.push(structuredClone(current));
    return structuredClone(prev);
  }

  redo(pageId: string, current: PageHistoryEntry): PageHistoryEntry | null {
    const stack = this.getStack(pageId);
    const next = stack.future.pop();
    if (!next) return null;
    stack.past.push(structuredClone(current));
    return structuredClone(next);
  }

  clearPage(pageId: string) {
    this.stacks.delete(pageId);
  }
}
