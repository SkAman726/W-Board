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
  Settings,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { drawPaperBackground, drawShape, drawStroke, getCachedImage } from '../engine/inkRenderer';
import { getPageContentBounds } from '../engine/spatialIndex';
import { getThemeDefinition } from '../lib/themes';
import type { Notebook, PageContentData, PageMeta, ThemeMode, Workspace } from '../types';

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
  theme: ThemeMode;
  onOpenSettings?: () => void;
  onOpenPage: (pageId: string) => void;
  onCreateNote: (notebookId?: string) => void;
  onCreateFolder: (name: string, parentId?: string) => string | undefined;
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
  onActiveFolderChange?: (notebookId: string | undefined) => void;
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
  theme: ThemeMode;
  emptyVariant?: 'primary' | 'secondary';
}> = ({ page, content, width, height, className = '', theme, emptyVariant = 'primary' }) => {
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

    const def = getThemeDefinition(theme);
    if (!page) {
      ctx.fillStyle = emptyVariant === 'secondary' ? def.preview.sidebar : def.preview.card;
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

    drawPaperBackground(ctx, page, vp, width, height, theme);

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
        ctx.fillStyle = tb.color || def.defaultInkColor;
        ctx.font = `400 ${Math.max(12, tb.fontSize)}px "PP Neue Machina", "Neue Machina", "Syne", sans-serif`;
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
  }, [page, content, width, height, theme, emptyVariant, imgTick]);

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
  theme,
  onOpenSettings,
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
  onActiveFolderChange,
}) => {
  const [nav, setNav] = useState<HomeNavSelection>({ kind: 'all' });

  useEffect(() => {
    onActiveFolderChange?.(nav.kind === 'folder' ? nav.notebookId : undefined);
  }, [nav, onActiveFolderChange]);
  const [deviceOpen, setDeviceOpen] = useState(true);
  const [extrasOpen, setExtrasOpen] = useState(true);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [creatingParentId, setCreatingParentId] = useState<string | undefined>(undefined);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingInsideFolder, setCreatingInsideFolder] = useState(false);
  const [insideFolderName, setInsideFolderName] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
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

  const notebookById = useMemo(() => {
    const m = new Map<string, Notebook>();
    for (const nb of notebooks) m.set(nb.id, nb);
    return m;
  }, [notebooks]);

  const childFoldersMap = useMemo(() => {
    const map = new Map<string, Notebook[]>();
    for (const nb of notebooks) {
      const parentKey = nb.parentId && notebookById.has(nb.parentId) ? nb.parentId : '__root__';
      const arr = map.get(parentKey) || [];
      arr.push(nb);
      map.set(parentKey, arr);
    }
    return map;
  }, [notebooks, notebookById]);

  const rootFolders = useMemo(() => childFoldersMap.get('__root__') || [], [childFoldersMap]);

  const currentSubfolders = useMemo(() => {
    if (nav.kind === 'folder' && selectedFolder) {
      return childFoldersMap.get(selectedFolder.id) || [];
    }
    return [];
  }, [nav, selectedFolder, childFoldersMap]);

  const folderBreadcrumb = useMemo(() => {
    if (nav.kind !== 'folder' || !selectedFolder) return [];
    const trail: Notebook[] = [];
    const seen = new Set<string>();
    let cur: Notebook | undefined = selectedFolder;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      trail.unshift(cur);
      cur = cur.parentId ? notebookById.get(cur.parentId) : undefined;
    }
    return trail;
  }, [nav, selectedFolder, notebookById]);

  const getFolderRecursivePages = useMemo(() => {
    const cache = new Map<string, PageMeta[]>();
    const collect = (nbId: string, visited = new Set<string>()): PageMeta[] => {
      if (cache.has(nbId)) return cache.get(nbId)!;
      if (visited.has(nbId)) return [];
      visited.add(nbId);
      const direct = folderPagesMap.get(nbId) || [];
      const kids = childFoldersMap.get(nbId) || [];
      const nested = kids.flatMap((c) => collect(c.id, visited));
      const all = [...direct, ...nested].sort(
        (a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)
      );
      cache.set(nbId, all);
      return all;
    };
    return (nbId: string) => collect(nbId);
  }, [folderPagesMap, childFoldersMap]);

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
      const parentId = creatingParentId;
      const createdId = onCreateFolder(trimmed, parentId);
      if (createdId) {
        if (parentId) {
          setExpandedFolders((prev) => ({ ...prev, [parentId]: true }));
        }
        setNav({ kind: 'folder', notebookId: createdId });
      }
    }
    setNewFolderName('');
    setCreatingParentId(undefined);
    setCreatingFolder(false);
  };

  const commitInsideFolder = () => {
    const trimmed = insideFolderName.trim();
    if (trimmed && nav.kind === 'folder' && selectedFolder) {
      const createdId = onCreateFolder(trimmed, selectedFolder.id);
      if (createdId) {
        setExpandedFolders((prev) => ({ ...prev, [selectedFolder.id]: true }));
      }
    }
    setInsideFolderName('');
    setCreatingInsideFolder(false);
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
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-th-bg text-th-fg select-none">
      {/* Top Bar */}
      <header className="th-home-header h-12 shrink-0 px-3 flex items-center justify-between border-b border-th-header-border bg-th-header text-th-header-fg">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrimaryNewNote}
            title="New Note"
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border transition-colors th-btn-pop"
          >
            <Plus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setNav({ kind: 'all' })}
            className={`h-8 px-3 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border th-btn-pop ${
              nav.kind === 'all'
                ? 'bg-th-wheel-active text-th-wheel-active-fg border-th-border'
                : 'bg-th-surface-2 text-th-fg-2 border-th-border hover:bg-th-hover'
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

        <div className="flex items-center gap-2">
          {currentOpenPage && onResumeCurrentPage && (
            <button
              type="button"
              onClick={onResumeCurrentPage}
              title={`Return to ${currentOpenPage.title}`}
              className="h-8 px-3 rounded-lg flex items-center gap-2 text-xs font-medium bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border transition-colors whitespace-nowrap shrink-0 max-w-[260px] th-btn-pop"
            >
              <span className="truncate">Back to {currentOpenPage.title}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Settings & Themes"
              aria-label="Settings & Themes"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border transition-colors th-btn-pop"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace: Left Sidebar + Gallery */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar */}
        <aside className="th-home-sidebar w-60 shrink-0 border-r border-th-border bg-th-sidebar flex flex-col overflow-y-auto px-3 py-4 space-y-6">
          {/* This Device Section */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setDeviceOpen((v) => !v)}
              className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs font-semibold text-th-fg-2 hover:bg-th-hover/70 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-th-muted" />
                <span>This Device</span>
              </span>
              {deviceOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-th-muted" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-th-muted" />
              )}
            </button>

            {deviceOpen && (
              <div className="space-y-1 pt-0.5">
                {(() => {
                  const renderSidebarFolder = (nb: Notebook, depth: number): React.ReactNode => {
                    const nbPages = getFolderRecursivePages(nb.id);
                    const kids = childFoldersMap.get(nb.id) || [];
                    const hasKids = kids.length > 0;
                    const isExpanded = expandedFolders[nb.id] !== false;
                    const coverPage = nbPages[0];
                    const isActive = nav.kind === 'folder' && nav.notebookId === nb.id;
                    const isRenaming = renamingFolderId === nb.id;

                    return (
                      <div key={nb.id} className="space-y-0.5">
                        <div
                          onClick={() => !isRenaming && setNav({ kind: 'folder', notebookId: nb.id })}
                          style={{ paddingLeft: `${8 + Math.min(depth, 4) * 14}px` }}
                          className={`group flex items-center gap-1.5 pr-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-th-accent-2 text-th-accent-2-fg font-semibold'
                              : 'text-th-fg hover:bg-th-hover/70'
                          }`}
                        >
                          {hasKids ? (
                            <button
                              type="button"
                              aria-label={isExpanded ? 'Collapse folder' : 'Expand folder'}
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedFolders((prev) => ({
                                  ...prev,
                                  [nb.id]: prev[nb.id] === false ? true : false,
                                }));
                              }}
                              className="p-0.5 rounded hover:bg-black/15 shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                            </button>
                          ) : (
                            <span className="w-4 shrink-0" />
                          )}

                          <div className="w-7 h-5 rounded overflow-hidden shrink-0 border border-th-border bg-th-surface-2">
                            <NoteThumbnail
                              page={coverPage}
                              content={coverPage ? contentsCache[coverPage.id] : undefined}
                              width={56}
                              height={40}
                              theme={theme}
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
                              className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-th-surface-2 border border-th-accent text-th-fg outline-none"
                            />
                          ) : (
                            <span className="flex-1 text-xs font-medium truncate">{nb.name}</span>
                          )}

                          {!isRenaming && (
                            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                title="New subfolder"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedFolders((prev) => ({ ...prev, [nb.id]: true }));
                                  setCreatingParentId(nb.id);
                                  setCreatingFolder(true);
                                  setNewFolderName('');
                                }}
                                className="p-1 rounded hover:bg-black/15 text-current opacity-75 hover:opacity-100"
                              >
                                <FolderPlus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title="Rename folder"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFolderNameDraft(nb.name);
                                  setRenamingFolderId(nb.id);
                                }}
                                className="p-1 rounded hover:bg-black/15 text-current opacity-75 hover:opacity-100"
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
                                  className="p-1 rounded hover:bg-red-500/20 text-current opacity-75 hover:text-red-500 hover:opacity-100"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {creatingFolder && creatingParentId === nb.id && (
                          <div style={{ paddingLeft: `${22 + Math.min(depth + 1, 4) * 14}px` }} className="pr-2 py-1">
                            <input
                              autoFocus
                              value={newFolderName}
                              onChange={(e) => setNewFolderName(e.target.value)}
                              placeholder="Subfolder name..."
                              onBlur={commitNewFolder}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitNewFolder();
                                if (e.key === 'Escape') {
                                  setCreatingFolder(false);
                                  setCreatingParentId(undefined);
                                  setNewFolderName('');
                                }
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-th-surface-2 border border-th-accent text-th-fg outline-none"
                            />
                          </div>
                        )}

                        {hasKids && isExpanded && kids.map((child) => renderSidebarFolder(child, depth + 1))}
                      </div>
                    );
                  };

                  return rootFolders.map((nb) => renderSidebarFolder(nb, 0));
                })()}

                {creatingFolder && !creatingParentId ? (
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
                          setCreatingParentId(undefined);
                          setNewFolderName('');
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-th-surface-2 border border-th-accent text-th-fg outline-none"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingParentId(undefined);
                      setCreatingFolder(true);
                    }}
                    className="w-full px-2 py-2 rounded-lg flex items-center gap-2.5 text-xs text-th-fg-2 hover:text-th-fg hover:bg-th-hover/70 transition-colors italic font-normal"
                  >
                    <span className="w-8 h-6 rounded flex items-center justify-center bg-th-surface-2 border border-th-border/70">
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
              className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs font-semibold text-th-fg-2 hover:bg-th-hover/70 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <MoreHorizontal className="w-4 h-4 text-th-muted" />
                <span>Extras</span>
              </span>
              {extrasOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-th-muted" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-th-muted" />
              )}
            </button>

            {extrasOpen && (
              <div className="space-y-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => setNav({ kind: 'recent' })}
                  className={`w-full px-2 py-2 rounded-lg flex items-center gap-2.5 text-xs transition-colors italic font-normal ${
                    nav.kind === 'recent'
                      ? 'bg-th-accent-2 text-th-accent-2-fg not-italic font-semibold'
                      : 'text-th-fg-2 hover:bg-th-hover/70'
                  }`}
                >
                  <span className="w-8 h-6 rounded flex items-center justify-center bg-th-surface-2 text-th-fg border border-th-border/70">
                    <History className="w-3.5 h-3.5" />
                  </span>
                  <span className="flex-1 text-left">Recently Opened</span>
                </button>

                <button
                  type="button"
                  onClick={() => setNav({ kind: 'deleted' })}
                  className={`w-full px-2 py-2 rounded-lg flex items-center gap-2.5 text-xs transition-colors italic font-normal ${
                    nav.kind === 'deleted'
                      ? 'bg-th-accent-2 text-th-accent-2-fg not-italic font-semibold'
                      : 'text-th-fg-2 hover:bg-th-hover/70'
                  }`}
                >
                  <span className="w-8 h-6 rounded flex items-center justify-center bg-th-surface-2 text-th-fg border border-th-border/70">
                    <Trash2 className="w-3.5 h-3.5" />
                  </span>
                  <span className="flex-1 text-left">Recently Deleted</span>
                  {deletedPages.length > 0 && (
                    <span className="text-[11px] font-sans tabular-nums not-italic font-semibold opacity-80">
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
            {/* Title, Editable Description, Quiet Date + Nested Breadcrumbs */}
            <div className="space-y-2">
              {nav.kind === 'folder' && selectedFolder && (
                <div className="flex items-center flex-wrap gap-1.5 text-xs font-normal text-th-muted">
                  <button
                    type="button"
                    onClick={() => setNav({ kind: 'all' })}
                    className="hover:text-th-fg transition-colors"
                  >
                    W Board
                  </button>
                  {folderBreadcrumb.slice(0, -1).map((crumb) => (
                    <React.Fragment key={crumb.id}>
                      <span aria-hidden="true">/</span>
                      <button
                        type="button"
                        onClick={() => setNav({ kind: 'folder', notebookId: crumb.id })}
                        className="hover:text-th-fg transition-colors"
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  ))}
                  <span aria-hidden="true">/</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 flex-wrap">
                <h1 className="text-2xl font-semibold tracking-tight text-th-fg">
                  {headerTitle}
                </h1>

                <div className="flex items-center gap-2">
                  {nav.kind === 'folder' && selectedFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        setInsideFolderName('');
                        setCreatingInsideFolder(true);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 th-btn-pop"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-th-accent" />
                      <span>New Folder</span>
                    </button>
                  )}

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
                    className="w-full max-w-xl bg-transparent border-b border-th-accent text-sm text-th-fg py-0.5 outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDescDraft(headerDescription);
                      setEditingDesc(true);
                    }}
                    className="block text-left text-sm font-normal text-th-muted hover:text-th-fg transition-colors"
                  >
                    {headerDescription || 'Add notes or a description here.'}
                  </button>
                )
              ) : (
                <p className="text-sm text-th-muted">{headerDescription}</p>
              )}

              {canEditHeaderDescription && (
                <div className="text-xs text-th-muted tabular-nums">
                  Created {formatShortDate(headerCreatedAt)}
                </div>
              )}
            </div>

            {/* Inline Create Subfolder Bar when inside a folder */}
            {nav.kind === 'folder' && selectedFolder && creatingInsideFolder && (
              <div className="max-w-md flex items-center gap-2 p-2.5 rounded-xl bg-th-surface border border-th-border shadow-sm th-card">
                <FolderPlus className="w-4 h-4 text-th-accent shrink-0 ml-1" />
                <input
                  autoFocus
                  value={insideFolderName}
                  onChange={(e) => setInsideFolderName(e.target.value)}
                  placeholder={`New folder inside "${selectedFolder.name}"...`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitInsideFolder();
                    if (e.key === 'Escape') {
                      setCreatingInsideFolder(false);
                      setInsideFolderName('');
                    }
                  }}
                  className="flex-1 min-w-0 bg-transparent text-xs text-th-fg outline-none placeholder:text-th-muted"
                />
                <button
                  type="button"
                  onClick={() => {
                    setCreatingInsideFolder(false);
                    setInsideFolderName('');
                  }}
                  className="px-2 py-1 rounded-md text-xs text-th-muted hover:text-th-fg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={commitInsideFolder}
                  disabled={!insideFolderName.trim()}
                  className="px-3 py-1 rounded-md bg-th-accent hover:bg-th-accent-hover text-th-accent-fg text-xs font-medium disabled:opacity-45 transition-colors whitespace-nowrap"
                >
                  Create
                </button>
              </div>
            )}

            {/* Folder Collage Grid (Root folders in All view, or Subfolders inside a Folder view) */}
            {(nav.kind === 'all' || (nav.kind === 'folder' && currentSubfolders.length > 0)) && (
              <section className="space-y-4">
                {nav.kind === 'folder' && currentSubfolders.length > 0 && (
                  <h2 className="text-sm font-semibold text-th-fg-2">Folders</h2>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {(nav.kind === 'all' ? rootFolders : currentSubfolders).map((nb) => {
                    const nbPages = getFolderRecursivePages(nb.id);
                    const subCount = (childFoldersMap.get(nb.id) || []).length;
                    const p0 = nbPages[0];
                    const p1 = nbPages[1];
                    const p2 = nbPages[2];
                    const latestTs = p0 ? p0.updatedAt || p0.createdAt : nb.updatedAt || nb.createdAt;

                    return (
                      <div
                        key={nb.id}
                        onClick={() => setNav({ kind: 'folder', notebookId: nb.id })}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setNav({ kind: 'folder', notebookId: nb.id });
                          }
                        }}
                        className="group relative text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-th-accent rounded-xl"
                      >
                        <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden border border-th-border bg-th-surface-2 grid grid-cols-3 gap-[2px] group-hover:border-th-accent transition-all duration-150 group-hover:-translate-y-0.5 shadow-sm th-card">
                          <div className="col-span-2 h-full overflow-hidden">
                            <NoteThumbnail
                              page={p0}
                              content={p0 ? contentsCache[p0.id] : undefined}
                              width={240}
                              height={220}
                              theme={theme}
                              emptyVariant="primary"
                            />
                          </div>
                          <div className="col-span-1 h-full grid grid-rows-2 gap-[2px]">
                            <div className="overflow-hidden">
                              <NoteThumbnail
                                page={p1}
                                content={p1 ? contentsCache[p1.id] : undefined}
                                width={120}
                                height={110}
                                theme={theme}
                                emptyVariant="secondary"
                              />
                            </div>
                            <div className="overflow-hidden">
                              <NoteThumbnail
                                page={p2}
                                content={p2 ? contentsCache[p2.id] : undefined}
                                width={120}
                                height={110}
                                theme={theme}
                                emptyVariant="secondary"
                              />
                            </div>
                          </div>

                          {/* Folder hover actions */}
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1"
                          >
                            <button
                              type="button"
                              title="Rename folder"
                              onClick={() => {
                                setFolderNameDraft(nb.name);
                                setRenamingFolderId(nb.id);
                              }}
                              className="p-1.5 rounded-md bg-th-surface/95 border border-th-border text-th-fg hover:bg-th-hover transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {notebooks.length > 1 && (
                              <button
                                type="button"
                                title="Delete folder"
                                onClick={() => onDeleteFolder(nb.id)}
                                className="p-1.5 rounded-md bg-th-surface/95 border border-th-border text-th-fg hover:bg-red-600 hover:text-white transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-2.5 px-0.5 space-y-0.5">
                          <div className="text-sm font-semibold text-th-fg truncate">
                            {nb.name}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs font-normal text-th-muted tabular-nums flex-wrap">
                            <span>{formatShortDate(latestTs)}</span>
                            <Folder className="w-3 h-3 text-th-accent shrink-0" />
                            <span>·</span>
                            <span>
                              {nbPages.length} {nbPages.length === 1 ? 'note' : 'notes'}
                            </span>
                            {subCount > 0 && (
                              <>
                                <span>·</span>
                                <span>
                                  {subCount} {subCount === 1 ? 'folder' : 'folders'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Notes Grid */}
            <section className="space-y-4">
              {((nav.kind === 'all' && activePages.length > 0) ||
                (nav.kind === 'folder' && currentSubfolders.length > 0)) && (
                <div className="pt-2 border-t border-th-border">
                  <h2 className="text-sm font-semibold text-th-fg-2">
                    {nav.kind === 'folder' ? 'Notes' : 'All Notes'}
                  </h2>
                </div>
              )}

              {displayedNotes.length === 0 ? (
                <div className="py-16 flex flex-col items-center justify-center text-center space-y-3 border border-dashed border-th-border-strong rounded-xl">
                  <p className="text-sm text-th-muted">
                    {nav.kind === 'deleted'
                      ? 'No recently deleted notes.'
                      : 'No notes here yet. Start a new note and it will autosave automatically.'}
                  </p>
                  {nav.kind !== 'deleted' && (
                    <button
                      type="button"
                      onClick={handlePrimaryNewNote}
                      className="px-4 py-2 rounded-lg bg-th-accent hover:bg-th-accent-hover text-th-accent-fg text-xs font-medium transition-colors th-btn-pop"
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
                        <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden border border-th-border bg-th-surface-2 group-hover:border-th-accent transition-colors shadow-sm th-card">
                          <NoteThumbnail
                            page={pg}
                            content={contentsCache[pg.id]}
                            width={320}
                            height={200}
                            theme={theme}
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
                                  className="px-2 py-1 rounded-md bg-th-surface/95 text-th-fg border border-th-border text-[11px] font-medium flex items-center gap-1 hover:bg-th-accent hover:text-th-accent-fg transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  title="Delete permanently"
                                  onClick={() => onPermanentDeletePage(pg.id)}
                                  className="p-1.5 rounded-md bg-th-surface/95 border border-th-border text-red-500 hover:bg-red-600 hover:text-white transition-colors"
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
                                  className="p-1.5 rounded-md bg-th-surface/95 border border-th-border text-th-fg hover:bg-th-hover transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Move to Recently Deleted"
                                  onClick={() => onSoftDeletePage(pg.id)}
                                  className="p-1.5 rounded-md bg-th-surface/95 border border-th-border text-th-fg hover:bg-red-600 hover:text-white transition-colors"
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
                              className="w-full px-1.5 py-0.5 text-xs font-semibold rounded bg-th-surface-2 border border-th-accent text-th-fg outline-none"
                            />
                          ) : (
                            <div className="text-sm font-semibold text-th-fg truncate">
                              {pg.title}
                            </div>
                          )}

                          <div className="flex items-center gap-1.5 text-xs text-th-muted tabular-nums">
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
                  <div className="absolute bottom-12 right-0 z-30 w-44 p-1.5 rounded-xl bg-th-surface border border-th-border shadow-2xl th-card text-xs space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        handlePrimaryNewNote();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 text-th-fg hover:bg-th-hover"
                    >
                      <Plus className="w-3.5 h-3.5 text-th-accent" />
                      New Note
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        if (nav.kind === 'folder' && selectedFolder) {
                          setInsideFolderName('');
                          setCreatingInsideFolder(true);
                        } else {
                          setDeviceOpen(true);
                          setCreatingParentId(undefined);
                          setCreatingFolder(true);
                        }
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 text-th-fg hover:bg-th-hover"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-th-accent" />
                      {nav.kind === 'folder' && selectedFolder ? 'New Subfolder' : 'New Folder'}
                    </button>
                  </div>
                </>
              )}

              <div className="inline-flex items-center rounded-full bg-th-accent text-th-accent-fg border border-th-border th-elevated overflow-hidden">
                <button
                  type="button"
                  onClick={handlePrimaryNewNote}
                  className="pl-4 pr-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold hover:bg-th-accent-hover transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Note</span>
                </button>
                <span className="w-px h-4 bg-th-accent-fg/25" />
                <button
                  type="button"
                  aria-label="More create options"
                  onClick={() => setNewMenuOpen((v) => !v)}
                  className="px-3 py-2.5 hover:bg-th-accent-hover transition-colors"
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
