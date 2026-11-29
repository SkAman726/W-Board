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
    className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
    onMouseDown={onClose}
  >
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className={`w-full ${widthClass} bg-white dark:bg-[#141824] border border-slate-200 dark:border-[#2A3144] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]`}
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-[#252B3B]">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F2536]"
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
  const PAPER_COLORS = ['#0E1117', '#131722', '#1C1E26', '#FFFFFF', '#FAF8F5', '#F4F6F9', '#FEFCE8', '#F0F9FF'];

  return (
    <ModalShell title="Page & Paper Setup" onClose={onClose} widthClass="max-w-md">
      <div className="space-y-4 text-xs">
        <div className="space-y-1.5">
          <label className="font-medium text-slate-700 dark:text-slate-300">Canvas Mode</label>
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#1C2130]">
            {(['infinite', 'fixed'] as PageMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onUpdate({ pageMode: m })}
                className={`py-1.5 rounded-md font-medium capitalize transition-colors ${
                  page.pageMode === m
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#252B3B]'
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
              <label className="font-medium text-slate-700 dark:text-slate-300">Page Size</label>
              <select
                value={page.pageSize}
                onChange={(e) => onUpdate({ pageSize: e.target.value as PageSize })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] border border-slate-200 dark:border-[#2D3548] text-slate-900 dark:text-slate-100 outline-none"
              >
                <option value="A4">A4 (794 × 1123)</option>
                <option value="A3">A3 (1123 × 1587)</option>
                <option value="Letter">US Letter (816 × 1056)</option>
                <option value="custom">Custom Dimensions</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-slate-700 dark:text-slate-300">Orientation</label>
              <select
                value={page.orientation}
                onChange={(e) => onUpdate({ orientation: e.target.value as PageOrientation })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] border border-slate-200 dark:border-[#2D3548] text-slate-900 dark:text-slate-100 outline-none"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </div>
            {page.pageSize === 'custom' && (
              <>
                <div className="space-y-1">
                  <label className="text-slate-500">Width (px)</label>
                  <input
                    type="number"
                    min={300}
                    max={4000}
                    value={page.customWidth || 900}
                    onChange={(e) => onUpdate({ customWidth: Number(e.target.value) || 900 })}
                    className="w-full px-2 py-1.5 rounded bg-slate-100 dark:bg-[#1C2130] border border-slate-200 dark:border-[#2D3548] font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-slate-500">Height (px)</label>
                  <input
                    type="number"
                    min={300}
                    max={4000}
                    value={page.customHeight || 1200}
                    onChange={(e) => onUpdate({ customHeight: Number(e.target.value) || 1200 })}
                    className="w-full px-2 py-1.5 rounded bg-slate-100 dark:bg-[#1C2130] border border-slate-200 dark:border-[#2D3548] font-mono tabular-nums"
                  />
                </div>
              </>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="font-medium text-slate-700 dark:text-slate-300">Paper Pattern</label>
          <div className="grid grid-cols-4 gap-1.5">
            {(['dot', 'grid', 'ruled', 'blank'] as PaperStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => onUpdate({ paperStyle: style })}
                className={`py-2 rounded-lg border font-medium capitalize transition-colors ${
                  page.paperStyle === style
                    ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-400'
                    : 'border-slate-200 dark:border-[#2D3548] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C2130]'
                }`}
              >
                {style}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="font-medium text-slate-700 dark:text-slate-300">Page Template</label>
          <select
            value={page.templateId || 'none'}
            onChange={(e) => onUpdate({ templateId: e.target.value as PageTemplateId })}
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] border border-slate-200 dark:border-[#2D3548] text-slate-900 dark:text-slate-100 outline-none"
          >
            <option value="none">None (Clean Paper)</option>
            <option value="cornell">Cornell Lecture Notes</option>
            <option value="planner">Daily Schedule &amp; Priorities</option>
            <option value="storyboard">Storyboard (6 Frames)</option>
            <option value="isometric">Isometric Drafting Grid</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="font-medium text-slate-700 dark:text-slate-300">Page Background Color</label>
          <div className="flex items-center gap-2 flex-wrap">
            {PAPER_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdate({ backgroundColor: hex })}
                className={`w-7 h-7 rounded-lg border border-slate-300 dark:border-[#3A435B] ${
                  page.backgroundColor.toUpperCase() === hex.toUpperCase()
                    ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-[#141824]'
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
        matches.push({ notebookId: p.notebookId, sectionId: p.sectionId, pageId: p.id, title: p.title, breadcrumb, snippet: 'Matched page title', matchType: 'Page Title' });
      } else if (nb?.name.toLowerCase().includes(q) || sec?.name.toLowerCase().includes(q)) {
        matches.push({ notebookId: p.notebookId, sectionId: p.sectionId, pageId: p.id, title: p.title, breadcrumb, snippet: 'Matched notebook or section name', matchType: 'Hierarchy' });
      } else if (typedText.toLowerCase().includes(q)) {
        const idx = typedText.toLowerCase().indexOf(q);
        const snippet = typedText.slice(Math.max(0, idx - 30), idx + 90);
        matches.push({ notebookId: p.notebookId, sectionId: p.sectionId, pageId: p.id, title: p.title, breadcrumb, snippet: `…${snippet}…`, matchType: 'Typed Text' });
      }
    }
  }

  return (
    <ModalShell title="Search All Notebooks & Pages" onClose={onClose} widthClass="max-w-xl">
      <div className="space-y-3">
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#1C2130] border border-slate-200 dark:border-[#2D3548]">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search notebooks, sections, page titles, or typed notes..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white outline-none"
          />
        </div>

        <div className="space-y-1 max-h-80 overflow-y-auto">
          {!q ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              Type to search across {notebooks.length} notebook{notebooks.length === 1 ? '' : 's'} and {pages.length} page{pages.length === 1 ? '' : 's'}.
            </p>
          ) : matches.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              No matching notebooks, sections, pages, or text notes found for &ldquo;{queryText}&rdquo;.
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
                className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1C2130] transition-colors space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {m.title}
                  </span>
                  <span className="text-[11px] text-slate-400 shrink-0">{m.matchType}</span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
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
  <ModalShell title="Export & Import Studio" onClose={onClose} widthClass="max-w-md">
    <div className="space-y-5 text-xs">
      <div className="space-y-2">
        <h3 className="font-display font-semibold text-slate-900 dark:text-slate-100">Export</h3>
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onExportPagePNG}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] hover:bg-slate-200 dark:hover:bg-[#252B3B] text-slate-800 dark:text-slate-100 font-medium transition-colors"
          >
            <span className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-blue-500" /> Export Active Page as High-DPI PNG
            </span>
            {busyAction === 'png' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-slate-400" />}
          </button>
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onExportPagePDF}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] hover:bg-slate-200 dark:hover:bg-[#252B3B] text-slate-800 dark:text-slate-100 font-medium transition-colors"
          >
            <span className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-500" /> Export Active Page as PDF
            </span>
            {busyAction === 'pdf-page' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-slate-400" />}
          </button>
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onExportNotebookPDF}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] hover:bg-slate-200 dark:hover:bg-[#252B3B] text-slate-800 dark:text-slate-100 font-medium transition-colors"
          >
            <span className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-amber-500" /> Export Full Notebook as Multi-Page PDF
            </span>
            {busyAction === 'pdf-nb' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-slate-400" />}
          </button>
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onExportBackup}
            className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] hover:bg-slate-200 dark:hover:bg-[#252B3B] text-slate-800 dark:text-slate-100 font-medium transition-colors"
          >
            <span className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-slate-500" /> Download Notebook Backup (.skribble.json)
            </span>
            <Download className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      </div>

      <div className="space-y-2 pt-4 border-t border-slate-200 dark:border-[#252B3B]">
        <h3 className="font-display font-semibold text-slate-900 dark:text-slate-100">Import</h3>
        <div className="grid grid-cols-1 gap-2">
          <label className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] hover:bg-slate-200 dark:hover:bg-[#252B3B] text-slate-800 dark:text-slate-100 font-medium cursor-pointer transition-colors">
            <span className="flex items-center gap-2">
              <FileUp className="w-4 h-4 text-blue-500" /> Import PDF Pages as Writable Background
            </span>
            {busyAction === 'pdf-import' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4 text-slate-400" />}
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
          <label className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] hover:bg-slate-200 dark:hover:bg-[#252B3B] text-slate-800 dark:text-slate-100 font-medium cursor-pointer transition-colors">
            <span className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-emerald-500" /> Insert Image onto Canvas
            </span>
            <Upload className="w-4 h-4 text-slate-400" />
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
          <label className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] hover:bg-slate-200 dark:hover:bg-[#252B3B] text-slate-800 dark:text-slate-100 font-medium cursor-pointer transition-colors">
            <span className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-amber-500" /> Restore Notebook Backup (.skribble.json)
            </span>
            <Upload className="w-4 h-4 text-slate-400" />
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

/* ---------------- 5. KEYBOARD & TABLET SHORTCUTS MODAL ---------------- */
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
    <ModalShell title="Keyboard & Graphic Tablet Button Shortcuts" onClose={onClose} widthClass="max-w-lg">
      <div className="space-y-3 text-xs" onKeyDown={handleKeyCapture}>
        <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
          <p>
            Click any binding and press a key combination or tablet express button (Huion, XP-Pen, Wacom).
          </p>
          <button
            type="button"
            onClick={() => onChangeShortcuts(DEFAULT_SHORTCUTS)}
            className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 font-medium"
          >
            Reset Defaults
          </button>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-[#252B3B] max-h-96 overflow-y-auto">
          {(Object.keys(SHORTCUT_LABELS) as ShortcutAction[]).map((action) => {
            const isRecording = recordingAction === action;
            return (
              <div key={action} className="flex items-center justify-between py-2 gap-3">
                <span className="text-slate-700 dark:text-slate-200">{SHORTCUT_LABELS[action]}</span>
                <button
                  type="button"
                  onClick={() => setRecordingAction(isRecording ? null : action)}
                  className={`px-2.5 py-1 rounded-md font-mono text-[11px] tabular-nums border transition-colors ${
                    isRecording
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-[#2D3548] bg-slate-100 dark:bg-[#1C2130] text-slate-800 dark:text-slate-200 hover:border-blue-500'
                  }`}
                >
                  {isRecording ? 'Press key...' : shortcuts[action]}
                </button>
              </div>
            );
          })}
        </div>
        <div className="pt-2 border-t border-slate-200 dark:border-[#252B3B] flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <Keyboard className="w-3.5 h-3.5 shrink-0" />
          <span>Hold Space + Drag anywhere on canvas to pan · Ctrl + Scroll to zoom smoothly.</span>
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
      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{message}</p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1C2130] text-slate-700 dark:text-slate-200 font-medium"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium flex items-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" /> {confirmLabel}
        </button>
      </div>
    </div>
  </ModalShell>
);
