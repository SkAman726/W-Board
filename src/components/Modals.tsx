import React, { useState } from 'react';
import {
  Download,
  FileText,
  FileUp,
  HardDrive,
  Image as ImageIcon,
  Keyboard,
  Search,
  Trash2,
  Upload,
  X,
  Loader2,
} from 'lucide-react';
import type {
  Notebook,
  PageContentData,
  PageMeta,
  PageMode,
  PageOrientation,
  PageSize,
  PageTemplateId,
  PaperStyle,
  Section,
  ShortcutAction,
  ShortcutMap,
} from '../types';
import { formatKeyEventToCombo, SHORTCUT_LABELS } from '../lib/shortcuts';
import { DEFAULT_SHORTCUTS } from '../lib/defaults';

const ModalShell: React.FC<{
  title: string;
  onClose: () => void;
  widthClass?: string;
  children: React.ReactNode;
}> = ({ title, onClose, widthClass = 'max-w-lg', children }) => (
  <div
    className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    onMouseDown={onClose}
  >
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className={`w-full ${widthClass} bg-th-surface text-th-fg border border-th-border rounded-2xl shadow-2xl th-card overflow-hidden flex flex-col max-h-[86vh]`}
    >
      <div className="flex items-center justify-between px-5 py-3.5 bg-th-header text-th-header-fg border-b border-th-header-border">
        <h2 className="font-display text-sm font-semibold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="p-1.5 rounded-lg text-th-header-muted hover:text-th-header-fg hover:bg-th-header-hover transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 overflow-y-auto">{children}</div>
    </div>
  </div>
);

/* ---------------- 1. PAGE SETTINGS MODAL ---------------- */
export const PageSettingsModal: React.FC<{
  page: PageMeta;
  onUpdate: (patch: Partial<PageMeta>) => void;
  onClose: () => void;
}> = ({ page, onUpdate, onClose }) => {
  const PAPER_COLORS = ['#141918', '#1A221F', '#2D3250', '#1E3B2F', '#F5F0E6', '#F4F0E2', '#FAF6E6', '#FFFFFF'];

  return (
    <ModalShell title="Page Setup" onClose={onClose} widthClass="max-w-md">
      <div className="space-y-4 text-xs">
        <div className="space-y-1.5">
          <label className="font-semibold text-th-fg">Canvas Mode</label>
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-th-surface-2 border border-th-border">
            {(['infinite', 'fixed'] as PageMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onUpdate({ pageMode: m })}
                className={`py-1.5 rounded-md capitalize transition-colors ${
                  page.pageMode === m
                    ? 'bg-th-accent text-th-accent-fg'
                    : 'text-th-fg-2 hover:bg-th-hover'
                }`}
              >
                {m === 'infinite' ? 'Infinite Canvas' : 'Fixed Page'}
              </button>
            ))}
          </div>
        </div>

        {page.pageMode === 'fixed' && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-th-fg">Page Size</label>
              <select
                value={page.pageSize}
                onChange={(e) => onUpdate({ pageSize: e.target.value as PageSize })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-th-surface-2 border border-th-border text-th-fg outline-none"
              >
                <option value="A4">A4 (794 × 1123)</option>
                <option value="A3">A3 (1123 × 1587)</option>
                <option value="Letter">US Letter (816 × 1056)</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-th-fg">Orientation</label>
              <select
                value={page.orientation}
                onChange={(e) => onUpdate({ orientation: e.target.value as PageOrientation })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-th-surface-2 border border-th-border text-th-fg outline-none"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </div>
            {page.pageSize === 'custom' && (
              <>
                <div className="space-y-1">
                  <label className="text-th-muted">Width (px)</label>
                  <input
                    type="number"
                    min={300}
                    max={4000}
                    value={page.customWidth || 900}
                    onChange={(e) => onUpdate({ customWidth: Number(e.target.value) || 900 })}
                    className="w-full px-2 py-1.5 rounded-lg bg-th-surface-2 border border-th-border text-th-fg font-sans tabular-nums outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-th-muted">Height (px)</label>
                  <input
                    type="number"
                    min={300}
                    max={4000}
                    value={page.customHeight || 1200}
                    onChange={(e) => onUpdate({ customHeight: Number(e.target.value) || 1200 })}
                    className="w-full px-2 py-1.5 rounded-lg bg-th-surface-2 border border-th-border text-th-fg font-sans tabular-nums outline-none"
                  />
                </div>
              </>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="font-semibold text-th-fg">Paper Pattern</label>
          <div className="grid grid-cols-4 gap-1.5">
            {(['dot', 'grid', 'ruled', 'blank'] as PaperStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => onUpdate({ paperStyle: style })}
                className={`py-2 rounded-lg border capitalize transition-colors ${
                  page.paperStyle === style
                    ? 'border-th-accent bg-th-active text-th-fg font-semibold'
                    : 'border-th-border text-th-fg-2 hover:bg-th-hover'
                }`}
              >
                {style}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="font-semibold text-th-fg">Template</label>
          <select
            value={page.templateId || 'none'}
            onChange={(e) => onUpdate({ templateId: e.target.value as PageTemplateId })}
            className="w-full px-2.5 py-1.5 rounded-lg bg-th-surface-2 border border-th-border text-th-fg outline-none"
          >
            <option value="none">None</option>
            <option value="cornell">Cornell Notes</option>
            <option value="planner">Daily Planner</option>
            <option value="storyboard">Storyboard (6 Frames)</option>
            <option value="isometric">Isometric Grid</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="font-semibold text-th-fg">Background</label>
          <div className="flex items-center gap-2 flex-wrap">
            {PAPER_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdate({ backgroundColor: hex })}
                className={`w-7 h-7 rounded-lg border border-th-border-strong ${
                  page.backgroundColor.toUpperCase() === hex.toUpperCase()
                    ? 'ring-2 ring-th-accent ring-offset-2 ring-offset-th-surface'
                    : ''
                }`}
                style={{ backgroundColor: hex }}
                title={hex}
              />
            ))}
            <input
              type="color"
              value={page.backgroundColor}
              onChange={(e) => onUpdate({ backgroundColor: e.target.value })}
              className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
              title="Custom paper color"
            />
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------------- 2. GLOBAL SEARCH MODAL ---------------- */
export const GlobalSearchModal: React.FC<{
  notebooks: Notebook[];
  sections: Section[];
  pages: PageMeta[];
  contentsCache: Record<string, PageContentData>;
  onJumpToPage: (notebookId: string, sectionId: string, pageId: string) => void;
  onClose: () => void;
}> = ({ notebooks, sections, pages, contentsCache, onJumpToPage, onClose }) => {
  const [queryText, setQueryText] = useState('');
  const q = queryText.trim().toLowerCase();

  const matches: Array<{
    notebookId: string;
    sectionId: string;
    pageId: string;
    title: string;
    breadcrumb: string;
    snippet: string;
    matchType: string;
  }> = [];

  if (q.length > 0) {
    for (const p of pages) {
      const nb = notebooks.find((n) => n.id === p.notebookId);
      const sec = sections.find((s) => s.id === p.sectionId);
      const breadcrumb = `${nb?.name || 'Notebook'} / ${sec?.name || 'Section'}`;
      const content = contentsCache[p.id];
      const typedText = content?.textBoxes.map((t) => t.plainText).join(' ') || '';

      if (p.title.toLowerCase().includes(q)) {
        matches.push({ notebookId: p.notebookId, sectionId: p.sectionId, pageId: p.id, title: p.title, breadcrumb, snippet: 'Page title', matchType: 'Title' });
      } else if (nb?.name.toLowerCase().includes(q) || sec?.name.toLowerCase().includes(q)) {
        matches.push({ notebookId: p.notebookId, sectionId: p.sectionId, pageId: p.id, title: p.title, breadcrumb, snippet: 'Notebook or section', matchType: 'Folder' });
      } else if (typedText.toLowerCase().includes(q)) {
        const idx = typedText.toLowerCase().indexOf(q);
        const snippet = typedText.slice(Math.max(0, idx - 30), idx + 90);
        matches.push({ notebookId: p.notebookId, sectionId: p.sectionId, pageId: p.id, title: p.title, breadcrumb, snippet: `…${snippet}…`, matchType: 'Text' });
      }
    }
  }

  return (
    <ModalShell title="Search" onClose={onClose} widthClass="max-w-xl">
      <div className="space-y-3">
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-th-surface-2 border border-th-border focus-within:border-th-accent">
          <Search className="w-4 h-4 text-th-muted shrink-0" />
          <input
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search notebooks, pages, or text..."
            className="flex-1 bg-transparent text-sm text-th-fg placeholder:text-th-muted outline-none"
          />
        </div>

        <div className="space-y-1 max-h-80 overflow-y-auto">
          {!q ? (
            <p className="text-xs text-th-muted py-6 text-center">
              {notebooks.length} notebook{notebooks.length === 1 ? '' : 's'} · {pages.length} page{pages.length === 1 ? '' : 's'}
            </p>
          ) : matches.length === 0 ? (
            <p className="text-xs text-th-muted py-6 text-center">
              No results for &ldquo;{queryText}&rdquo;
            </p>
          ) : (
            matches.map((m) => (
              <button
                key={`${m.pageId}-${m.matchType}`}
                type="button"
                onClick={() => {
                  onJumpToPage(m.notebookId, m.sectionId, m.pageId);
                  onClose();
                }}
                className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-th-hover transition-colors space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-th-fg truncate">
                    {m.title}
                  </span>
                  <span className="text-[11px] text-th-muted shrink-0">{m.matchType}</span>
                </div>
                <div className="text-xs text-th-muted truncate">
                  {m.breadcrumb} · {m.snippet}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------------- 3. EXPORT & IMPORT MODAL ---------------- */
export const ExportImportModal: React.FC<{
  busyAction: string | null;
  onExportPagePNG: () => void;
  onExportPagePDF: () => void;
  onExportNotebookPDF: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onImportPdfBackground: (file: File) => void;
  onImportImage: (file: File) => void;
  onClose: () => void;
}> = ({
  busyAction,
  onExportPagePNG,
  onExportPagePDF,
  onExportNotebookPDF,
  onExportBackup,
  onImportBackup,
  onImportPdfBackground,
  onImportImage,
  onClose,
}) => (
  <ModalShell title="Export & Import" onClose={onClose} widthClass="max-w-md">
    <div className="space-y-5 text-xs">
      <div className="space-y-2">
        <h3 className="font-display font-semibold text-th-fg">Export</h3>
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onExportPagePNG}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border/60 transition-colors"
          >
            <span className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-th-accent" /> Active Page (PNG)
            </span>
            {busyAction === 'png' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-th-muted" />}
          </button>
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onExportPagePDF}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border/60 transition-colors"
          >
            <span className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-th-accent-2" /> Active Page (PDF)
            </span>
            {busyAction === 'pdf-page' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-th-muted" />}
          </button>
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onExportNotebookPDF}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border/60 transition-colors"
          >
            <span className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-th-accent-2" /> Full Notebook (PDF)
            </span>
            {busyAction === 'pdf-nb' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-th-muted" />}
          </button>
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onExportBackup}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border/60 transition-colors"
          >
            <span className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-th-muted" /> Notebook Backup (.wboard.json)
            </span>
            <Download className="w-4 h-4 text-th-muted" />
          </button>
        </div>
      </div>

      <div className="space-y-2 pt-4 border-t border-th-border">
        <h3 className="font-display font-semibold text-th-fg">Import</h3>
        <div className="grid grid-cols-1 gap-2">
          <label className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border/60 font-medium cursor-pointer transition-colors">
            <span className="flex items-center gap-2">
              <FileUp className="w-4 h-4 text-th-accent-2" /> Import PDF Background
            </span>
            {busyAction === 'pdf-import' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4 text-th-muted" />}
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportPdfBackground(f);
              }}
            />
          </label>
          <label className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border/60 font-medium cursor-pointer transition-colors">
            <span className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-th-accent" /> Insert Image
            </span>
            <Upload className="w-4 h-4 text-th-muted" />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onImportImage(f);
                  onClose();
                }
              }}
            />
          </label>
          <label className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border/60 font-medium cursor-pointer transition-colors">
            <span className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-th-accent-2" /> Restore Backup (.wboard.json)
            </span>
            <Upload className="w-4 h-4 text-th-muted" />
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onImportBackup(f);
                  onClose();
                }
              }}
            />
          </label>
        </div>
      </div>
    </div>
  </ModalShell>
);

/* ---------------- 4. KEYBOARD SHORTCUTS MODAL ---------------- */
export const ShortcutsModal: React.FC<{
  shortcuts: ShortcutMap;
  onChangeShortcuts: (next: ShortcutMap) => void;
  onClose: () => void;
}> = ({ shortcuts, onChangeShortcuts, onClose }) => {
  const [recordingAction, setRecordingAction] = useState<ShortcutAction | null>(null);

  const handleKeyCapture = (e: React.KeyboardEvent) => {
    if (!recordingAction) return;
    e.preventDefault();
    e.stopPropagation();
    const combo = formatKeyEventToCombo(e.nativeEvent);
    if (!combo) return;
    onChangeShortcuts({ ...shortcuts, [recordingAction]: combo });
    setRecordingAction(null);
  };

  return (
    <ModalShell title="Shortcuts" onClose={onClose} widthClass="max-w-lg">
      <div className="space-y-3 text-xs" onKeyDown={handleKeyCapture}>
        <div className="flex items-center justify-between gap-2 text-th-muted">
          <p>Click a binding to assign a key or tablet button.</p>
          <button
            type="button"
            onClick={() => onChangeShortcuts(DEFAULT_SHORTCUTS)}
            className="font-semibold text-th-fg underline decoration-th-accent underline-offset-2 hover:opacity-80 whitespace-nowrap shrink-0"
          >
            Reset
          </button>
        </div>

        <div className="divide-y divide-th-border max-h-96 overflow-y-auto">
          {(Object.keys(SHORTCUT_LABELS) as ShortcutAction[]).map((action) => {
            const isRecording = recordingAction === action;
            return (
              <div key={action} className="flex items-center justify-between py-2 gap-3">
                <span className="text-th-fg">{SHORTCUT_LABELS[action]}</span>
                <button
                  type="button"
                  onClick={() => setRecordingAction(isRecording ? null : action)}
                  className={`px-2.5 py-1 rounded-md font-sans font-medium text-[11px] tabular-nums border transition-colors ${
                    isRecording
                      ? 'border-th-accent bg-th-accent text-th-accent-fg'
                      : 'border-th-border bg-th-surface-2 text-th-fg hover:border-th-accent'
                  }`}
                >
                  {isRecording ? 'Press key...' : shortcuts[action]}
                </button>
              </div>
            );
          })}
        </div>
        <div className="pt-2 border-t border-th-border flex items-center gap-2 text-[11px] text-th-muted">
          <Keyboard className="w-3.5 h-3.5 shrink-0" />
          <span>Space + Drag to pan · Ctrl + Scroll to zoom</span>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------------- 5. CONFIRM DELETE MODAL ---------------- */
export const ConfirmModal: React.FC<{
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ title, message, confirmLabel = 'Delete', onConfirm, onCancel }) => (
  <ModalShell title={title} onClose={onCancel} widthClass="max-w-sm">
    <div className="space-y-4 text-xs">
      <p className="text-th-fg-2 leading-relaxed">{message}</p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border/60 transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white flex items-center gap-1.5 transition-colors th-btn-pop"
        >
          <Trash2 className="w-3.5 h-3.5" /> {confirmLabel}
        </button>
      </div>
    </div>
  </ModalShell>
);
