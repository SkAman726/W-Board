import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus,
  FolderPlus,
  Home,
  MoreHorizontal,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  CornerDownRight,
  Edit3,
  BookOpen,
  Layers,
  X,
} from 'lucide-react';
import type { Notebook, PageMeta, Section, Workspace } from '../types';
import { NOTEBOOK_COLORS, NOTEBOOK_ICONS } from '../lib/defaults';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  onGoHome?: () => void;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  notebooks: Notebook[];
  activeNotebookId: string;
  sections: Section[];
  activeSectionId: string;
  pages: PageMeta[];
  activePageId: string;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace: (name: string) => void;
  onRenameWorkspace: (id: string, name: string) => void;
  onSelectNotebook: (id: string) => void;
  onCreateNotebook: (name: string, color: string, icon: string) => void;
  onUpdateNotebook: (id: string, patch: Partial<Pick<Notebook, 'name' | 'color' | 'icon'>>) => void;
  onDuplicateNotebook: (id: string) => void;
  onDeleteNotebook: (id: string) => void;
  onSelectSection: (id: string) => void;
  onCreateSection: (name: string, color: string, icon: string) => void;
  onUpdateSection: (id: string, patch: Partial<Pick<Section, 'name' | 'color' | 'icon'>>) => void;
  onReorderSection: (id: string, dir: -1 | 1) => void;
  onDeleteSection: (id: string) => void;
  onSelectPage: (id: string) => void;
  onCreatePage: (parentPageId?: string) => void;
  onRenamePage: (id: string, title: string) => void;
  onDuplicatePage: (id: string) => void;
  onReorderPage: (id: string, dir: -1 | 1) => void;
  onDeletePage: (id: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  onClose,
  onGoHome,
  workspaces,
  activeWorkspaceId,
  notebooks,
  activeNotebookId,
  sections,
  activeSectionId,
  pages,
  activePageId,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onSelectNotebook,
  onCreateNotebook,
  onUpdateNotebook,
  onDuplicateNotebook,
  onDeleteNotebook,
  onSelectSection,
  onCreateSection,
  onUpdateSection,
  onReorderSection,
  onDeleteSection,
  onSelectPage,
  onCreatePage,
  onRenamePage,
  onDuplicatePage,
  onReorderPage,
  onDeletePage,
}) => {
  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [editingWsId, setEditingWsId] = useState<string | null>(null);
  const [editingWsText, setEditingWsText] = useState('');

  const [showNewNotebook, setShowNewNotebook] = useState(false);
  const [nbName, setNbName] = useState('');
  const [nbColor, setNbColor] = useState(NOTEBOOK_COLORS[0]);
  const [nbIcon, setNbIcon] = useState(NOTEBOOK_ICONS[0]);

  const [showNewSection, setShowNewSection] = useState(false);
  const [secName, setSecName] = useState('');
  const [secColor, setSecColor] = useState(NOTEBOOK_COLORS[1]);
  const [secIcon, setSecIcon] = useState(NOTEBOOK_ICONS[2]);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<{
    kind: 'notebook' | 'section' | 'page';
    id: string;
    value: string;
    color?: string;
    icon?: string;
  } | null>(null);
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!wsDropdownOpen && openMenuId === null) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (wsDropdownOpen && !target?.closest('[data-ws-switcher]')) {
        setWsDropdownOpen(false);
      }
      if (openMenuId !== null) {
        const menuRoot = target?.closest('[data-sidebar-menu-root]');
        if (!menuRoot || menuRoot.getAttribute('data-sidebar-menu-root') !== openMenuId) {
          setOpenMenuId(null);
        }
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (wsDropdownOpen) setWsDropdownOpen(false);
        if (openMenuId !== null) setOpenMenuId(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [wsDropdownOpen, openMenuId]);

  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];
  const wsNotebooksRaw = notebooks
    .filter((n) => n.workspaceId === activeWorkspaceId)
    .sort((a, b) => a.order - b.order);
  const wsNotebookIds = new Set(wsNotebooksRaw.map((n) => n.id));
  const wsNotebooksWithDepth: Array<{ nb: Notebook; depth: number }> = [];
  const appendNbTree = (parentId: string | undefined, depth: number) => {
    const children = wsNotebooksRaw.filter((n) =>
      parentId ? n.parentId === parentId : !n.parentId || !wsNotebookIds.has(n.parentId)
    );
    for (const child of children) {
      wsNotebooksWithDepth.push({ nb: child, depth });
      if (depth < 5) appendNbTree(child.id, depth + 1);
    }
  };
  appendNbTree(undefined, 0);
  const wsNotebooks = wsNotebooksWithDepth.map((item) => item.nb);
  const nbSections = sections
    .filter((s) => s.notebookId === activeNotebookId)
    .sort((a, b) => a.order - b.order);
  const secPages = pages
    .filter((p) => p.sectionId === activeSectionId)
    .sort((a, b) => a.order - b.order);

  const rootPages = secPages.filter((p) => !p.parentPageId || !secPages.some((x) => x.id === p.parentPageId));

  const getSubpages = (parentId: string) => secPages.filter((p) => p.parentPageId === parentId);

  const commitInlineEdit = () => {
    if (!editingItem) return;
    const trimmed = editingItem.value.trim();
    if (trimmed) {
      if (editingItem.kind === 'notebook') {
        onUpdateNotebook(editingItem.id, {
          name: trimmed,
          color: editingItem.color,
          icon: editingItem.icon,
        });
      } else if (editingItem.kind === 'section') {
        onUpdateSection(editingItem.id, {
          name: trimmed,
          color: editingItem.color,
          icon: editingItem.icon,
        });
      } else {
        onRenamePage(editingItem.id, trimmed);
      }
    }
    setEditingItem(null);
  };

  return (
    <>
      {/* Backdrop overlay */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="sidebar-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px]"
            onMouseDown={onClose}
          />
        )}
      </AnimatePresence>

      {/* Sliding Drawer */}
      <AnimatePresence>
        {open && (
          <motion.aside
            key="sidebar-drawer"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-y-0 left-0 w-[284px] max-w-[85vw] h-full flex flex-col bg-th-sidebar border-r border-th-border shadow-2xl select-none z-50"
          >
            {/* Drawer Header */}
            <div className="h-10 px-3 flex items-center justify-between bg-th-header text-th-header-fg border-b border-th-header-border shrink-0">
              <span className="text-xs font-semibold tracking-wide">
                Pages &amp; Notebooks
              </span>
              <button
                type="button"
                onClick={onClose}
                title="Close drawer"
                className="p-1 rounded-md text-th-header-muted hover:text-th-header-fg hover:bg-th-header-hover transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Go to Home shortcut inside Hamburger Drawer */}
            {onGoHome && (
              <div className="px-3 pt-2.5 pb-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onGoHome();
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-th-surface-2 hover:bg-th-hover border border-th-border/80 text-xs font-semibold text-th-fg transition-colors whitespace-nowrap"
                >
                  <Home className="w-4 h-4 text-th-accent shrink-0" />
                  <span>Go to Home</span>
                </button>
              </div>
            )}

            {/* Workspace Switcher */}
            <div data-ws-switcher="true" className="p-3 border-b border-th-border relative">
              <button
                type="button"
                onClick={() => setWsDropdownOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-th-surface-2 hover:bg-th-hover border border-th-border/80 transition-colors text-left"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Layers className="w-4 h-4 text-th-accent shrink-0" />
                  <span className="text-sm font-semibold truncate text-th-fg">
                    {activeWs?.name || 'Workspace'}
                  </span>
                </div>
                <ChevronDown className={`w-4 h-4 text-th-muted shrink-0 transition-transform duration-200 ${wsDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {wsDropdownOpen && (
                  <motion.div
                    key="ws-dropdown"
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    className="absolute left-3 right-3 top-14 bg-th-surface border border-th-border rounded-lg shadow-xl th-card p-2 z-40 space-y-1.5"
                  >
                    <div className="px-2 py-1 text-xs font-medium text-th-muted">
                      Workspaces
                    </div>
                    {workspaces.map((ws) => (
                      <div key={ws.id} className="flex items-center justify-between gap-1">
                        {editingWsId === ws.id ? (
                          <input
                            autoFocus
                            value={editingWsText}
                            onChange={(e) => setEditingWsText(e.target.value)}
                            onBlur={() => {
                              if (editingWsText.trim()) onRenameWorkspace(ws.id, editingWsText.trim());
                              setEditingWsId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                if (editingWsText.trim()) onRenameWorkspace(ws.id, editingWsText.trim());
                                setEditingWsId(null);
                              }
                            }}
                            className="flex-1 px-2 py-1 text-xs rounded bg-th-surface-2 text-th-fg outline-none border border-th-accent"
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectWorkspace(ws.id);
                                setWsDropdownOpen(false);
                              }}
                              className={`flex-1 text-left px-2 py-1.5 rounded text-xs font-medium truncate transition-colors ${
                                ws.id === activeWorkspaceId
                                  ? 'bg-th-accent text-th-accent-fg'
                                  : 'text-th-fg-2 hover:bg-th-hover'
                              }`}
                            >
                              {ws.name}
                            </button>
                            <button
                              type="button"
                              title="Rename workspace"
                              onClick={() => {
                                setEditingWsId(ws.id);
                                setEditingWsText(ws.name);
                              }}
                              className="p-1 text-th-muted hover:text-th-fg"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                    <div className="pt-1.5 border-t border-th-border flex gap-1.5">
                      <input
                        value={newWsName}
                        onChange={(e) => setNewWsName(e.target.value)}
                        placeholder="New workspace..."
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newWsName.trim()) {
                            onCreateWorkspace(newWsName.trim());
                            setNewWsName('');
                            setWsDropdownOpen(false);
                          }
                        }}
                        className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-th-surface-2 border border-th-border text-th-fg outline-none focus:border-th-accent"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (newWsName.trim()) {
                            onCreateWorkspace(newWsName.trim());
                            setNewWsName('');
                            setWsDropdownOpen(false);
                          }
                        }}
                        className="px-2 py-1 rounded bg-th-accent text-th-accent-fg text-xs font-medium hover:bg-th-accent-hover whitespace-nowrap shrink-0"
                      >
                        Add
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Scrollable Hierarchy Tree */}
            <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
              {/* NOTEBOOKS */}
              <section>
                <div className="flex items-center justify-between px-1.5 mb-2">
                  <span className="text-xs font-semibold text-th-muted">Notebooks</span>
                  <button
                    type="button"
                    onClick={() => setShowNewNotebook((v) => !v)}
                    title="New Notebook"
                    className="p-1 rounded hover:bg-th-hover text-th-muted hover:text-th-fg transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {showNewNotebook && (
                  <div className="mb-2.5 p-2.5 rounded-lg bg-th-surface-2 border border-th-border space-y-2">
                    <input
                      autoFocus
                      value={nbName}
                      onChange={(e) => setNbName(e.target.value)}
                      placeholder="Notebook title"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && nbName.trim()) {
                          onCreateNotebook(nbName.trim(), nbColor, nbIcon);
                          setNbName('');
                          setShowNewNotebook(false);
                        }
                      }}
                      className="w-full px-2 py-1.5 text-xs rounded bg-th-surface border border-th-border text-th-fg outline-none focus:border-th-accent"
                    />
                    <div className="flex items-center gap-1 flex-wrap">
                      {NOTEBOOK_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setNbColor(c)}
                          className={`w-4 h-4 rounded-full transition-transform ${
                            nbColor === c ? 'ring-2 ring-offset-1 ring-th-accent scale-110' : ''
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1 flex-wrap">
                      {NOTEBOOK_ICONS.slice(0, 8).map((ic) => (
                        <button
                          key={ic}
                          type="button"
                          onClick={() => setNbIcon(ic)}
                          className={`w-6 h-6 rounded text-xs flex items-center justify-center ${
                            nbIcon === ic
                              ? 'bg-th-accent/25 ring-1 ring-th-accent'
                              : 'hover:bg-th-hover'
                          }`}
                        >
                          {ic}
                        </button>
                      ))}
                    </div>
                    <div className="flex justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowNewNotebook(false)}
                        className="px-2 py-1 text-xs text-th-muted hover:text-th-fg"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (nbName.trim()) {
                            onCreateNotebook(nbName.trim(), nbColor, nbIcon);
                            setNbName('');
                            setShowNewNotebook(false);
                          }
                        }}
                        className="px-2.5 py-1 text-xs font-medium rounded bg-th-accent text-th-accent-fg hover:bg-th-accent-hover"
                      >
                        Create
                      </button>
                    </div>
                  </div>
                )}

                {wsNotebooks.length === 0 ? (
                  <div className="px-2.5 py-4 text-center rounded-lg border border-dashed border-th-border space-y-2">
                    <BookOpen className="w-5 h-5 mx-auto text-th-muted" />
                    <p className="text-xs text-th-muted">No notebooks in this workspace</p>
                    <button
                      type="button"
                      onClick={() => setShowNewNotebook(true)}
                      className="px-2.5 py-1 text-xs font-medium rounded bg-th-accent text-th-accent-fg hover:bg-th-accent-hover"
                    >
                      Create Notebook
                    </button>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {wsNotebooksWithDepth.map(({ nb, depth }) => {
                      const isActive = nb.id === activeNotebookId;
                      const isEditing = editingItem?.kind === 'notebook' && editingItem.id === nb.id;
                      return (
                        <div key={nb.id} data-sidebar-menu-root={`nb:${nb.id}`} className="relative group" style={{ paddingLeft: depth > 0 ? Math.min(depth, 4) * 14 : 0 }}>
                          {isEditing ? (
                            <div className="p-2 rounded-lg bg-th-surface-2 border border-th-accent space-y-1.5">
                              <input
                                autoFocus
                                value={editingItem.value}
                                onChange={(e) => setEditingItem({ ...editingItem, value: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitInlineEdit();
                                  if (e.key === 'Escape') setEditingItem(null);
                                }}
                                className="w-full px-2 py-1 text-xs rounded bg-th-surface text-th-fg outline-none"
                              />
                              <div className="flex items-center gap-1">
                                {NOTEBOOK_COLORS.map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    onClick={() => setEditingItem({ ...editingItem, color: c })}
                                    className={`w-3.5 h-3.5 rounded-full ${
                                      editingItem.color === c ? 'ring-2 ring-th-accent' : ''
                                    }`}
                                    style={{ backgroundColor: c }}
                                  />
                                ))}
                              </div>
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingItem(null)}
                                  className="px-2 py-0.5 text-xs text-th-muted"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={commitInlineEdit}
                                  className="px-2 py-0.5 text-xs rounded bg-th-accent text-th-accent-fg"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                                isActive
                                  ? 'bg-th-active text-th-fg font-semibold'
                                  : 'text-th-fg-2 hover:bg-th-hover/70'
                              }`}
                              onClick={() => onSelectNotebook(nb.id)}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {depth > 0 && (
                                  <CornerDownRight className="w-3 h-3 text-th-muted shrink-0" />
                                )}
                                <span
                                  className="w-5 h-5 rounded flex items-center justify-center text-xs shrink-0"
                                  style={{ backgroundColor: `${nb.color}22`, color: nb.color }}
                                >
                                  {nb.icon}
                                </span>
                                <span className="text-sm truncate">{nb.name}</span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(openMenuId === `nb:${nb.id}` ? null : `nb:${nb.id}`);
                                }}
                                className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-th-hover text-th-muted transition-opacity"
                              >
                                <MoreHorizontal className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {openMenuId === `nb:${nb.id}` && (
                            <div className="absolute right-1 top-8 w-36 bg-th-surface border border-th-border rounded-lg shadow-xl th-card py-1 z-40 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingItem({
                                    kind: 'notebook',
                                    id: nb.id,
                                    value: nb.name,
                                    color: nb.color,
                                    icon: nb.icon,
                                  });
                                  setOpenMenuId(null);
                                }}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover text-th-fg"
                              >
                                <Edit3 className="w-3.5 h-3.5" /> Rename / Style
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onDuplicateNotebook(nb.id);
                                  setOpenMenuId(null);
                                }}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover text-th-fg"
                              >
                                <Copy className="w-3.5 h-3.5" /> Duplicate
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteNotebook(nb.id);
                                  setOpenMenuId(null);
                                }}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-red-500/15 text-red-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Delete
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* SECTIONS */}
              {activeNotebookId && (
                <section className="pt-3 border-t border-th-border">
                  <div className="flex items-center justify-between px-1.5 mb-2">
                    <span className="text-xs font-semibold text-th-muted">Sections</span>
                    <button
                      type="button"
                      onClick={() => setShowNewSection((v) => !v)}
                      title="New Section"
                      className="p-1 rounded hover:bg-th-hover text-th-muted hover:text-th-fg transition-colors"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {showNewSection && (
                    <div className="mb-2.5 p-2.5 rounded-lg bg-th-surface-2 border border-th-border space-y-2">
                      <input
                        autoFocus
                        value={secName}
                        onChange={(e) => setSecName(e.target.value)}
                        placeholder="Section name"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && secName.trim()) {
                            onCreateSection(secName.trim(), secColor, secIcon);
                            setSecName('');
                            setShowNewSection(false);
                          }
                        }}
                        className="w-full px-2 py-1.5 text-xs rounded bg-th-surface border border-th-border text-th-fg outline-none focus:border-th-accent"
                      />
                      <div className="flex items-center gap-1 flex-wrap">
                        {NOTEBOOK_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setSecColor(c)}
                            className={`w-4 h-4 rounded-full ${
                              secColor === c ? 'ring-2 ring-offset-1 ring-th-accent' : ''
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowNewSection(false)}
                          className="px-2 py-1 text-xs text-th-muted"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (secName.trim()) {
                              onCreateSection(secName.trim(), secColor, secIcon);
                              setSecName('');
                              setShowNewSection(false);
                            }
                          }}
                          className="px-2.5 py-1 text-xs font-medium rounded bg-th-accent text-th-accent-fg hover:bg-th-accent-hover"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  )}

                  {nbSections.length === 0 ? (
                    <div className="px-2 py-3 text-center text-xs text-th-muted">
                      No sections yet.{' '}
                      <button
                        type="button"
                        onClick={() => setShowNewSection(true)}
                        className="text-th-fg underline decoration-th-accent underline-offset-2 font-semibold hover:opacity-80"
                      >
                        Add section
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {nbSections.map((sec, idx) => {
                        const isActive = sec.id === activeSectionId;
                        const isEditing = editingItem?.kind === 'section' && editingItem.id === sec.id;
                        return (
                          <div key={sec.id} data-sidebar-menu-root={`sec:${sec.id}`} className="relative group">
                            {isEditing ? (
                              <input
                                autoFocus
                                value={editingItem.value}
                                onChange={(e) => setEditingItem({ ...editingItem, value: e.target.value })}
                                onBlur={commitInlineEdit}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitInlineEdit();
                                  if (e.key === 'Escape') setEditingItem(null);
                                }}
                                className="w-full px-2 py-1.5 text-xs rounded bg-th-surface-2 border border-th-accent text-th-fg outline-none"
                              />
                            ) : (
                              <div
                                onClick={() => onSelectSection(sec.id)}
                                className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                                  isActive
                                    ? 'bg-th-active text-th-fg font-semibold'
                                    : 'text-th-fg-2 hover:bg-th-hover/70'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-2 h-2 rounded-sm shrink-0"
                                    style={{ backgroundColor: sec.color }}
                                  />
                                  <span className="text-xs">{sec.icon}</span>
                                  <span className="text-sm truncate">{sec.name}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenMenuId(openMenuId === `sec:${sec.id}` ? null : `sec:${sec.id}`);
                                  }}
                                  className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-th-hover text-th-muted"
                                >
                                  <MoreHorizontal className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}

                            {openMenuId === `sec:${sec.id}` && (
                              <div className="absolute right-1 top-8 w-36 bg-th-surface border border-th-border rounded-lg shadow-xl th-card py-1 z-40 text-xs text-th-fg">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingItem({
                                      kind: 'section',
                                      id: sec.id,
                                      value: sec.name,
                                      color: sec.color,
                                      icon: sec.icon,
                                    });
                                    setOpenMenuId(null);
                                  }}
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover"
                                >
                                  <Edit3 className="w-3.5 h-3.5" /> Rename
                                </button>
                                {idx > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onReorderSection(sec.id, -1);
                                      setOpenMenuId(null);
                                    }}
                                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" /> Move Up
                                  </button>
                                )}
                                {idx < nbSections.length - 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onReorderSection(sec.id, 1);
                                      setOpenMenuId(null);
                                    }}
                                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" /> Move Down
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteSection(sec.id);
                                    setOpenMenuId(null);
                                  }}
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-red-500/15 text-red-500"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Delete
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* PAGES & SUBPAGES */}
              {activeSectionId && (
                <section className="pt-3 border-t border-th-border">
                  <div className="flex items-center justify-between px-1.5 mb-2">
                    <span className="text-xs font-semibold text-th-muted">Pages</span>
                    <button
                      type="button"
                      onClick={() => onCreatePage()}
                      title="New Page"
                      className="p-1 rounded hover:bg-th-hover text-th-muted hover:text-th-fg transition-colors"
                    >
                      <FilePlus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {rootPages.length === 0 ? (
                    <div className="px-2 py-4 text-center rounded-lg border border-dashed border-th-border space-y-2">
                      <p className="text-xs text-th-muted">Empty section</p>
                      <button
                        type="button"
                        onClick={() => onCreatePage()}
                        className="px-2.5 py-1 text-xs font-medium rounded bg-th-accent text-th-accent-fg hover:bg-th-accent-hover"
                      >
                        New Page
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {rootPages.map((page, idx) => {
                        const subpages = getSubpages(page.id);
                        const isExpanded = expandedParents[page.id] !== false;
                        const renderPageRow = (p: PageMeta, isSub: boolean, listIdx: number, listLen: number) => {
                          const isActive = p.id === activePageId;
                          const isEditing = editingItem?.kind === 'page' && editingItem.id === p.id;
                          return (
                            <div key={p.id} data-sidebar-menu-root={`pg:${p.id}`} className="relative group">
                              {isEditing ? (
                                <input
                                  autoFocus
                                  value={editingItem.value}
                                  onChange={(e) => setEditingItem({ ...editingItem, value: e.target.value })}
                                  onBlur={commitInlineEdit}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitInlineEdit();
                                    if (e.key === 'Escape') setEditingItem(null);
                                  }}
                                  className={`w-full px-2 py-1.5 text-xs rounded bg-th-surface-2 border border-th-accent text-th-fg outline-none ${
                                    isSub ? 'ml-4' : ''
                                  }`}
                                />
                              ) : (
                                <div
                                  onClick={() => {
                                    onSelectPage(p.id);
                                    onClose();
                                  }}
                                  className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                                    isSub ? 'pl-6' : ''
                                  } ${
                                    isActive
                                      ? 'bg-th-accent text-th-accent-fg font-semibold'
                                      : 'text-th-fg-2 hover:bg-th-hover/70'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {!isSub && subpages.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setExpandedParents((prev) => ({
                                            ...prev,
                                            [p.id]: prev[p.id] === false ? true : false,
                                          }));
                                        }}
                                        className="p-0.5 -ml-1 rounded hover:bg-black/15"
                                      >
                                        {isExpanded ? (
                                          <ChevronDown className="w-3 h-3" />
                                        ) : (
                                          <ChevronRight className="w-3 h-3" />
                                        )}
                                      </button>
                                    )}
                                    {isSub && <CornerDownRight className="w-3 h-3 opacity-60 shrink-0" />}
                                    <span className="text-sm truncate">{p.title}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenMenuId(openMenuId === `pg:${p.id}` ? null : `pg:${p.id}`);
                                    }}
                                    className={`p-1 rounded opacity-0 group-hover:opacity-100 ${
                                      isActive
                                        ? 'hover:bg-white/15 text-th-accent-fg'
                                        : 'hover:bg-th-hover text-th-muted'
                                    }`}
                                  >
                                    <MoreHorizontal className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}

                              {openMenuId === `pg:${p.id}` && (
                                <div className="absolute right-1 top-8 w-40 bg-th-surface border border-th-border rounded-lg shadow-xl th-card py-1 z-40 text-xs text-th-fg">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingItem({ kind: 'page', id: p.id, value: p.title });
                                      setOpenMenuId(null);
                                    }}
                                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" /> Rename
                                  </button>
                                  {!isSub && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onCreatePage(p.id);
                                        setExpandedParents((prev) => ({ ...prev, [p.id]: true }));
                                        setOpenMenuId(null);
                                      }}
                                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover"
                                    >
                                      <CornerDownRight className="w-3.5 h-3.5" /> Add Subpage
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDuplicatePage(p.id);
                                      setOpenMenuId(null);
                                    }}
                                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover"
                                  >
                                    <Copy className="w-3.5 h-3.5" /> Duplicate
                                  </button>
                                  {listIdx > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onReorderPage(p.id, -1);
                                        setOpenMenuId(null);
                                      }}
                                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" /> Move Up
                                    </button>
                                  )}
                                  {listIdx < listLen - 1 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onReorderPage(p.id, 1);
                                        setOpenMenuId(null);
                                      }}
                                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-th-hover"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" /> Move Down
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeletePage(p.id);
                                      setOpenMenuId(null);
                                    }}
                                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-red-500/15 text-red-500"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" /> Delete
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        };

                        return (
                          <div key={page.id} className="space-y-0.5">
                            {renderPageRow(page, false, idx, rootPages.length)}
                            {isExpanded &&
                              subpages.map((sp, sIdx) => renderPageRow(sp, true, sIdx, subpages.length))}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>

            {/* Bottom quick action */}
            <div className="p-2.5 border-t border-th-border">
              <button
                type="button"
                onClick={() => {
                  onCreatePage();
                  onClose();
                }}
                disabled={!activeSectionId}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-th-surface-2 hover:bg-th-hover border border-th-border text-xs font-medium text-th-fg disabled:opacity-40 transition-colors whitespace-nowrap th-btn-pop"
              >
                <Plus className="w-3.5 h-3.5" />
                New Page
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
};
