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
      ctx.fillStyle = emptyTone === 'light' ? '#ECE5D5' : '#1D2522';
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
        drawShape(ctx, sh, page.backgroundColor);
      }

      // 5. Text boxes
      for (const tb of content.textBoxes) {
        if (!tb.plainText.trim()) continue;
        ctx.save();
        ctx.fillStyle = tb.color || '#F5F0E6';
        ctx.font = `400 ${Math.max(12, tb.fontSize)}px "Nunito Sans", sans-serif`;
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
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F5F0E6] dark:bg-[#141918] text-[#1A2420] dark:text-[#F5F0E6] select-none">
      {/* Minimal Top Bar */}
      <header className="h-12 shrink-0 px-3 flex items-center justify-between border-b border-[#DFD7C5] dark:border-[#26322E] bg-[#FCFBF8]/95 dark:bg-[#19211F]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrimaryNewNote}
            title="New Note"
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#EFE9DC] dark:bg-[#232F2B] hover:bg-[#E4DCCB] dark:hover:bg-[#2D3C37] text-[#1A2420] dark:text-[#F5F0E6] border border-[#DFD7C5] dark:border-[#34443E] transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setNav({ kind: 'all' })}
            className={`h-8 px-3 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
              nav.kind === 'all'
                ? 'bg-[#C8B48A] hover:bg-[#D5C39C] text-[#141918] border-[#B6A176]/60'
                : 'bg-[#EFE9DC] dark:bg-[#222E2A] text-[#45534B] dark:text-[#C5CFC8] border-[#DFD7C5] dark:border-[#303E39] hover:bg-[#E4DCCB] dark:hover:bg-[#2B3A35]'
            }`}
          >
            <img
              src="/logo.png"
              alt="W Board"
              className="w-4 h-4 rounded-[4px] object-cover shrink-0"
            />
            <span className="font-semibold">W Board</span>
          </button>
        </div>

        {currentOpenPage && onResumeCurrentPage && (
          <button
            type="button"
            onClick={onResumeCurrentPage}
            title={`Return to ${currentOpenPage.title}`}
            className="h-8 px-3 rounded-lg flex items-center gap-2 text-xs font-medium bg-[#1E3B2F]/10 dark:bg-[#C8B48A]/12 hover:bg-[#1E3B2F]/18 dark:hover:bg-[#C8B48A]/20 text-[#1E3B2F] dark:text-[#DFCFA8] border border-[#1E3B2F]/20 dark:border-[#C8B48A]/30 transition-colors whitespace-nowrap shrink-0 max-w-[260px]"
          >
            <span className="truncate">Back to {currentOpenPage.title}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        )}
      </header>

      {/* Main Split Workspace: Left Sidebar + Gallery */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar ("This Device" & "Extras") */}
        <aside className="w-60 shrink-0 border-r border-[#DFD7C5] dark:border-[#26322E] bg-[#FCFBF8]/85 dark:bg-[#19211F] flex flex-col overflow-y-auto px-3 py-4 space-y-6">
          {/* This Device Section */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setDeviceOpen((v) => !v)}
              className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs font-medium text-[#526057] dark:text-[#CBD3CD] hover:bg-[#EFE9DC] dark:hover:bg-[#222D29] transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-[#6B786F] dark:text-[#98A49B]" />
                <span>This Device</span>
              </span>
              {deviceOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#7A877E]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[#7A877E]" />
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
                          ? 'bg-[#E6DEC9] dark:bg-[#2B3934] text-[#1A2420] dark:text-[#F5F0E6]'
                          : 'text-[#425048] dark:text-[#C6CFC9] hover:bg-[#EFE9DC] dark:hover:bg-[#222D29]'
                      }`}
                    >
                      <div className="w-8 h-6 rounded overflow-hidden shrink-0 border border-[#D4CBB5] dark:border-[#34443E] bg-[#1A221F]">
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
                          className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-[#FCFBF8] dark:bg-[#141A18] border border-[#7F8C6A] text-[#1A2420] dark:text-[#F5F0E6] outline-none"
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
                            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-[#6F7C73] hover:text-[#1A2420] dark:hover:text-[#F5F0E6]"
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
                              className="p-1 rounded hover:bg-red-500/15 text-[#6F7C73] hover:text-red-400"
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
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-[#FCFBF8] dark:bg-[#141A18] border border-[#7F8C6A] text-[#1A2420] dark:text-[#F5F0E6] outline-none"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCreatingFolder(true)}
                    className="w-full px-2 py-2 rounded-lg flex items-center gap-2.5 text-xs text-[#647268] dark:text-[#96A29A] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] hover:bg-[#EFE9DC] dark:hover:bg-[#222D29] transition-colors italic font-normal"
                  >
                    <span className="w-8 h-6 rounded flex items-center justify-center bg-[#EFE9DC] dark:bg-[#222D29]">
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
              className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs font-medium text-[#526057] dark:text-[#CBD3CD] hover:bg-[#EFE9DC] dark:hover:bg-[#222D29] transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <MoreHorizontal className="w-4 h-4 text-[#6B786F] dark:text-[#98A49B]" />
                <span>Extras</span>
              </span>
              {extrasOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#7A877E]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[#7A877E]" />
              )}
            </button>

            {extrasOpen && (
              <div className="space-y-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => setNav({ kind: 'recent' })}
                  className={`w-full px-2 py-2 rounded-lg flex items-center gap-2.5 text-xs transition-colors italic font-normal ${
                    nav.kind === 'recent'
                      ? 'bg-[#E6DEC9] dark:bg-[#2B3934] text-[#1A2420] dark:text-[#F5F0E6] not-italic font-medium'
                      : 'text-[#647268] dark:text-[#9FA9A2] hover:bg-[#EFE9DC] dark:hover:bg-[#222D29]'
                  }`}
                >
                  <span className="w-8 h-6 rounded flex items-center justify-center bg-[#EFE9DC] dark:bg-[#222D29]">
                    <History className="w-3.5 h-3.5" />
                  </span>
                  <span className="flex-1 text-left">Recently Opened</span>
                </button>

                <button
                  type="button"
                  onClick={() => setNav({ kind: 'deleted' })}
                  className={`w-full px-2 py-2 rounded-lg flex items-center gap-2.5 text-xs transition-colors italic font-normal ${
                    nav.kind === 'deleted'
                      ? 'bg-[#E6DEC9] dark:bg-[#2B3934] text-[#1A2420] dark:text-[#F5F0E6] not-italic font-medium'
                      : 'text-[#647268] dark:text-[#9FA9A2] hover:bg-[#EFE9DC] dark:hover:bg-[#222D29]'
                  }`}
                >
                  <span className="w-8 h-6 rounded flex items-center justify-center bg-[#EFE9DC] dark:bg-[#222D29]">
                    <Trash2 className="w-3.5 h-3.5" />
                  </span>
                  <span className="flex-1 text-left">Recently Deleted</span>
                  {deletedPages.length > 0 && (
                    <span className="text-[11px] font-sans tabular-nums not-italic text-[#7F8C6A] dark:text-[#C8B48A]">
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
            {/* Title, Editable Description, Quiet Date */}
            <div className="space-y-2">
              {nav.kind === 'folder' && selectedFolder && (
                <button
                  type="button"
                  onClick={() => setNav({ kind: 'all' })}
                  className="text-xs font-normal text-[#647268] dark:text-[#9AA69E] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors"
                >
                  W Board /
                </button>
              )}

              <div className="flex items-center justify-between gap-4">
                <h1 className="text-2xl font-semibold tracking-tight text-[#1A2420] dark:text-[#F5F0E6]">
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
                    className="w-full max-w-xl bg-transparent border-b border-[#7F8C6A] text-sm text-[#1A2420] dark:text-[#F5F0E6] py-0.5 outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDescDraft(headerDescription);
                      setEditingDesc(true);
                    }}
                    className="block text-left text-sm font-normal text-[#5E6B62] dark:text-[#B5BFB8] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors"
                  >
                    {headerDescription || 'Add notes or a description here.'}
                  </button>
                )
              ) : (
                <p className="text-sm text-[#5E6B62] dark:text-[#A4AFA7]">{headerDescription}</p>
              )}

              {canEditHeaderDescription && (
                <div className="text-xs text-[#738077] dark:text-[#8E9B92] tabular-nums">
                  Created {formatShortDate(headerCreatedAt)}
                </div>
              )}
            </div>

            {/* Folder Collage Grid */}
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
                        className="group text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7F8C6A] rounded-xl"
                      >
                        <div className="aspect-[16/10] w-full rounded-xl overflow-hidden border border-[#DCD4C0] dark:border-[#2C3934] bg-[#1A221F] grid grid-cols-3 gap-[2px] group-hover:border-[#7F8C6A] dark:group-hover:border-[#C8B48A]/55 transition-all duration-150 group-hover:-translate-y-0.5 shadow-sm">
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
                          <div className="text-sm font-semibold text-[#1A2420] dark:text-[#F5F0E6] truncate">
                            {nb.name}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs font-normal text-[#647268] dark:text-[#96A29A] tabular-nums">
                            <span>{formatShortDate(latestTs)}</span>
                            <Folder className="w-3 h-3 text-[#7F8C6A] shrink-0" />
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

            {/* Notes Grid */}
            <section className="space-y-4">
              {nav.kind === 'all' && activePages.length > 0 && (
                <div className="pt-2 border-t border-[#DFD7C5] dark:border-[#26322E]">
                  <h2 className="text-sm font-semibold text-[#4A5950] dark:text-[#B4BFB8]">
                    All Notes
                  </h2>
                </div>
              )}

              {displayedNotes.length === 0 ? (
                <div className="py-16 flex flex-col items-center justify-center text-center space-y-3 border border-dashed border-[#CFC6B2] dark:border-[#2E3C37] rounded-xl">
                  <p className="text-sm text-[#647268] dark:text-[#96A29A]">
                    {nav.kind === 'deleted'
                      ? 'No recently deleted notes.'
                      : 'No notes here yet. Start a new note and it will autosave automatically.'}
                  </p>
                  {nav.kind !== 'deleted' && (
                    <button
                      type="button"
                      onClick={handlePrimaryNewNote}
                      className="px-4 py-2 rounded-lg bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918] text-xs font-medium hover:opacity-90 transition-opacity"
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
                        <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden border border-[#DCD4C0] dark:border-[#2C3934] bg-[#1A221F] group-hover:border-[#7F8C6A] dark:group-hover:border-[#C8B48A]/55 transition-colors shadow-sm">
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
                                  className="px-2 py-1 rounded-md bg-[#141918]/90 text-[#F5F0E6] text-[11px] font-medium flex items-center gap-1 hover:bg-[#1E3B2F] transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  title="Delete permanently"
                                  onClick={() => onPermanentDeletePage(pg.id)}
                                  className="p-1.5 rounded-md bg-[#141918]/90 text-red-400 hover:bg-red-600 hover:text-white transition-colors"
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
                                  className="p-1.5 rounded-md bg-[#141918]/85 text-[#E5E0D5] hover:bg-[#24312C] hover:text-[#F5F0E6] transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Move to Recently Deleted"
                                  onClick={() => onSoftDeletePage(pg.id)}
                                  className="p-1.5 rounded-md bg-[#141918]/85 text-[#E5E0D5] hover:bg-red-600 hover:text-white transition-colors"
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
                              className="w-full px-1.5 py-0.5 text-xs font-semibold rounded bg-[#FCFBF8] dark:bg-[#141A18] border border-[#7F8C6A] text-[#1A2420] dark:text-[#F5F0E6] outline-none"
                            />
                          ) : (
                            <div className="text-sm font-semibold text-[#1A2420] dark:text-[#F5F0E6] truncate">
                              {pg.title}
                            </div>
                          )}

                          <div className="flex items-center gap-1.5 text-xs text-[#647268] dark:text-[#96A29A] tabular-nums">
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

          {/* Floating Bottom-Center "+ New Note | v" Action */}
          {nav.kind !== 'deleted' && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30">
              {newMenuOpen && (
                <>
                  <div className="fixed inset-0 z-20" onMouseDown={() => setNewMenuOpen(false)} />
                  <div className="absolute bottom-12 right-0 z-30 w-44 p-1.5 rounded-xl bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#31403A] shadow-2xl text-xs space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        handlePrimaryNewNote();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 text-[#26342D] dark:text-[#E5E0D5] hover:bg-[#EFE9DC] dark:hover:bg-[#26332E]"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#7F8C6A] dark:text-[#C8B48A]" />
                      New Note
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setDeviceOpen(true);
                        setCreatingFolder(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 text-[#26342D] dark:text-[#E5E0D5] hover:bg-[#EFE9DC] dark:hover:bg-[#26332E]"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-[#7F8C6A] dark:text-[#C8B48A]" />
                      New Folder
                    </button>
                  </div>
                </>
              )}

              <div className="inline-flex items-center rounded-full bg-[#1E3B2F] dark:bg-[#24312C] text-[#F5F0E6] border border-[#2F5243] dark:border-[#3D5049] shadow-[0_8px_28px_rgba(0,0,0,0.42)] overflow-hidden">
                <button
                  type="button"
                  onClick={handlePrimaryNewNote}
                  className="pl-4 pr-3.5 py-2.5 flex items-center gap-2 text-xs font-medium hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Note</span>
                </button>
                <span className="w-px h-4 bg-[#F5F0E6]/20" />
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
