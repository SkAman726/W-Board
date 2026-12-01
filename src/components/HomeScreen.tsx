import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Smartphone,
  Trash2,
  BookOpen,
} from 'lucide-react';
import { drawPaperBackground, drawShape, drawStroke, getCachedImage } from '../engine/inkRenderer';
import { getPageContentBounds } from '../engine/spatialIndex';
import type { Notebook, PageContentData, PageMeta, Workspace } from '../types';

type HomeNavSelection =
  | { kind: 'all' }
  | { kind: 'folder'; notebookId: string }
  | { kind: 'recent' }
  | { kind: 'deleted' };

interface HomeScreenProps {
  workspace: Workspace | null;
  notebooks: Notebook[];
  pages: PageMeta[];
  contentsCache: Record<string, PageContentData>;
  onOpenPage: (pageId: string) => void;
  onCreateNote: (notebookId?: string) => void;
  onCreateFolder: (name: string) => string | undefined;
  onRenameFolder: (notebookId: string, name: string) => void;
  onDeleteFolder: (notebookId: string) => void;
  onUpdateWorkspaceDescription: (desc: string) => void;
  onUpdateFolderDescription: (notebookId: string, desc: string) => void;
  onRenamePage: (pageId: string, title: string) => void;
  onSoftDeletePage: (pageId: string) => void;
  onRestorePage: (pageId: string) => void;
  onPermanentDeletePage: (pageId: string) => void;
  onEmptyTrash: () => void;
  currentOpenPage?: PageMeta | null;
  onResumeCurrentPage?: () => void;
}

function formatShortDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

// Live miniature canvas renderer for a real note preview (paper + ink + shapes + images + text)
const NoteThumbnail: React.FC<{
  page?: PageMeta;
  content?: PageContentData;
  width: number;
  height: number;
  className?: string;
  emptyTone?: 'dark' | 'light';
}> = ({ page, content, width, height, className = '', emptyTone = 'dark' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgTick, setImgTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    if (!page) {
      ctx.fillStyle = emptyTone === 'light' ? '#F8FAFC' : '#1E232B';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      return;
    }

    const bounds = content ? getPageContentBounds(content) : null;
    let vp = { x: 0, y: 0, scale: 0.35 };

    if (bounds) {
      const pad = 48;
      const bw = Math.max(120, bounds.maxX - bounds.minX + pad * 2);
      const bh = Math.max(80, bounds.maxY - bounds.minY + pad * 2);
      const scale = Math.min(width / bw, height / bh, 0.85);
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      vp = {
        scale,
        x: width / 2 - cx * scale,
        y: height / 2 - cy * scale,
      };
    }

    drawPaperBackground(ctx, page, vp, width, height, emptyTone);

    if (content) {
      ctx.save();
      ctx.translate(vp.x, vp.y);
      ctx.scale(vp.scale, vp.scale);

      // 1. Images
      for (const im of content.images) {
        const img = getCachedImage(im.assetUrl, () => setImgTick((t) => t + 1));
        if (img) {
          ctx.save();
          ctx.globalAlpha = im.opacity;
          const cx = im.x + im.width / 2;
          const cy = im.y + im.height / 2;
          if (im.rotation) {
            ctx.translate(cx, cy);
            ctx.rotate(im.rotation);
            ctx.translate(-cx, -cy);
          }
          const sx = im.crop.x * img.naturalWidth;
          const sy = im.crop.y * img.naturalHeight;
          const sw = im.crop.w * img.naturalWidth;
          const sh = im.crop.h * img.naturalHeight;
          ctx.drawImage(img, sx, sy, sw, sh, im.x, im.y, im.width, im.height);
          ctx.restore();
        }
      }

      // 2. Highlighters first (behind normal ink)
      for (const st of content.strokes) {
        if (st.tool === 'highlighter') drawStroke(ctx, st);
      }

      // 3. Ink strokes
      for (const st of content.strokes) {
        if (st.tool !== 'highlighter') drawStroke(ctx, st);
      }

      // 4. Shapes
      for (const sh of content.shapes) {
        drawShape(ctx, sh);
      }

      // 5. Text boxes
      for (const tb of content.textBoxes) {
        if (!tb.plainText.trim()) continue;
        ctx.save();
        ctx.fillStyle = tb.color || '#F1F5F9';
        ctx.font = `500 ${Math.max(12, tb.fontSize)}px "DM Sans", sans-serif`;
        ctx.textBaseline = 'top';
        const lines = tb.plainText.split('\n').slice(0, 6);
        lines.forEach((line, idx) => {
          ctx.fillText(line.slice(0, 48), tb.x + 6, tb.y + 6 + idx * (tb.fontSize * 1.3));
        });
        ctx.restore();
      }

      ctx.restore();
    }

    ctx.restore();
  }, [page, content, width, height, emptyTone, imgTick]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: '100%' }}
      className={`block object-cover ${className}`}
    />
  );
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  workspace,
  notebooks,
  pages,
  contentsCache,
  onOpenPage,
  onCreateNote,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onUpdateWorkspaceDescription,
  onUpdateFolderDescription,
  onRenamePage,
  onSoftDeletePage,
  onRestorePage,
  onPermanentDeletePage,
  onEmptyTrash,
  currentOpenPage,
  onResumeCurrentPage,
}) => {
  const [nav, setNav] = useState<HomeNavSelection>({ kind: 'all' });
  const [deviceOpen, setDeviceOpen] = useState(true);
  const [extrasOpen, setExtrasOpen] = useState(true);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newMenuOpen, setNewMenuOpen] = useState(false);

  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState('');

  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [folderNameDraft, setFolderNameDraft] = useState('');

  const [renamingPageId, setRenamingPageId] = useState<string | null>(null);
  const [pageTitleDraft, setPageTitleDraft] = useState('');

  const activePages = useMemo(() => pages.filter((p) => !p.deletedAt), [pages]);
  const deletedPages = useMemo(
    () =>
      pages
        .filter((p) => Boolean(p.deletedAt))
        .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0)),
    [pages]
  );

  const recentPages = useMemo(
    () =>
      [...activePages].sort(
        (a, b) => (b.lastOpenedAt || b.updatedAt) - (a.lastOpenedAt || a.updatedAt)
      ),
    [activePages]
  );

  const selectedFolder = useMemo(
    () =>
      nav.kind === 'folder' ? notebooks.find((n) => n.id === nav.notebookId) || null : null,
    [nav, notebooks]
  );

  // If the selected folder gets deleted, fall back to root view
  useEffect(() => {
    if (nav.kind === 'folder' && !selectedFolder) {
      setNav({ kind: 'all' });
    }
  }, [nav, selectedFolder]);

  const folderPagesMap = useMemo(() => {
    const map = new Map<string, PageMeta[]>();
    for (const nb of notebooks) map.set(nb.id, []);
    for (const p of activePages) {
      const list = map.get(p.notebookId);
      if (list) list.push(p);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
    }
    return map;
  }, [notebooks, activePages]);

  const displayedNotes = useMemo(() => {
    if (nav.kind === 'folder' && selectedFolder) {
      return folderPagesMap.get(selectedFolder.id) || [];
    }
    if (nav.kind === 'recent') return recentPages;
    if (nav.kind === 'deleted') return deletedPages;
    return recentPages;
  }, [nav, selectedFolder, folderPagesMap, recentPages, deletedPages]);

  const headerTitle =
    nav.kind === 'folder' && selectedFolder
      ? selectedFolder.name
      : nav.kind === 'recent'
        ? 'Recently Opened'
        : nav.kind === 'deleted'
          ? 'Recently Deleted'
          : 'W Board';

  const headerDescription =
    nav.kind === 'folder' && selectedFolder
      ? selectedFolder.description || ''
      : nav.kind === 'all'
        ? workspace?.description || ''
        : nav.kind === 'recent'
          ? 'Jump right back into the notes you worked on most recently.'
          : 'Deleted notes stay here until you restore them or remove them permanently.';

  const headerCreatedAt =
    nav.kind === 'folder' && selectedFolder
      ? selectedFolder.createdAt
      : workspace?.createdAt || Date.now();

  const canEditHeaderDescription = nav.kind === 'all' || nav.kind === 'folder';

  const commitNewFolder = () => {
    const trimmed = newFolderName.trim();
    if (trimmed) {
      const createdId = onCreateFolder(trimmed);
      if (createdId) {
        setNav({ kind: 'folder', notebookId: createdId });
      }
    }
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const commitDescription = () => {
    const val = descDraft.trim();
    if (nav.kind === 'folder' && selectedFolder) {
      onUpdateFolderDescription(selectedFolder.id, val);
    } else if (nav.kind === 'all') {
      onUpdateWorkspaceDescription(val);
    }
    setEditingDesc(false);
  };

  const handlePrimaryNewNote = () => {
    const targetNbId = nav.kind === 'folder' && selectedFolder ? selectedFolder.id : undefined;
    onCreateNote(targetNbId);
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F4F5F7] dark:bg-[#18181A] text-slate-900 dark:text-[#EDEDEF] select-none">
      {/* Minimal Top Bar — strictly left controls (+ and Skribble), no import/settings/help */}
      <header className="h-12 shrink-0 px-3 flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.06] bg-white/80 dark:bg-[#131315]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrimaryNewNote}
            title="New Note"
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-100 dark:bg-[#1E1E22] hover:bg-slate-200 dark:hover:bg-[#2A2A30] text-slate-700 dark:text-slate-200 transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setNav({ kind: 'all' })}
            className={`h-8 px-3 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              nav.kind === 'all'
                ? 'bg-slate-200/90 dark:bg-[#232328] text-slate-900 dark:text-white'
                : 'bg-slate-100/80 dark:bg-[#1C1C20] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#26262C]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 opacity-80" />
            <span className="font-display font-semibold">W Board</span>
          </button>
        </div>

        {currentOpenPage && onResumeCurrentPage && (
          <button
            type="button"
            onClick={onResumeCurrentPage}
            title={`Return to ${currentOpenPage.title}`}
            className="h-8 px-3 rounded-lg flex items-center gap-2 text-xs font-medium bg-blue-600/10 dark:bg-blue-500/15 hover:bg-blue-600/20 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-500/25 transition-colors whitespace-nowrap shrink-0 max-w-[260px]"
          >
            <span className="truncate">Back to {currentOpenPage.title}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        )}
      </header>

      {/* Main Split Workspace: Left Sidebar + Gallery */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar ("This Device" & "Extras") */}
        <aside className="w-60 shrink-0 border-r border-slate-200/80 dark:border-white/[0.06] bg-white/70 dark:bg-[#131315] flex flex-col overflow-y-auto px-3 py-4 space-y-6">
          {/* This Device Section */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setDeviceOpen((v) => !v)}
              className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span>This Device</span>
              </span>
              {deviceOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>

            {deviceOpen && (
              <div className="space-y-1 pt-0.5">
                {notebooks.map((nb) => {
                  const nbPages = folderPagesMap.get(nb.id) || [];
                  const coverPage = nbPages[0];
                  const isActive = nav.kind === 'folder' && nav.notebookId === nb.id;
                  const isRenaming = renamingFolderId === nb.id;

                  return (
                    <div
                      key={nb.id}
                      onClick={() => !isRenaming && setNav({ kind: 'folder', notebookId: nb.id })}
                      className={`group flex items-center gap-2.5 px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-slate-200/80 dark:bg-white/[0.1] text-slate-900 dark:text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="w-8 h-6 rounded overflow-hidden shrink-0 border border-slate-300/80 dark:border-white/10 bg-[#1C2126]">
                        <NoteThumbnail
                          page={coverPage}
                          content={coverPage ? contentsCache[coverPage.id] : undefined}
                          width={64}
                          height={48}
                        />
                      </div>

                      {isRenaming ? (
                        <input
                          autoFocus
                          value={folderNameDraft}
                          onChange={(e) => setFolderNameDraft(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={() => {
                            if (folderNameDraft.trim()) onRenameFolder(nb.id, folderNameDraft.trim());
                            setRenamingFolderId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (folderNameDraft.trim()) onRenameFolder(nb.id, folderNameDraft.trim());
                              setRenamingFolderId(null);
                            }
                            if (e.key === 'Escape') setRenamingFolderId(null);
                          }}
                          className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-white dark:bg-[#1E1E24] border border-blue-500 outline-none"
                        />
                      ) : (
                        <span className="flex-1 text-xs font-medium truncate">{nb.name}</span>
                      )}

                      {!isRenaming && (
                        <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            title="Rename folder"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFolderNameDraft(nb.name);
                              setRenamingFolderId(nb.id);
                            }}
                            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          {notebooks.length > 1 && (
                            <button
                              type="button"
                              title="Delete folder"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteFolder(nb.id);
                              }}
                              className="p-1 rounded hover:bg-red-500/15 text-slate-400 hover:text-red-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {creatingFolder ? (
                  <div className="px-2 py-1">
                    <input
                      autoFocus
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Folder name..."
                      onBlur={commitNewFolder}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitNewFolder();
                        if (e.key === 'Escape') {
                          setCreatingFolder(false);
                          setNewFolderName('');
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#1E1E24] border border-blue-500 text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCreatingFolder(true)}
                    className="w-full px-2 py-2 rounded-lg flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors italic"
                  >
                    <span className="w-8 h-6 rounded flex items-center justify-center bg-slate-100 dark:bg-white/[0.05]">
                      <Plus className="w-3.5 h-3.5" />
                    </span>
                    <span>New Folder</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Extras Section */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setExtrasOpen((v) => !v)}
              className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <MoreHorizontal className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span>Extras</span>
              </span>
              {extrasOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>

            {extrasOpen && (
              <div className="space-y-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => setNav({ kind: 'recent' })}
                  className={`w-full px-2 py-2 rounded-lg flex items-center gap-2.5 text-xs transition-colors italic ${
                    nav.kind === 'recent'
                      ? 'bg-slate-200/80 dark:bg-white/[0.1] text-slate-900 dark:text-white not-italic font-medium'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="w-8 h-6 rounded flex items-center justify-center bg-slate-100 dark:bg-white/[0.05]">
                    <History className="w-3.5 h-3.5" />
                  </span>
                  <span className="flex-1 text-left">Recently Opened</span>
                </button>

                <button
                  type="button"
                  onClick={() => setNav({ kind: 'deleted' })}
                  className={`w-full px-2 py-2 rounded-lg flex items-center gap-2.5 text-xs transition-colors italic ${
                    nav.kind === 'deleted'
                      ? 'bg-slate-200/80 dark:bg-white/[0.1] text-slate-900 dark:text-white not-italic font-medium'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="w-8 h-6 rounded flex items-center justify-center bg-slate-100 dark:bg-white/[0.05]">
                    <Trash2 className="w-3.5 h-3.5" />
                  </span>
                  <span className="flex-1 text-left">Recently Deleted</span>
                  {deletedPages.length > 0 && (
                    <span className="text-[11px] font-mono tabular-nums not-italic text-slate-400">
                      {deletedPages.length}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Main Gallery Area */}
        <main className="flex-1 relative overflow-y-auto px-8 lg:px-12 pt-8 pb-28">
          <div className="max-w-6xl space-y-8">
            {/* Title, Editable Description, Quiet Date (Zero Sorting Controls!) */}
            <div className="space-y-2">
              {nav.kind === 'folder' && selectedFolder && (
                <button
                  type="button"
                  onClick={() => setNav({ kind: 'all' })}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  W Board /
                </button>
              )}

              <div className="flex items-center justify-between gap-4">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {headerTitle}
                </h1>

                {nav.kind === 'deleted' && deletedPages.length > 0 && (
                  <button
                    type="button"
                    onClick={onEmptyTrash}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-red-500 hover:bg-red-500/10 transition-colors whitespace-nowrap shrink-0"
                  >
                    Empty Trash
                  </button>
                )}
              </div>

              {canEditHeaderDescription ? (
                editingDesc ? (
                  <input
                    autoFocus
                    value={descDraft}
                    onChange={(e) => setDescDraft(e.target.value)}
                    placeholder="Add notes or a description here."
                    onBlur={commitDescription}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitDescription();
                      if (e.key === 'Escape') setEditingDesc(false);
                    }}
                    className="w-full max-w-xl bg-transparent border-b border-blue-500 text-sm text-slate-700 dark:text-slate-200 py-0.5 outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDescDraft(headerDescription);
                      setEditingDesc(true);
                    }}
                    className="block text-left text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                  >
                    {headerDescription || 'Add notes or a description here.'}
                  </button>
                )
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">{headerDescription}</p>
              )}

              {canEditHeaderDescription && (
                <div className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                  Created {formatShortDate(headerCreatedAt)}
                </div>
              )}
            </div>

            {/* Folder Collage Grid (Shown on Root Home Screen just like attached Concepts image) */}
            {nav.kind === 'all' && (
              <section className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {notebooks.map((nb) => {
                    const nbPages = folderPagesMap.get(nb.id) || [];
                    const p0 = nbPages[0];
                    const p1 = nbPages[1];
                    const p2 = nbPages[2];
                    const latestTs = p0 ? p0.updatedAt || p0.createdAt : nb.updatedAt || nb.createdAt;

                    return (
                      <button
                        key={nb.id}
                        type="button"
                        onClick={() => setNav({ kind: 'folder', notebookId: nb.id })}
                        className="group text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
                      >
                        {/* Signature 3-Pane Collage Card (1 large left + 2 stacked right) */}
                        <div className="aspect-[16/10] w-full rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-[#1C2126] grid grid-cols-3 gap-[2px] group-hover:border-slate-400 dark:group-hover:border-white/25 transition-all duration-150 group-hover:-translate-y-0.5 shadow-sm">
                          <div className="col-span-2 h-full overflow-hidden">
                            <NoteThumbnail
                              page={p0}
                              content={p0 ? contentsCache[p0.id] : undefined}
                              width={240}
                              height={220}
                            />
                          </div>
                          <div className="col-span-1 h-full grid grid-rows-2 gap-[2px]">
                            <div className="overflow-hidden">
                              <NoteThumbnail
                                page={p1}
                                content={p1 ? contentsCache[p1.id] : undefined}
                                width={120}
                                height={110}
                                emptyTone={p1 ? 'dark' : 'light'}
                              />
                            </div>
                            <div className="overflow-hidden">
                              <NoteThumbnail
                                page={p2}
                                content={p2 ? contentsCache[p2.id] : undefined}
                                width={120}
                                height={110}
                                emptyTone={p2 ? 'dark' : 'light'}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 px-0.5 space-y-0.5">
                          <div className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {nb.name}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{formatShortDate(latestTs)}</span>
                            <Folder className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
                            <span>·</span>
                            <span>
                              {nbPages.length} {nbPages.length === 1 ? 'note' : 'notes'}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Notes Grid (Direct 1-Click to Open Writing Page — shown below folders on Home, or as main list inside a Folder / Recent / Deleted) */}
            <section className="space-y-4">
              {nav.kind === 'all' && activePages.length > 0 && (
                <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                  <h2 className="font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
                    All Notes
                  </h2>
                </div>
              )}

              {displayedNotes.length === 0 ? (
                <div className="py-16 flex flex-col items-center justify-center text-center space-y-3 border border-dashed border-slate-300 dark:border-white/10 rounded-xl">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {nav.kind === 'deleted'
                      ? 'No recently deleted notes.'
                      : 'No notes here yet. Start a new note and it will autosave automatically.'}
                  </p>
                  {nav.kind !== 'deleted' && (
                    <button
                      type="button"
                      onClick={handlePrimaryNewNote}
                      className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity"
                    >
                      Create First Note
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {displayedNotes.map((pg) => {
                    const folderName = notebooks.find((n) => n.id === pg.notebookId)?.name;
                    const isRenaming = renamingPageId === pg.id;

                    return (
                      <div
                        key={pg.id}
                        onClick={() => {
                          if (nav.kind === 'deleted' || isRenaming) return;
                          onOpenPage(pg.id);
                        }}
                        className={`group relative rounded-xl transition-transform duration-150 ${
                          nav.kind === 'deleted' ? '' : 'cursor-pointer hover:-translate-y-0.5'
                        }`}
                      >
                        <div className="relative aspect-[16/10] w-full rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-[#1C2126] group-hover:border-slate-400 dark:group-hover:border-white/25 transition-colors shadow-sm">
                          <NoteThumbnail
                            page={pg}
                            content={contentsCache[pg.id]}
                            width={320}
                            height={200}
                          />

                          {/* Subtle hover actions */}
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1"
                          >
                            {nav.kind === 'deleted' ? (
                              <>
                                <button
                                  type="button"
                                  title="Restore note"
                                  onClick={() => onRestorePage(pg.id)}
                                  className="px-2 py-1 rounded-md bg-slate-900/90 text-white text-[11px] font-medium flex items-center gap-1 hover:bg-blue-600 transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  title="Delete permanently"
                                  onClick={() => onPermanentDeletePage(pg.id)}
                                  className="p-1.5 rounded-md bg-slate-900/90 text-red-400 hover:bg-red-600 hover:text-white transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  title="Rename note"
                                  onClick={() => {
                                    setPageTitleDraft(pg.title);
                                    setRenamingPageId(pg.id);
                                  }}
                                  className="p-1.5 rounded-md bg-slate-900/85 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Move to Recently Deleted"
                                  onClick={() => onSoftDeletePage(pg.id)}
                                  className="p-1.5 rounded-md bg-slate-900/85 text-slate-200 hover:bg-red-600 hover:text-white transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="mt-2.5 px-0.5 space-y-0.5">
                          {isRenaming ? (
                            <input
                              autoFocus
                              value={pageTitleDraft}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setPageTitleDraft(e.target.value)}
                              onBlur={() => {
                                if (pageTitleDraft.trim()) onRenamePage(pg.id, pageTitleDraft.trim());
                                setRenamingPageId(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  if (pageTitleDraft.trim()) onRenamePage(pg.id, pageTitleDraft.trim());
                                  setRenamingPageId(null);
                                }
                                if (e.key === 'Escape') setRenamingPageId(null);
                              }}
                              className="w-full px-1.5 py-0.5 text-xs font-semibold rounded bg-white dark:bg-[#1E1E24] border border-blue-500 outline-none"
                            />
                          ) : (
                            <div className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {pg.title}
                            </div>
                          )}

                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{formatShortDate(pg.updatedAt || pg.createdAt)}</span>
                            {folderName && nav.kind !== 'folder' && (
                              <>
                                <span>·</span>
                                <span className="truncate">{folderName}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Signature Floating Bottom-Center "+ New Note | v" Action */}
          {nav.kind !== 'deleted' && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30">
              {newMenuOpen && (
                <>
                  <div className="fixed inset-0 z-20" onMouseDown={() => setNewMenuOpen(false)} />
                  <div className="absolute bottom-12 right-0 z-30 w-44 p-1.5 rounded-xl bg-white dark:bg-[#1E1E24] border border-slate-200 dark:border-white/10 shadow-2xl text-xs space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        handlePrimaryNewNote();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Note
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setDeviceOpen(true);
                        setCreatingFolder(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      New Folder
                    </button>
                  </div>
                </>
              )}

              <div className="inline-flex items-center rounded-full bg-slate-900 dark:bg-[#0E0E10] text-white border border-slate-700/80 dark:border-white/15 shadow-[0_8px_28px_rgba(0,0,0,0.42)] overflow-hidden">
                <button
                  type="button"
                  onClick={handlePrimaryNewNote}
                  className="pl-4 pr-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Note</span>
                </button>
                <span className="w-px h-4 bg-white/15" />
                <button
                  type="button"
                  aria-label="More create options"
                  onClick={() => setNewMenuOpen((v) => !v)}
                  className="px-3 py-2.5 hover:bg-white/10 transition-colors"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
