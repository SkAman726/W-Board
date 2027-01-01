import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  createStarterData,
  DEFAULT_DRAWING_SETTINGS,
  DEFAULT_PREFERENCES,
  DEFAULT_TOOL_SMOOTHNESS,
  FONT_FAMILIES,
} from './lib/defaults';
import {
  ALL_DEFAULT_CANVAS_BGS,
  getThemeDefinition,
  isDarkTheme,
  normalizeThemeMode,
} from './lib/themes';
import {
  bootstrapLocalStorage,
  createLocalBackupOnDisk,
  deletePageContentLocal,
  loadPageContentLocal,
  persistHierarchy,
  persistPageContentLocal,
  persistSettingsLocal,
} from './lib/localStore';
import { matchShortcut } from './lib/shortcuts';
import { PageHistoryManager } from './engine/history';
import { adaptInkColorForCanvas, computeStrokeBounds } from './engine/inkRenderer';
import {
  exportNotebookAsPDF,
  exportNotebookBackup,
  exportPageAsPDF,
  exportPageAsPNG,
  importPdfPagesAsImages,
  uploadImageAsset,
} from './engine/exportImport';
import {
  extractObjectsByRefs,
  flipSelectedObjects,
  getMaxZIndex,
  getPageContentBounds,
  getSelectionBounds,
  getSelectionFrame,
  rotateSelectedObjects,
} from './engine/spatialIndex';
import { MinimalTopBar } from './components/MinimalTopBar';
import { ModernBoardChrome } from './components/ModernBoardChrome';
import { HomeScreen } from './components/HomeScreen';
import { RadialToolWheel } from './components/RadialToolWheel';
import { Sidebar } from './components/Sidebar';
import { SelectionBar } from './components/SelectionBar';
import { CanvasWorkspace } from './components/CanvasWorkspace';
import { DrawingSettingsModal } from './components/DrawingSettingsModal';
import { LoadingScreen } from './components/LoadingScreen';
import { UpdateModal } from './components/UpdateModal';
import {
  checkForAppUpdates,
  getCurrentAppVersion,
  installAppUpdate,
  type UpdateCheckResult,
  type UpdateProgressEvent,
  type UpdateStatus,
} from './lib/updater';
import {
  DEFAULT_SHAPE_RECOGNITION_CONFIG,
  type ShapeClassificationDebug,
  type ShapeRecognitionConfig,
} from './engine/shapeRecognition';
import {
  ConfirmModal,
  ExportImportModal,
  GlobalSearchModal,
  ShortcutsModal,
} from './components/Modals';
import type {
  AppPreferences,
  CanvasToolType,
  DrawingSettings,
  ImageObject,
  Notebook,
  NotebookBackupArchive,
  PageContentData,
  PageMeta,
  PaperStyle,
  PenPreset,
  PenStrokeStyle,
  PolygonConfig,
  Section,
  SelectedObjectRef,
  ShapeFillPattern,
  ShapeType,
  StrokeObject,
  TextBoxObject,
  ThemeMode,
  ViewportTransform,
  Workspace,
} from './types';

const PREFS_STORAGE_KEY = 'skribble_preferences_v2';
const THEME_STORAGE_KEY = 'wboard_theme_v1';
const LOCAL_OWNER_ID = 'local';

const SMOOTHNESS_TOOLS = new Set<string>(['pen', 'pencil', 'laser', 'fountain', 'brush', 'highlighter']);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function mergePreferences(parsed?: Partial<AppPreferences> | null): AppPreferences {
  if (!parsed) return DEFAULT_PREFERENCES;
  const laserDurationMs =
    !parsed.laserDurationMs || parsed.laserDurationMs === 2200
      ? DEFAULT_PREFERENCES.laserDurationMs
      : parsed.laserDurationMs;
  const mergedSmoothness =
    typeof parsed.drawing?.smoothness === 'number'
      ? Math.max(0, Math.min(100, Math.round(parsed.drawing.smoothness)))
      : DEFAULT_DRAWING_SETTINGS.smoothness;
  const mergedToolSmoothness: Record<string, number> = {
    ...DEFAULT_TOOL_SMOOTHNESS,
    pen: mergedSmoothness,
    ...(parsed.drawing?.toolSmoothness || {}),
  };
  return {
    ...DEFAULT_PREFERENCES,
    ...parsed,
    theme: normalizeThemeMode(parsed.theme),
    boardLayout: parsed.boardLayout === 'current' ? 'current' : 'new',
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : undefined,
    laserDurationMs,
    laserBlink: Boolean(parsed.laserBlink),
    // Palm rejection & auto shape recognition are permanently enabled
    palmRejection: true,
    autoShapeRecognition: true,
    preferredEraserTool:
      parsed.preferredEraserTool === 'partial-eraser' ? 'partial-eraser' : 'stroke-eraser',
    toolbar: { ...DEFAULT_PREFERENCES.toolbar, ...(parsed.toolbar || {}) },
    shortcuts: { ...DEFAULT_PREFERENCES.shortcuts, ...(parsed.shortcuts || {}) },
    drawing: {
      ...DEFAULT_DRAWING_SETTINGS,
      ...(parsed.drawing || {}),
      smoothness: mergedSmoothness,
      toolSmoothness: mergedToolSmoothness,
    },
  };
}

function loadSavedPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) {
      if (savedTheme) {
        return { ...DEFAULT_PREFERENCES, theme: normalizeThemeMode(savedTheme) };
      }
      return DEFAULT_PREFERENCES;
    }
    const merged = mergePreferences(JSON.parse(raw) as Partial<AppPreferences>);
    if (savedTheme) {
      const normalizedSaved = normalizeThemeMode(savedTheme);
      if (merged.theme !== normalizedSaved) {
        return { ...merged, theme: normalizedSaved };
      }
    }
    return merged;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function hasSavedLocalPreferences(): boolean {
  try {
    return Boolean(localStorage.getItem(PREFS_STORAGE_KEY) || localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return false;
  }
}

export default function App() {
  // Preferences & View state (Home Gallery <-> Infinite Writing Canvas)
  const [prefs, setPrefs] = useState<AppPreferences>(loadSavedPreferences);
  const [activeView, setActiveView] = useState<'home' | 'editor'>('home');
  const [lastOpenedPageId, setLastOpenedPageId] = useState<string | null>(null);
  const [pagesDrawerOpen, setPagesDrawerOpen] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [minSplashDone, setMinSplashDone] = useState(false);

  // Notebook Hierarchy state
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [pages, setPages] = useState<PageMeta[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState('');
  const [activeNotebookId, setActiveNotebookId] = useState('');
  const [activeSectionId, setActiveSectionId] = useState('');
  const [activePageId, setActivePageId] = useState('');
  // Session-only defaults for newly created pages (reset automatically when the app restarts)
  const sessionPaperDefaultsRef = useRef<{ paperStyle?: PaperStyle; backgroundColor?: string }>({});
  const homeActiveFolderRef = useRef<string | undefined>(undefined);

  // Page contents cache & infinite viewport
  const [contentsCache, setContentsCache] = useState<Record<string, PageContentData>>({});
  const [viewport, setViewport] = useState<ViewportTransform>({ x: 0, y: 0, scale: 1 });
  const [zoomLocked, setZoomLocked] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wboard_snap_to_grid') === 'true';
    } catch {
      return false;
    }
  });

  // Active Tool State (initialized from persistent default pen settings; each tool keeps its own width per workspace)
  const buildDefaultToolWidths = useCallback(
    (defaultPenSize: number, penPresets: PenPreset[]): Record<string, number> => ({
      pen: defaultPenSize,
      pencil: penPresets.find((p) => p.tool === 'pencil')?.size ?? 4,
      fountain: penPresets.find((p) => p.tool === 'fountain')?.size ?? 5,
      laser: 5,
      brush: penPresets.find((p) => p.tool === 'brush')?.size ?? 10,
      highlighter: penPresets.find((p) => p.tool === 'highlighter')?.size ?? 22,
      shape: defaultPenSize,
    }),
    []
  );

  const buildDefaultToolColors = useCallback(
    (defaultPenColor: string, presets: PenPreset[]): Record<string, string> => {
      const highlighterPreset = presets.find((p) => p.tool === 'highlighter');
      return {
        pen: defaultPenColor,
        pencil: defaultPenColor,
        fountain: defaultPenColor,
        brush: defaultPenColor,
        highlighter: highlighterPreset?.color ?? '#FACC15',
        laser: '#EF4444',
        shape: defaultPenColor,
        text: defaultPenColor,
      };
    },
    []
  );

  const [activeTool, setActiveTool] = useState<CanvasToolType>('pen');
  const activeToolRef = useRef<CanvasToolType>('pen');
  activeToolRef.current = activeTool;
  const lastNonEraserToolRef = useRef<CanvasToolType>('pen');
  const lastSizedToolRef = useRef<CanvasToolType>('pen');
  const lastColoredToolRef = useRef<CanvasToolType>('pen');
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PREFERENCES.penPresets[0].id);
  const [color, setColor] = useState(() => prefs.drawing.defaultPenColor);
  const toolColorsRef = useRef<Record<string, string>>(
    buildDefaultToolColors(prefs.drawing.defaultPenColor, prefs.penPresets)
  );
  const userCustomizedToolColorsRef = useRef<Set<string>>(new Set());
  const [toolWidths, setToolWidths] = useState<Record<string, number>>(() =>
    buildDefaultToolWidths(prefs.drawing.defaultPenSize, prefs.penPresets)
  );
  const toolWidthsRef = useRef<Record<string, number>>(toolWidths);
  toolWidthsRef.current = toolWidths;
  const workspaceToolWidthsRef = useRef<Record<string, Record<string, number>>>({});
  const [size, setSize] = useState(() => prefs.drawing.defaultPenSize);
  const [opacity, setOpacity] = useState(() => prefs.drawing.defaultPenOpacity);
  const nonHighlighterOpacityRef = useRef(prefs.drawing.defaultPenOpacity);
  const [pencilTextured, setPencilTextured] = useState(true);
  const [penStrokeStyle, setPenStrokeStyle] = useState<PenStrokeStyle>('solid');
  const [eraserSize, setEraserSize] = useState(20);
  const [manualShapeType, setManualShapeType] = useState<ShapeType>('rectangle');
  const [shapeFillPattern, setShapeFillPattern] = useState<ShapeFillPattern>('solid');
  const [polygonConfig, setPolygonConfig] = useState<PolygonConfig>({
    sides: 6,
    regular: true,
    angleDeg: 0,
  });

  // Selection & Clipboard
  const [selectedRefs, setSelectedRefs] = useState<SelectedObjectRef[]>([]);
  const objectClipboardRef = useRef<{
    strokes: StrokeObject[];
    shapes: PageContentData['shapes'];
    textBoxes: TextBoxObject[];
    images: ImageObject[];
  } | null>(null);

  // History Manager
  const historyRef = useRef(new PageHistoryManager());
  const [, setHistoryTick] = useState(0);

  // Modals & Busy States
  const [openModal, setOpenModal] = useState<null | 'search' | 'export' | 'shortcuts' | 'drawing'>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Over-The-Air (OTA) App Updates State
  const [currentAppVersion, setCurrentAppVersion] = useState('1.0.0');
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>('idle');
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [updateModalMode, setUpdateModalMode] = useState<null | 'notification' | 'settings'>(null);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressEvent | null>(null);
  const [updateInstallError, setUpdateInstallError] = useState<string | null>(null);
  const dismissedUpdateVersionRef = useRef<string | null>(null);

  // Corner-Based Shape Recognition config
  const [shapeConfig] = useState<ShapeRecognitionConfig>(DEFAULT_SHAPE_RECOGNITION_CONFIG);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist preferences locally (localStorage + SQLite) & sync HTML dark class + Electron GPU mode
  const didBootstrapSettingsRef = useRef(false);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
      localStorage.setItem(THEME_STORAGE_KEY, prefs.theme);
    } catch {
      // ignore storage quota errors
    }
    if (didBootstrapSettingsRef.current) {
      persistSettingsLocal(prefs);
    }
    const root = document.documentElement;
    root.dataset.theme = prefs.theme;
    if (isDarkTheme(prefs.theme)) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const desktopBridge = (
      window as Window & {
        noteflowDesktop?: { setSoftwareFallback?: (enabled: boolean) => void };
      }
    ).noteflowDesktop;
    desktopBridge?.setSoftwareFallback?.(prefs.drawing.renderingMode === 'software-fallback');
  }, [prefs]);

  // Load workspace hierarchy & settings from local SQLite (with automatic IndexedDB migration & offline fallback)
  useEffect(() => {
    let cancelled = false;

    const bootstrapData = async () => {
      setIsLoadingData(true);
      try {
        const boot = await bootstrapLocalStorage();
        if (cancelled) return;

        if (boot.settings) {
          const localHasSaved = hasSavedLocalPreferences();
          const localCurrent = prefsRef.current;
          const localTs = localCurrent.updatedAt ?? 0;
          const bootTs = typeof boot.settings.updatedAt === 'number' ? boot.settings.updatedAt : 0;
          // Only adopt SQLite settings when local storage has no saved preferences yet,
          // OR when SQLite holds a strictly newer snapshot. Never let stale SQLite overwrite a chosen theme.
          const shouldAdoptBoot = !localHasSaved || (bootTs > 0 && bootTs > localTs);

          if (shouldAdoptBoot) {
            const merged = mergePreferences(boot.settings);
            setPrefs(merged);
            const bootColors = buildDefaultToolColors(merged.drawing.defaultPenColor, merged.penPresets);
            for (const [k, v] of Object.entries(bootColors)) {
              if (!userCustomizedToolColorsRef.current.has(k)) {
                toolColorsRef.current[k] = v;
              }
            }
            const currentToolKey =
              activeToolRef.current in toolColorsRef.current
                ? activeToolRef.current
                : lastColoredToolRef.current;
            setColor(toolColorsRef.current[currentToolKey] ?? merged.drawing.defaultPenColor);
            const bootWidths = buildDefaultToolWidths(merged.drawing.defaultPenSize, merged.penPresets);
            setToolWidths(bootWidths);
            toolWidthsRef.current = bootWidths;
            setSize(bootWidths[activeToolRef.current] ?? merged.drawing.defaultPenSize);
            setOpacity(merged.drawing.defaultPenOpacity);
          } else {
            // Sync fresher local preferences (including selected theme) back to SQLite immediately
            persistSettingsLocal(localCurrent, true);
          }
        } else if (hasSavedLocalPreferences()) {
          persistSettingsLocal(prefsRef.current, true);
        }
        didBootstrapSettingsRef.current = true;

        const local = boot.hierarchy;
        const allContents = boot.contents;

        if (local && local.workspaces.length > 0 && local.notebooks.length > 0) {
          const normalizedPages: PageMeta[] = local.pages.map((p) => ({
            ...p,
            pageMode: 'infinite',
            templateId: 'none',
          }));
          setWorkspaces(local.workspaces);
          setNotebooks(local.notebooks);
          setSections(local.sections);
          setPages(normalizedPages);
          setContentsCache(allContents);
          const ws0 = local.workspaces[0];
          const nb0 = local.notebooks.find((n) => n.workspaceId === ws0.id) || local.notebooks[0];
          const sec0 = local.sections.find((s) => s.notebookId === nb0?.id) || local.sections[0];
          const activeNonDeleted = normalizedPages.filter((p) => !p.deletedAt);
          const pg0 = activeNonDeleted.find((p) => p.sectionId === sec0?.id) || activeNonDeleted[0];
          setActiveWorkspaceId(ws0?.id || '');
          setActiveNotebookId(nb0?.id || '');
          setActiveSectionId(sec0?.id || '');
          setActivePageId(pg0?.id || '');
        } else {
          const starter = createStarterData(LOCAL_OWNER_ID);
          setWorkspaces(starter.workspaces);
          setNotebooks(starter.notebooks);
          setSections(starter.sections);
          setPages(starter.pages);
          setContentsCache(starter.contents);
          setActiveWorkspaceId(starter.workspaces[0].id);
          setActiveNotebookId(starter.notebooks[0].id);
          setActiveSectionId(starter.sections[0].id);
          setActivePageId(starter.pages[0].id);
          persistHierarchy({
            workspaces: starter.workspaces,
            notebooks: starter.notebooks,
            sections: starter.sections,
            pages: starter.pages,
          });
          for (const c of Object.values(starter.contents)) {
            persistPageContentLocal(c, true);
          }
        }
      } catch (err) {
        console.error('Bootstrap error:', err);
        didBootstrapSettingsRef.current = true;
        const starter = createStarterData(LOCAL_OWNER_ID);
        setWorkspaces(starter.workspaces);
        setNotebooks(starter.notebooks);
        setSections(starter.sections);
        setPages(starter.pages);
        setContentsCache(starter.contents);
        setActiveWorkspaceId(starter.workspaces[0].id);
        setActiveNotebookId(starter.notebooks[0].id);
        setActiveSectionId(starter.sections[0].id);
        setActivePageId(starter.pages[0].id);
      } finally {
        if (!cancelled) setIsLoadingData(false);
      }
    };

    bootstrapData();
    return () => {
      cancelled = true;
    };
  }, [buildDefaultToolWidths]);

  // Minimum splash visibility so the startup loading screen presents cleanly
  useEffect(() => {
    const timer = window.setTimeout(() => setMinSplashDone(true), 2000);
    return () => clearTimeout(timer);
  }, []);

  // Over-The-Air (OTA) update check on startup and automatically whenever user connects to the internet
  const runUpdateCheck = useCallback(async (manual: boolean) => {
    if (manual) {
      setUpdateStatus('checking');
      setUpdateInstallError(null);
    }
    const result = await checkForAppUpdates();
    setCurrentAppVersion(result.currentVersion);
    setUpdateResult(result);
    setUpdateStatus(result.status);

    if (
      !manual &&
      result.status === 'update-available' &&
      result.latest &&
      dismissedUpdateVersionRef.current !== result.latest.version
    ) {
      setUpdateModalMode('notification');
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getCurrentAppVersion().then((ver) => {
      if (active) setCurrentAppVersion(ver);
    });

    // Silent background check shortly after launch if online
    const startupTimer = window.setTimeout(() => {
      if (active && navigator.onLine !== false) {
        void runUpdateCheck(false);
      }
    }, 1800);

    const handleOnline = () => {
      if (active) {
        void runUpdateCheck(false);
      }
    };
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      clearTimeout(startupTimer);
      window.removeEventListener('online', handleOnline);
    };
  }, [runUpdateCheck]);

  const handleOpenUpdatesFromSettings = useCallback(() => {
    setUpdateModalMode('settings');
    setUpdateInstallError(null);
    void runUpdateCheck(true);
  }, [runUpdateCheck]);

  const handleInstallAvailableUpdate = useCallback(async () => {
    const latest = updateResult?.latest;
    if (!latest || updateInstalling) return;
    setUpdateInstalling(true);
    setUpdateInstallError(null);
    setUpdateProgress({
      stage: 'downloading',
      percent: 0,
      message: `Downloading W Board ${latest.version}...`,
    });

    const res = await installAppUpdate(latest, (evt) => {
      setUpdateProgress(evt);
    });

    if (!res.ok) {
      setUpdateInstalling(false);
      setUpdateInstallError(res.error || 'Could not install update.');
    }
  }, [updateResult, updateInstalling]);

  const handleDismissUpdateModal = useCallback(() => {
    if (updateInstalling) return;
    if (updateModalMode === 'notification' && updateResult?.latest?.version) {
      dismissedUpdateVersionRef.current = updateResult.latest.version;
    }
    setUpdateModalMode(null);
  }, [updateInstalling, updateModalMode, updateResult]);

  const activePage: PageMeta | null = useMemo(
    () => pages.find((p) => p.id === activePageId) || null,
    [pages, activePageId]
  );

  const activeNotebook = useMemo(
    () => notebooks.find((n) => n.id === (activePage?.notebookId || activeNotebookId)) || null,
    [notebooks, activePage, activeNotebookId]
  );

  // Load active page content on page switch
  useEffect(() => {
    if (!activePageId) return;
    if (contentsCache[activePageId]) return;

    let cancelled = false;
    const loadContent = async () => {
      try {
        const loaded = await loadPageContentLocal(activePageId);
        if (cancelled) return;
        setContentsCache((prev) => ({
          ...prev,
          [activePageId]: loaded || {
            pageId: activePageId,
            strokes: [],
            shapes: [],
            textBoxes: [],
            images: [],
          },
        }));
      } catch (err) {
        console.error('Failed to load page content:', err);
      }
    };
    loadContent();
    return () => {
      cancelled = true;
    };
  }, [activePageId, contentsCache]);

  const activeContent: PageContentData = useMemo(
    () =>
      contentsCache[activePageId] || {
        pageId: activePageId,
        strokes: [],
        shapes: [],
        textBoxes: [],
        images: [],
      },
    [contentsCache, activePageId]
  );

  // Automatically persist hierarchy to SQLite + IndexedDB (and mirror folderParents into app_settings for OTA compatibility)
  useEffect(() => {
    if (isLoadingData || workspaces.length === 0) return;
    const { folderParentsChanged } = persistHierarchy({ workspaces, notebooks, sections, pages });
    if (folderParentsChanged && didBootstrapSettingsRef.current) {
      persistSettingsLocal(prefsRef.current, true);
    }
  }, [workspaces, notebooks, sections, pages, isLoadingData]);

  // Automatically persist current viewport position per page so notes always resume where you left off
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  useEffect(() => {
    if (activeView !== 'editor' || !activePageId || isLoadingData) return;
    const timer = window.setTimeout(() => {
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== activePageId) return p;
          const prevVp = p.lastViewport;
          if (
            prevVp &&
            Math.abs(prevVp.x - viewport.x) < 1 &&
            Math.abs(prevVp.y - viewport.y) < 1 &&
            Math.abs(prevVp.scale - viewport.scale) < 0.005
          ) {
            return p;
          }
          return { ...p, lastViewport: { ...viewport } };
        })
      );
    }, 320);
    return () => clearTimeout(timer);
  }, [viewport, activePageId, activeView, isLoadingData]);

  // Persist active page content to SQLite + IndexedDB
  const persistPageContent = useCallback((next: PageContentData) => {
    persistPageContentLocal(next);
  }, []);

  // Commit page content change into Undo/Redo stack + autosave content, timestamp & viewport
  const handleCommitContent = useCallback(
    (nextContent: PageContentData, label: string, extraPreviousState?: PageContentData) => {
      if (!activePageId) return;
      const currentSnapshot = contentsCache[activePageId] || activeContent;

      if (extraPreviousState) {
        historyRef.current.push(activePageId, { label: `${label} (before)`, content: currentSnapshot });
        historyRef.current.push(activePageId, { label, content: extraPreviousState });
      } else {
        historyRef.current.push(activePageId, { label, content: currentSnapshot });
      }

      const now = Date.now();
      setContentsCache((prev) => ({ ...prev, [activePageId]: nextContent }));
      setPages((prev) =>
        prev.map((p) =>
          p.id === activePageId
            ? { ...p, updatedAt: now, lastViewport: { ...viewportRef.current } }
            : p
        )
      );
      setHistoryTick((t) => t + 1);
      persistPageContent(nextContent);
    },
    [activePageId, contentsCache, activeContent, persistPageContent]
  );

  // Compute the ideal resumption viewport for any note so previously written notes NEVER open blank
  const computeResumeViewport = useCallback(
    (pg: PageMeta, content?: PageContentData): ViewportTransform => {
      const bounds = content ? getPageContentBounds(content) : null;
      if (pg.lastViewport) {
        // Verify saved viewport is sane; if note has content and saved viewport looks completely off-content, still trust user's saved scroll position
        return { ...pg.lastViewport };
      }
      if (bounds) {
        const bw = bounds.maxX - bounds.minX;
        const bh = bounds.maxY - bounds.minY;
        const viewW = Math.max(320, window.innerWidth);
        const viewH = Math.max(320, window.innerHeight - 40);
        // Frame at 100% zoom positioned where the user's writing is (or at the bottom edge of long notes so they can continue writing right below)
        const targetX =
          bw < viewW - 120
            ? Math.round((viewW - bw) / 2 - bounds.minX)
            : Math.round(64 - bounds.minX);
        const targetY =
          bh < viewH * 0.72
            ? Math.round(64 - bounds.minY)
            : Math.round(viewH * 0.68 - bounds.maxY);
        return { x: targetX, y: targetY, scale: 1 };
      }
      return { x: 0, y: 0, scale: 1 };
    },
    []
  );

  // Open any note directly into the writing canvas right where the user left off
  const openNoteInEditor = useCallback(
    async (pageId: string) => {
      const target = pages.find((p) => p.id === pageId && !p.deletedAt);
      if (!target) return;

      // Flush viewport of the note we're leaving
      if (activeView === 'editor' && activePageId && activePageId !== pageId) {
        const leavingVp = { ...viewportRef.current };
        setPages((prev) =>
          prev.map((p) => (p.id === activePageId ? { ...p, lastViewport: leavingVp } : p))
        );
      }

      // Ensure note content is loaded before entering editor so existing ink appears immediately
      let content = contentsCache[pageId];
      if (!content) {
        const loaded = await loadPageContentLocal(pageId);
        content = loaded || { pageId, strokes: [], shapes: [], textBoxes: [], images: [] };
        setContentsCache((prev) => ({ ...prev, [pageId]: content! }));
      }

      const resumeVp = computeResumeViewport(target, content);
      const now = Date.now();

      setActiveNotebookId(target.notebookId);
      setActiveSectionId(target.sectionId);
      setActivePageId(target.id);
      setLastOpenedPageId(target.id);
      setViewport(resumeVp);
      setSelectedRefs([]);
      setPagesDrawerOpen(false);
      setPages((prev) =>
        prev.map((p) =>
          p.id === target.id ? { ...p, lastOpenedAt: now, lastViewport: resumeVp } : p
        )
      );
      setActiveView('editor');
    },
    [pages, activeView, activePageId, contentsCache, computeResumeViewport]
  );

  // Return from writing canvas to Home Screen (flushing current viewport & autosave)
  const handleGoHome = useCallback(() => {
    if (activePageId) {
      setLastOpenedPageId(activePageId);
      const currentVp = { ...viewportRef.current };
      const currentContent = contentsCache[activePageId];
      if (currentContent) {
        persistPageContentLocal(currentContent, true);
      }
      setPages((prev) =>
        prev.map((p) => (p.id === activePageId ? { ...p, lastViewport: currentVp } : p))
      );
    }
    setSelectedRefs([]);
    setPagesDrawerOpen(false);
    setActiveView('home');
  }, [activePageId, contentsCache]);

  const handlePreviewContent = useCallback(
    (nextContent: PageContentData) => {
      if (!activePageId) return;
      setContentsCache((prev) => ({ ...prev, [activePageId]: nextContent }));
    },
    [activePageId]
  );

  // Undo & Redo handlers
  const handleUndo = useCallback(() => {
    if (!activePageId || !activePage) return;
    const prevEntry = historyRef.current.undo(activePageId, {
      label: 'Current',
      content: activeContent,
      paperMeta: {
        backgroundColor: activePage.backgroundColor,
        paperStyle: activePage.paperStyle,
        pageMode: activePage.pageMode,
        pageSize: activePage.pageSize,
        orientation: activePage.orientation,
        customWidth: activePage.customWidth,
        customHeight: activePage.customHeight,
        templateId: activePage.templateId ?? 'none',
      },
    });
    if (!prevEntry) return;
    setContentsCache((prev) => ({ ...prev, [activePageId]: prevEntry.content }));
    if (prevEntry.paperMeta) {
      setPages((prev) =>
        prev.map((p) => (p.id === activePageId ? { ...p, ...prevEntry.paperMeta, updatedAt: Date.now() } : p))
      );
    }
    setSelectedRefs([]);
    setHistoryTick((t) => t + 1);
    persistPageContent(prevEntry.content);
  }, [activePageId, activePage, activeContent, persistPageContent]);

  const handleRedo = useCallback(() => {
    if (!activePageId || !activePage) return;
    const nextEntry = historyRef.current.redo(activePageId, {
      label: 'Current',
      content: activeContent,
      paperMeta: {
        backgroundColor: activePage.backgroundColor,
        paperStyle: activePage.paperStyle,
        pageMode: activePage.pageMode,
        pageSize: activePage.pageSize,
        orientation: activePage.orientation,
        customWidth: activePage.customWidth,
        customHeight: activePage.customHeight,
        templateId: activePage.templateId ?? 'none',
      },
    });
    if (!nextEntry) return;
    setContentsCache((prev) => ({ ...prev, [activePageId]: nextEntry.content }));
    if (nextEntry.paperMeta) {
      setPages((prev) =>
        prev.map((p) => (p.id === activePageId ? { ...p, ...nextEntry.paperMeta, updatedAt: Date.now() } : p))
      );
    }
    setSelectedRefs([]);
    setHistoryTick((t) => t + 1);
    persistPageContent(nextEntry.content);
  }, [activePageId, activePage, activeContent, persistPageContent]);

  // --- Color & Pen Preset Helpers ---
  const handleChangeColor = useCallback((hex: string) => {
    const targetTool =
      activeToolRef.current in toolColorsRef.current
        ? activeToolRef.current
        : lastColoredToolRef.current;
    lastColoredToolRef.current = targetTool;
    toolColorsRef.current[targetTool] = hex;
    userCustomizedToolColorsRef.current.add(targetTool);
    setColor(hex);
    setActivePresetId(null);
    setPrefs((prev) => ({
      ...prev,
      recentColors: [hex, ...prev.recentColors.filter((c) => c.toUpperCase() !== hex.toUpperCase())].slice(0, 12),
    }));
  }, []);

  // Restore or initialize per-tool pen widths when switching workspaces
  useEffect(() => {
    if (!activeWorkspaceId) return;
    const saved = workspaceToolWidthsRef.current[activeWorkspaceId];
    if (saved) {
      setToolWidths(saved);
      toolWidthsRef.current = saved;
      const targetTool =
        activeToolRef.current in saved ? activeToolRef.current : lastSizedToolRef.current;
      if (typeof saved[targetTool] === 'number') {
        setSize(saved[targetTool]);
      }
    } else {
      const snapshot = { ...toolWidthsRef.current };
      workspaceToolWidthsRef.current[activeWorkspaceId] = snapshot;
    }
  }, [activeWorkspaceId]);

  const handleChangeSize = useCallback(
    (nextSize: number) => {
      setSize(nextSize);
      setActivePresetId(null);
      const targetTool =
        activeToolRef.current in toolWidthsRef.current
          ? activeToolRef.current
          : lastSizedToolRef.current;
      lastSizedToolRef.current = targetTool;
      setToolWidths((prev) => {
        const updated = { ...prev, [targetTool]: nextSize };
        toolWidthsRef.current = updated;
        if (activeWorkspaceId) {
          workspaceToolWidthsRef.current[activeWorkspaceId] = updated;
        }
        return updated;
      });
    },
    [activeWorkspaceId]
  );

  const handleChangeOpacity = useCallback(
    (nextOpacity: number) => {
      setOpacity(nextOpacity);
      setActivePresetId(null);
      if (activeTool !== 'highlighter') {
        nonHighlighterOpacityRef.current = nextOpacity;
      }
    },
    [activeTool]
  );

  const handleSelectTool = useCallback((tool: CanvasToolType) => {
    setActiveTool(tool);
    setActivePresetId(null);
    if (tool !== 'text' && tool !== 'select' && tool !== 'lasso') {
      setSelectedRefs((prev) =>
        prev.length > 0 && prev.every((r) => r.kind === 'text') ? [] : prev
      );
    }
    if (tool in toolColorsRef.current) {
      lastColoredToolRef.current = tool;
      setColor(toolColorsRef.current[tool]);
    }
    if (tool in toolWidthsRef.current) {
      lastSizedToolRef.current = tool;
      setSize(toolWidthsRef.current[tool]);
    }
    if (tool === 'stroke-eraser' || tool === 'partial-eraser') {
      setPrefs((prev) =>
        prev.preferredEraserTool === tool ? prev : { ...prev, preferredEraserTool: tool }
      );
    } else {
      lastNonEraserToolRef.current = tool;
      if (tool === 'highlighter') {
        setOpacity((o) => {
          if (o > 0.6) nonHighlighterOpacityRef.current = o;
          return o > 0.6 ? 0.36 : o;
        });
      } else if (tool === 'pen' || tool === 'laser' || tool === 'fountain' || tool === 'pencil' || tool === 'brush' || tool === 'shape') {
        setOpacity((o) => (o <= 0.6 ? nonHighlighterOpacityRef.current : o));
      }
    }
  }, []);

  const handleSelectPreset = useCallback((preset: PenPreset) => {
    setActiveTool(preset.tool);
    lastNonEraserToolRef.current = preset.tool;
    setActivePresetId(preset.id);
    if (preset.tool in toolColorsRef.current) {
      lastColoredToolRef.current = preset.tool;
      toolColorsRef.current[preset.tool] = preset.color;
      userCustomizedToolColorsRef.current.add(preset.tool);
    }
    setColor(preset.color);
    // Preserve this tool's independent workspace width until the user explicitly changes it
    if (preset.tool in toolWidthsRef.current) {
      lastSizedToolRef.current = preset.tool;
      setSize(toolWidthsRef.current[preset.tool]);
    }
    setOpacity(preset.opacity);
    if (preset.tool !== 'highlighter') {
      nonHighlighterOpacityRef.current = preset.opacity;
    }
    if (preset.textured !== undefined) setPencilTextured(preset.textured);
  }, []);

  const handleUpdateDrawingSettings = useCallback((next: DrawingSettings) => {
    setPrefs((prev) => {
      const updated: AppPreferences = {
        ...prev,
        updatedAt: Date.now(),
        drawing: {
          ...next,
          toolSmoothness: {
            ...DEFAULT_TOOL_SMOOTHNESS,
            ...(prev.drawing.toolSmoothness || {}),
            ...(next.toolSmoothness || {}),
          },
        },
      };
      return updated;
    });
  }, []);

  // Independent per-tool smoothness getter & setter (pen, pencil, laser, brush, highlighter, fountain)
  const activeSmoothnessToolKey = SMOOTHNESS_TOOLS.has(activeTool) ? activeTool : 'pen';
  const activeToolSmoothness =
    prefs.drawing.toolSmoothness?.[activeSmoothnessToolKey] ??
    DEFAULT_TOOL_SMOOTHNESS[activeSmoothnessToolKey] ??
    prefs.drawing.smoothness;

  const handleChangeToolSmoothness = useCallback((val: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(val)));
    const targetTool = SMOOTHNESS_TOOLS.has(activeToolRef.current) ? activeToolRef.current : 'pen';
    setPrefs((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      drawing: {
        ...prev.drawing,
        smoothness: targetTool === 'pen' ? clamped : prev.drawing.smoothness,
        toolSmoothness: {
          ...DEFAULT_TOOL_SMOOTHNESS,
          ...(prev.drawing.toolSmoothness || {}),
          [targetTool]: clamped,
        },
      },
    }));
  }, []);

  // --- Image & Text Clipboard Insertion (smart viewport-relative sizing) ---
  const computeSmartImageSize = (natW: number, natH: number, vpScale: number) => {
    const safeScale = Math.max(0.1, vpScale || 1);
    const viewW = (window.innerWidth || 1280) / safeScale;
    const viewH = (window.innerHeight || 720) / safeScale;
    const maxW = Math.max(180, Math.min(960, viewW * 0.44));
    const maxH = Math.max(140, Math.min(720, viewH * 0.52));
    const safeW = Math.max(1, natW);
    const safeH = Math.max(1, natH);
    let fitScale = Math.min(maxW / safeW, maxH / safeH);
    // Avoid blowing up tiny icons while still keeping small screenshots readable
    if (fitScale > 1) {
      const targetMin = Math.min(viewW * 0.2, viewH * 0.22);
      const minScale = targetMin / Math.max(safeW, safeH);
      fitScale = Math.max(1, Math.min(2, minScale, fitScale));
    }
    return {
      width: Math.max(48, Math.round(safeW * fitScale)),
      height: Math.max(48, Math.round(safeH * fitScale)),
    };
  };

  const escapeHtmlText = (raw: string) =>
    raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/\r\n|\r|\n/g, '<br/>');

  const buildPastedTextBox = (
    rawText: string,
    pageBg: string,
    vp: ViewportTransform,
    zIndex: number
  ): TextBoxObject => {
    const safeScale = Math.max(0.1, vp.scale || 1);
    const viewW = (window.innerWidth || 1280) / safeScale;
    const viewH = (window.innerHeight || 720) / safeScale;
    const lines = rawText.split(/\r\n|\r|\n/);
    const maxLineChars = Math.max(1, ...lines.map((l) => l.length));
    const fontSize = Math.round(Math.max(14, Math.min(26, 20 / Math.max(0.75, Math.min(1.5, safeScale)))));
    const estimatedW = Math.max(180, Math.min(Math.max(280, viewW * 0.44), Math.round(maxLineChars * fontSize * 0.58 + 36)));
    const charsPerLine = Math.max(18, Math.floor((estimatedW - 28) / (fontSize * 0.55)));
    const totalWrappedLines = lines.reduce((sum, l) => sum + Math.max(1, Math.ceil(l.length / charsPerLine)), 0);
    const estimatedH = Math.max(54, Math.min(Math.max(220, viewH * 0.55), Math.round(totalWrappedLines * fontSize * 1.48 + 24)));
    const centerX = (-vp.x + (window.innerWidth || 1280) / 2) / safeScale;
    const centerY = (-vp.y + (window.innerHeight || 720) / 2) / safeScale;
    return {
      id: makeId('text'),
      x: Math.round(centerX - estimatedW / 2),
      y: Math.round(centerY - estimatedH / 2),
      width: estimatedW,
      height: estimatedH,
      rotation: 0,
      htmlContent: escapeHtmlText(rawText),
      plainText: rawText,
      fontFamily: FONT_FAMILIES[0].value,
      fontSize,
      color: adaptInkColorForCanvas(color, pageBg),
      backgroundColor: 'transparent',
      align: 'left',
      zIndex,
    };
  };

  const insertImagesAt = useCallback(
    async (files: File[], worldX: number, worldY: number, options?: { smartCenter?: boolean }) => {
      if (!activePageId) return;
      let offset = 0;
      const added: ImageObject[] = [];
      let z = getMaxZIndex(activeContent);
      const safeScale = Math.max(0.1, viewport.scale || 1);
      const centerX = (-viewport.x + (window.innerWidth || 1280) / 2) / safeScale;
      const centerY = (-viewport.y + (window.innerHeight || 720) / 2) / safeScale;
      for (const file of files) {
        try {
          const uploaded = await uploadImageAsset(file);
          const { width, height } = options?.smartCenter
            ? computeSmartImageSize(uploaded.naturalWidth, uploaded.naturalHeight, safeScale)
            : (() => {
                const maxW = 460;
                const sc = uploaded.naturalWidth > maxW ? maxW / uploaded.naturalWidth : 1;
                return {
                  width: Math.round(uploaded.naturalWidth * sc),
                  height: Math.round(uploaded.naturalHeight * sc),
                };
              })();
          added.push({
            id: makeId('img'),
            x: options?.smartCenter ? Math.round(centerX - width / 2 + offset) : worldX + offset,
            y: options?.smartCenter ? Math.round(centerY - height / 2 + offset) : worldY + offset,
            width,
            height,
            rotation: 0,
            assetUrl: uploaded.url,
            naturalWidth: uploaded.naturalWidth,
            naturalHeight: uploaded.naturalHeight,
            crop: { x: 0, y: 0, w: 1, h: 1 },
            opacity: 1,
            zIndex: ++z,
          });
          offset += 24;
        } catch (err) {
          console.error('Image insert failed:', err);
          notify('Failed to insert image.');
        }
      }
      if (added.length > 0) {
        const next: PageContentData = {
          ...activeContent,
          images: [...activeContent.images, ...added],
        };
        handleCommitContent(next, 'Insert Image');
        setSelectedRefs(added.map((im) => ({ kind: 'image', id: im.id })));
        setActiveTool('select');
        notify(`Pasted ${added.length} image${added.length === 1 ? '' : 's'} — drag corners to resize`);
      }
    },
    [activePageId, activeContent, viewport, handleCommitContent, notify]
  );

  const insertPastedText = useCallback(
    (rawText: string) => {
      if (!activePageId) return;
      const pageBg = activePage?.backgroundColor || getThemeDefinition(prefs.theme).defaultCanvasBg;
      const tb = buildPastedTextBox(rawText, pageBg, viewport, getMaxZIndex(activeContent) + 1);
      const next: PageContentData = {
        ...activeContent,
        textBoxes: [...activeContent.textBoxes, tb],
      };
      handleCommitContent(next, 'Paste Text');
      setSelectedRefs([{ kind: 'text', id: tb.id }]);
      setActiveTool('select');
      notify('Pasted text — double-click to edit');
    },
    [activePageId, activePage, activeContent, prefs.theme, viewport, color, handleCommitContent, notify]
  );

  // --- Selection Editing Operations ---
  const deleteSelection = useCallback(() => {
    if (selectedRefs.length === 0) return;
    const setIds = new Set(selectedRefs.map((r) => `${r.kind}:${r.id}`));
    const next: PageContentData = {
      ...activeContent,
      strokes: activeContent.strokes.filter((s) => !setIds.has(`stroke:${s.id}`)),
      shapes: activeContent.shapes.filter((s) => !setIds.has(`shape:${s.id}`)),
      textBoxes: activeContent.textBoxes.filter((t) => !setIds.has(`text:${t.id}`)),
      images: activeContent.images.filter((i) => !setIds.has(`image:${i.id}`)),
    };
    handleCommitContent(next, 'Delete Selection');
    setSelectedRefs([]);
  }, [selectedRefs, activeContent, handleCommitContent]);

  const copySelection = useCallback(() => {
    if (selectedRefs.length === 0) return;
    objectClipboardRef.current = structuredClone(extractObjectsByRefs(activeContent, selectedRefs));
    notify(`Copied ${selectedRefs.length} object${selectedRefs.length === 1 ? '' : 's'}`);
  }, [selectedRefs, activeContent, notify]);

  const pasteObjects = useCallback(() => {
    if (!objectClipboardRef.current) return;
    const clip = structuredClone(objectClipboardRef.current);
    let z = getMaxZIndex(activeContent);
    const newRefs: SelectedObjectRef[] = [];

    const strokes = clip.strokes.map((s) => {
      const id = makeId('stroke');
      newRefs.push({ kind: 'stroke', id });
      return {
        ...s,
        id,
        zIndex: ++z,
        groupId: undefined,
        points: s.points.map((p) => ({ ...p, x: p.x + 28, y: p.y + 28 })),
        bounds: {
          minX: s.bounds.minX + 28,
          minY: s.bounds.minY + 28,
          maxX: s.bounds.maxX + 28,
          maxY: s.bounds.maxY + 28,
        },
      };
    });
    const shapes = clip.shapes.map((sh) => {
      const id = makeId('shape');
      newRefs.push({ kind: 'shape', id });
      return {
        ...sh,
        id,
        x: sh.x + 28,
        y: sh.y + 28,
        zIndex: ++z,
        groupId: undefined,
        points: sh.points?.map((p) => ({ x: p.x + 28, y: p.y + 28 })),
      };
    });
    const textBoxes = clip.textBoxes.map((tb) => {
      const id = makeId('text');
      newRefs.push({ kind: 'text', id });
      return { ...tb, id, x: tb.x + 28, y: tb.y + 28, zIndex: ++z, groupId: undefined };
    });
    const images = clip.images.map((im) => {
      const id = makeId('img');
      newRefs.push({ kind: 'image', id });
      return { ...im, id, x: im.x + 28, y: im.y + 28, zIndex: ++z, groupId: undefined };
    });

    const next: PageContentData = {
      ...activeContent,
      strokes: [...activeContent.strokes, ...strokes],
      shapes: [...activeContent.shapes, ...shapes],
      textBoxes: [...activeContent.textBoxes, ...textBoxes],
      images: [...activeContent.images, ...images],
    };
    handleCommitContent(next, 'Paste Objects');
    setSelectedRefs(newRefs);
  }, [activeContent, handleCommitContent]);

  const duplicateSelection = useCallback(() => {
    if (selectedRefs.length === 0) return;
    objectClipboardRef.current = structuredClone(extractObjectsByRefs(activeContent, selectedRefs));
    pasteObjects();
  }, [selectedRefs, activeContent, pasteObjects]);

  const groupSelection = useCallback(() => {
    if (selectedRefs.length < 2) return;
    const gid = makeId('grp');
    const setIds = new Set(selectedRefs.map((r) => `${r.kind}:${r.id}`));
    const next: PageContentData = {
      ...activeContent,
      strokes: activeContent.strokes.map((s) => (setIds.has(`stroke:${s.id}`) ? { ...s, groupId: gid } : s)),
      shapes: activeContent.shapes.map((s) => (setIds.has(`shape:${s.id}`) ? { ...s, groupId: gid } : s)),
      textBoxes: activeContent.textBoxes.map((t) => (setIds.has(`text:${t.id}`) ? { ...t, groupId: gid } : t)),
      images: activeContent.images.map((i) => (setIds.has(`image:${i.id}`) ? { ...i, groupId: gid } : i)),
    };
    handleCommitContent(next, 'Group Objects');
    notify('Objects grouped');
  }, [selectedRefs, activeContent, handleCommitContent, notify]);

  const ungroupSelection = useCallback(() => {
    if (selectedRefs.length === 0) return;
    const setIds = new Set(selectedRefs.map((r) => `${r.kind}:${r.id}`));
    const next: PageContentData = {
      ...activeContent,
      strokes: activeContent.strokes.map((s) => (setIds.has(`stroke:${s.id}`) ? { ...s, groupId: undefined } : s)),
      shapes: activeContent.shapes.map((s) => (setIds.has(`shape:${s.id}`) ? { ...s, groupId: undefined } : s)),
      textBoxes: activeContent.textBoxes.map((t) => (setIds.has(`text:${t.id}`) ? { ...t, groupId: undefined } : t)),
      images: activeContent.images.map((i) => (setIds.has(`image:${i.id}`) ? { ...i, groupId: undefined } : i)),
    };
    handleCommitContent(next, 'Ungroup Objects');
    notify('Objects ungrouped');
  }, [selectedRefs, activeContent, handleCommitContent, notify]);

  const layerSelection = useCallback(
    (dir: 'front' | 'back') => {
      if (selectedRefs.length === 0) return;
      const setIds = new Set(selectedRefs.map((r) => `${r.kind}:${r.id}`));
      const targetZ = dir === 'front' ? getMaxZIndex(activeContent) + 1 : 0;
      const bump = dir === 'back' ? 1 : 0;
      const next: PageContentData = {
        ...activeContent,
        strokes: activeContent.strokes.map((s) =>
          setIds.has(`stroke:${s.id}`) ? { ...s, zIndex: targetZ } : { ...s, zIndex: s.zIndex + bump }
        ),
        shapes: activeContent.shapes.map((s) =>
          setIds.has(`shape:${s.id}`) ? { ...s, zIndex: targetZ } : { ...s, zIndex: s.zIndex + bump }
        ),
        textBoxes: activeContent.textBoxes.map((t) =>
          setIds.has(`text:${t.id}`) ? { ...t, zIndex: targetZ } : { ...t, zIndex: t.zIndex + bump }
        ),
        images: activeContent.images.map((i) =>
          setIds.has(`image:${i.id}`) ? { ...i, zIndex: targetZ } : { ...i, zIndex: i.zIndex + bump }
        ),
      };
      handleCommitContent(next, dir === 'front' ? 'Bring Forward' : 'Send Backward');
    },
    [selectedRefs, activeContent, handleCommitContent]
  );

  // --- Zoom & Fit Helpers ---
  const zoomBy = useCallback(
    (factor: number) => {
      if (zoomLocked) {
        notify('Zoom is locked');
        return;
      }
      setViewport((vp) => ({
        ...vp,
        scale: Math.max(0.15, Math.min(5, vp.scale * factor)),
      }));
    },
    [zoomLocked, notify]
  );

  const fitToContent = useCallback(() => {
    if (zoomLocked) {
      notify('Zoom is locked');
      return;
    }
    const availW = window.innerWidth - 80;
    const availH = window.innerHeight - 96;
    const bounds = getPageContentBounds(activeContent);
    if (!bounds) {
      setViewport({ x: 0, y: 0, scale: 1 });
      return;
    }
    const bw = Math.max(200, bounds.maxX - bounds.minX + 120);
    const bh = Math.max(200, bounds.maxY - bounds.minY + 120);
    const scale = Math.max(0.25, Math.min(2, Math.min(availW / bw, availH / bh)));
    setViewport({
      scale,
      x: (window.innerWidth - bw * scale) / 2 - (bounds.minX - 60) * scale,
      y: (window.innerHeight - 40 - bh * scale) / 2 - (bounds.minY - 60) * scale,
    });
  }, [activeContent, zoomLocked, notify]);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // --- Global Keyboard & Tablet Express-Key Shortcuts + Clipboard Image Paste ---
  useEffect(() => {
    if (activeView !== 'editor') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      const action = matchShortcut(e, prefs.shortcuts);
      if (!action) return;

      if (inInput && !['save', 'search', 'escape'].includes(action)) {
        return;
      }

      if (action === 'paste') {
        // Let the native 'paste' event fire so OS clipboard images & text are readable
        return;
      }

      e.preventDefault();
      switch (action) {
        case 'undo':
          handleUndo();
          break;
        case 'redo':
          handleRedo();
          break;
        case 'copy':
          copySelection();
          break;
        case 'cut':
          copySelection();
          deleteSelection();
          break;
        case 'selectAll':
          setSelectedRefs([
            ...activeContent.strokes.map((s) => ({ kind: 'stroke' as const, id: s.id })),
            ...activeContent.shapes.map((s) => ({ kind: 'shape' as const, id: s.id })),
            ...activeContent.textBoxes.map((t) => ({ kind: 'text' as const, id: t.id })),
            ...activeContent.images.filter((i) => !i.isPdfBackground).map((i) => ({ kind: 'image' as const, id: i.id })),
          ]);
          break;
        case 'save':
          persistPageContent(activeContent);
          notify('Saved');
          break;
        case 'toolPen':
          handleSelectTool('pen');
          break;
        case 'toolPencil':
          handleSelectTool('pencil');
          break;
        case 'toolFountain':
          handleSelectTool('fountain');
          break;
        case 'toolBrush':
          handleSelectTool('brush');
          break;
        case 'toolHighlighter':
          handleSelectTool('highlighter');
          break;
        case 'toolLaser':
          handleSelectTool('laser');
          break;
        case 'toolEraser':
          if (activeToolRef.current === 'stroke-eraser' || activeToolRef.current === 'partial-eraser') {
            handleSelectTool(lastNonEraserToolRef.current || 'pen');
          } else {
            handleSelectTool(prefs.preferredEraserTool);
          }
          break;
        case 'toolPartialEraser':
          if (activeToolRef.current === 'partial-eraser') {
            handleSelectTool(lastNonEraserToolRef.current || 'pen');
          } else {
            handleSelectTool('partial-eraser');
          }
          break;
        case 'toolLasso':
          handleSelectTool('lasso');
          break;
        case 'toolSelect':
          handleSelectTool('select');
          break;
        case 'toolText':
          handleSelectTool('text');
          break;
        case 'toolShape':
          handleSelectTool('shape');
          break;
        case 'zoomIn':
          zoomBy(1.18);
          break;
        case 'zoomOut':
          zoomBy(0.85);
          break;
        case 'zoomReset':
          if (zoomLocked) {
            notify('Zoom is locked');
          } else {
            setViewport((vp) => ({ ...vp, scale: 1 }));
          }
          break;
        case 'deleteSelected':
          deleteSelection();
          break;
        case 'escape':
          setSelectedRefs([]);
          setOpenModal(null);
          setPagesDrawerOpen(false);
          break;
        case 'search':
          setOpenModal('search');
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    activeView,
    prefs.shortcuts,
    prefs.preferredEraserTool,
    handleUndo,
    handleRedo,
    copySelection,
    deleteSelection,
    activeContent,
    persistPageContent,
    notify,
    handleSelectTool,
    zoomBy,
    zoomLocked,
  ]);

  // --- Hierarchy CRUD Handlers ---
  const handleCreateWorkspace = (name: string) => {
    const ws: Workspace = {
      id: makeId('ws'),
      name,
      ownerId: LOCAL_OWNER_ID,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setWorkspaces((prev) => [...prev, ws]);
    setActiveWorkspaceId(ws.id);
    setActiveNotebookId('');
    setActiveSectionId('');
    setActivePageId('');
    notify(`Created workspace "${name}"`);
  };

  const handleRenameWorkspace = (id: string, name: string) => {
    setWorkspaces((prev) => prev.map((w) => (w.id === id ? { ...w, name, updatedAt: Date.now() } : w)));
  };

  const handleCreateNotebook = (name: string, nbColor: string, icon: string) => {
    const now = Date.now();
    const nb: Notebook = {
      id: makeId('nb'),
      workspaceId: activeWorkspaceId,
      ownerId: LOCAL_OWNER_ID,
      name,
      color: nbColor,
      icon,
      order: notebooks.filter((n) => n.workspaceId === activeWorkspaceId).length,
      shareRole: 'none',
      createdAt: now,
      updatedAt: now,
    };
    const sec: Section = {
      id: makeId('sec'),
      notebookId: nb.id,
      ownerId: LOCAL_OWNER_ID,
      name: 'Sketchpads',
      color: nbColor,
      icon: '📐',
      order: 0,
      createdAt: now,
      updatedAt: now,
    };
    const pg: PageMeta = {
      id: makeId('page'),
      notebookId: nb.id,
      sectionId: sec.id,
      ownerId: LOCAL_OWNER_ID,
      title: 'Page 1',
      order: 0,
      pageMode: 'infinite',
      pageSize: 'A4',
      orientation: 'portrait',
      paperStyle: sessionPaperDefaultsRef.current.paperStyle ?? 'blank',
      backgroundColor:
        sessionPaperDefaultsRef.current.backgroundColor ??
        getThemeDefinition(prefs.theme).defaultCanvasBg,
      templateId: 'none',
      createdAt: now,
      updatedAt: now,
    };
    const emptyContent: PageContentData = { pageId: pg.id, strokes: [], shapes: [], textBoxes: [], images: [] };

    setNotebooks((prev) => [...prev, nb]);
    setSections((prev) => [...prev, sec]);
    setPages((prev) => [...prev, pg]);
    setContentsCache((prev) => ({ ...prev, [pg.id]: emptyContent }));
    setActiveNotebookId(nb.id);
    setActiveSectionId(sec.id);
    setActivePageId(pg.id);
    persistPageContentLocal(emptyContent, true);
    notify(`Created notebook "${name}"`);
  };

  // --- Home Screen Folder & Note Helpers ---
  const handleCreateHomeFolder = (name: string, parentId?: string): string | undefined => {
    const now = Date.now();
    const nb: Notebook = {
      id: makeId('nb'),
      workspaceId: activeWorkspaceId || workspaces[0]?.id || 'ws-studio-default',
      ownerId: LOCAL_OWNER_ID,
      parentId: parentId || undefined,
      name,
      color: '#7F8C6A',
      icon: '📓',
      order: notebooks.length,
      shareRole: 'none',
      createdAt: now,
      updatedAt: now,
    };
    const sec: Section = {
      id: makeId('sec'),
      notebookId: nb.id,
      ownerId: LOCAL_OWNER_ID,
      name: 'Notes',
      color: '#7F8C6A',
      icon: '📐',
      order: 0,
      createdAt: now,
      updatedAt: now,
    };
    setNotebooks((prev) => [...prev, nb]);
    setSections((prev) => [...prev, sec]);
    return nb.id;
  };

  const handleCreateHomeNote = (targetNotebookId?: string) => {
    const now = Date.now();
    let nbId: string | undefined = targetNotebookId || activeNotebookId || notebooks[0]?.id;
    let secId = sections.find((s) => s.notebookId === nbId)?.id;

    if (!nbId) {
      nbId = handleCreateHomeFolder('My Notes');
    }
    if (!secId && nbId) {
      const newSec: Section = {
        id: makeId('sec'),
        notebookId: nbId,
        ownerId: LOCAL_OWNER_ID,
        name: 'Notes',
        color: '#7F8C6A',
        icon: '📐',
        order: 0,
        createdAt: now,
        updatedAt: now,
      };
      secId = newSec.id;
      setSections((prev) => [...prev, newSec]);
    }
    if (!nbId || !secId) return;

    const existingInNb = pages.filter((p) => p.notebookId === nbId && !p.deletedAt);
    const pg: PageMeta = {
      id: makeId('page'),
      notebookId: nbId,
      sectionId: secId,
      ownerId: LOCAL_OWNER_ID,
      title: `Note ${existingInNb.length + 1}`,
      order: existingInNb.length,
      pageMode: 'infinite',
      pageSize: 'A4',
      orientation: 'portrait',
      paperStyle: sessionPaperDefaultsRef.current.paperStyle ?? 'blank',
      backgroundColor:
        sessionPaperDefaultsRef.current.backgroundColor ??
        getThemeDefinition(prefs.theme).defaultCanvasBg,
      templateId: 'none',
      lastViewport: { x: 0, y: 0, scale: 1 },
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const emptyContent: PageContentData = {
      pageId: pg.id,
      strokes: [],
      shapes: [],
      textBoxes: [],
      images: [],
    };
    setPages((prev) => [...prev, pg]);
    setContentsCache((prev) => ({ ...prev, [pg.id]: emptyContent }));
    persistPageContentLocal(emptyContent, true);
    setActiveNotebookId(nbId);
    setActiveSectionId(secId);
    setActivePageId(pg.id);
    setLastOpenedPageId(pg.id);
    setViewport({ x: 0, y: 0, scale: 1 });
    setSelectedRefs([]);
    setActiveView('editor');
  };

  const createHomeNoteWithPaste = useCallback(
    async (payload: { imgFiles?: File[]; text?: string }) => {
      const now = Date.now();
      let nbId: string | undefined =
        homeActiveFolderRef.current || activeNotebookId || notebooks[0]?.id;
      let secId = sections.find((s) => s.notebookId === nbId)?.id;

      if (!nbId) {
        nbId = handleCreateHomeFolder('My Notes');
      }
      if (!secId && nbId) {
        const newSec: Section = {
          id: makeId('sec'),
          notebookId: nbId,
          ownerId: LOCAL_OWNER_ID,
          name: 'Notes',
          color: '#7F8C6A',
          icon: '📐',
          order: 0,
          createdAt: now,
          updatedAt: now,
        };
        secId = newSec.id;
        setSections((prev) => [...prev, newSec]);
      }
      if (!nbId || !secId) return;

      const bgColor =
        sessionPaperDefaultsRef.current.backgroundColor ??
        getThemeDefinition(prefs.theme).defaultCanvasBg;
      const existingInNb = pages.filter((p) => p.notebookId === nbId && !p.deletedAt);
      const pgId = makeId('page');
      const baseVp: ViewportTransform = { x: 0, y: 0, scale: 1 };
      const addedImages: ImageObject[] = [];
      const addedTextBoxes: TextBoxObject[] = [];
      let z = 0;

      if (payload.imgFiles && payload.imgFiles.length > 0) {
        let offset = 0;
        const centerX = (window.innerWidth || 1280) / 2;
        const centerY = (window.innerHeight || 720) / 2;
        for (const file of payload.imgFiles) {
          try {
            const uploaded = await uploadImageAsset(file);
            const { width, height } = computeSmartImageSize(
              uploaded.naturalWidth,
              uploaded.naturalHeight,
              1
            );
            addedImages.push({
              id: makeId('img'),
              x: Math.round(centerX - width / 2 + offset),
              y: Math.round(centerY - height / 2 + offset),
              width,
              height,
              rotation: 0,
              assetUrl: uploaded.url,
              naturalWidth: uploaded.naturalWidth,
              naturalHeight: uploaded.naturalHeight,
              crop: { x: 0, y: 0, w: 1, h: 1 },
              opacity: 1,
              zIndex: ++z,
            });
            offset += 24;
          } catch (err) {
            console.error('Home clipboard image paste failed:', err);
          }
        }
      }

      if (payload.text && payload.text.trim()) {
        addedTextBoxes.push(buildPastedTextBox(payload.text, bgColor, baseVp, ++z));
      }

      if (addedImages.length === 0 && addedTextBoxes.length === 0) {
        notify('Nothing could be pasted from clipboard.');
        return;
      }

      const titlePreview =
        payload.text && payload.text.trim()
          ? payload.text.trim().split(/\r\n|\r|\n/)[0].slice(0, 28)
          : `Note ${existingInNb.length + 1}`;
      const pg: PageMeta = {
        id: pgId,
        notebookId: nbId,
        sectionId: secId,
        ownerId: LOCAL_OWNER_ID,
        title: titlePreview,
        order: existingInNb.length,
        pageMode: 'infinite',
        pageSize: 'A4',
        orientation: 'portrait',
        paperStyle: sessionPaperDefaultsRef.current.paperStyle ?? 'blank',
        backgroundColor: bgColor,
        templateId: 'none',
        lastViewport: baseVp,
        lastOpenedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      const newContent: PageContentData = {
        pageId: pg.id,
        strokes: [],
        shapes: [],
        textBoxes: addedTextBoxes,
        images: addedImages,
      };
      setPages((prev) => [...prev, pg]);
      setContentsCache((prev) => ({ ...prev, [pg.id]: newContent }));
      persistPageContentLocal(newContent, true);
      setActiveNotebookId(nbId);
      setActiveSectionId(secId);
      setActivePageId(pg.id);
      setLastOpenedPageId(pg.id);
      setViewport(baseVp);
      setSelectedRefs([
        ...addedImages.map((im) => ({ kind: 'image' as const, id: im.id })),
        ...addedTextBoxes.map((tb) => ({ kind: 'text' as const, id: tb.id })),
      ]);
      setActiveTool('select');
      setActiveView('editor');
      notify(
        addedImages.length > 0
          ? 'Created note with pasted image — drag corners to resize'
          : 'Created note with pasted text — double-click to edit'
      );
    },
    [activeNotebookId, notebooks, sections, pages, prefs.theme, color, notify]
  );

  // --- Global OS Clipboard Paste (works in BOTH Home screen and Editor) ---
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;
      if (inInput) return;

      const items = Array.from(e.clipboardData?.items || []);
      let imgFiles = items
        .filter((it) => it.type.startsWith('image/'))
        .map((it) => it.getAsFile())
        .filter((f): f is File => Boolean(f));
      if (imgFiles.length === 0 && e.clipboardData?.files?.length) {
        imgFiles = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
      }

      if (imgFiles.length > 0) {
        e.preventDefault();
        if (activeView === 'home') {
          void createHomeNoteWithPaste({ imgFiles });
        } else {
          void insertImagesAt(imgFiles, 0, 0, { smartCenter: true });
        }
        return;
      }

      const text = e.clipboardData?.getData('text/plain') || '';
      if (text.trim().length > 0) {
        e.preventDefault();
        if (activeView === 'home') {
          void createHomeNoteWithPaste({ text });
        } else {
          insertPastedText(text);
        }
        return;
      }

      if (activeView === 'editor' && objectClipboardRef.current) {
        e.preventDefault();
        pasteObjects();
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [activeView, insertImagesAt, insertPastedText, createHomeNoteWithPaste, pasteObjects]);

  const handleSoftDeletePage = (pageId: string) => {
    const now = Date.now();
    setPages((prev) => prev.map((p) => (p.id === pageId ? { ...p, deletedAt: now } : p)));
    if (activePageId === pageId) {
      const fallback = pages.find((p) => p.id !== pageId && !p.deletedAt);
      setActivePageId(fallback?.id || '');
    }
    notify('Moved note to Recently Deleted');
  };

  const handleRestorePage = (pageId: string) => {
    setPages((prev) =>
      prev.map((p) => (p.id === pageId ? { ...p, deletedAt: undefined, updatedAt: Date.now() } : p))
    );
    notify('Note restored');
  };

  const handlePermanentDeletePage = (pageId: string) => {
    setPages((prev) => prev.filter((p) => p.id !== pageId));
    deletePageContentLocal(pageId);
    setContentsCache((prev) => {
      const copy = { ...prev };
      delete copy[pageId];
      return copy;
    });
    notify('Note permanently deleted');
  };

  const handleEmptyTrash = () => {
    const trash = pages.filter((p) => Boolean(p.deletedAt));
    if (trash.length === 0) return;
    setConfirmState({
      title: 'Empty Recently Deleted',
      message: `Permanently delete ${trash.length} note${trash.length === 1 ? '' : 's'}? This cannot be undone.`,
      onConfirm: () => {
        const trashIds = new Set(trash.map((p) => p.id));
        setPages((prev) => prev.filter((p) => !trashIds.has(p.id)));
        trash.forEach((p) => deletePageContentLocal(p.id));
        setContentsCache((prev) => {
          const copy = { ...prev };
          trash.forEach((p) => delete copy[p.id]);
          return copy;
        });
        setConfirmState(null);
        notify('Trash emptied');
      },
    });
  };

  const handleDuplicateNotebook = async (id: string) => {
    const orig = notebooks.find((n) => n.id === id);
    if (!orig) return;
    const now = Date.now();
    const newNb: Notebook = {
      ...orig,
      id: makeId('nb'),
      name: `${orig.name} (Copy)`,
      order: notebooks.filter((n) => n.workspaceId === orig.workspaceId).length,
      createdAt: now,
      updatedAt: now,
    };
    const origSecs = sections.filter((s) => s.notebookId === id);
    const secIdMap = new Map<string, string>();
    const newSecs: Section[] = origSecs.map((s) => {
      const nid = makeId('sec');
      secIdMap.set(s.id, nid);
      return { ...s, id: nid, notebookId: newNb.id, createdAt: now, updatedAt: now };
    });
    const origPages = pages.filter((p) => p.notebookId === id);
    const pageIdMap = new Map<string, string>();
    origPages.forEach((p) => pageIdMap.set(p.id, makeId('page')));

    const newPages: PageMeta[] = origPages.map((p) => ({
      ...p,
      id: pageIdMap.get(p.id)!,
      notebookId: newNb.id,
      sectionId: secIdMap.get(p.sectionId) || newSecs[0]?.id || '',
      parentPageId: p.parentPageId ? pageIdMap.get(p.parentPageId) : undefined,
      pageMode: 'infinite',
      createdAt: now,
      updatedAt: now,
    }));

    const newContents: Record<string, PageContentData> = {};
    for (const p of origPages) {
      const nid = pageIdMap.get(p.id)!;
      const srcContent = contentsCache[p.id] || (await loadPageContentLocal(p.id));
      const cloned: PageContentData = srcContent
        ? { ...structuredClone(srcContent), pageId: nid }
        : { pageId: nid, strokes: [], shapes: [], textBoxes: [], images: [] };
      newContents[nid] = cloned;
      persistPageContentLocal(cloned, true);
    }

    setNotebooks((prev) => [...prev, newNb]);
    setSections((prev) => [...prev, ...newSecs]);
    setPages((prev) => [...prev, ...newPages]);
    setContentsCache((prev) => ({ ...prev, ...newContents }));
    setActiveNotebookId(newNb.id);
    if (newSecs[0]) setActiveSectionId(newSecs[0].id);
    if (newPages[0]) setActivePageId(newPages[0].id);
    notify(`Duplicated "${orig.name}"`);
  };

  const handleDeleteNotebook = (id: string) => {
    const nb = notebooks.find((n) => n.id === id);
    if (!nb) return;
    // Collect this folder and all nested subfolders recursively
    const removeIds = new Set<string>([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const item of notebooks) {
        if (item.parentId && removeIds.has(item.parentId) && !removeIds.has(item.id)) {
          removeIds.add(item.id);
          grew = true;
        }
      }
    }
    const subCount = removeIds.size - 1;
    setConfirmState({
      title: 'Delete Folder',
      message:
        subCount > 0
          ? `Delete "${nb.name}", its ${subCount} subfolder${subCount === 1 ? '' : 's'}, and all pages inside? This cannot be undone.`
          : `Delete "${nb.name}" and all its sections and pages? This cannot be undone.`,
      onConfirm: () => {
        const nbPages = pages.filter((p) => removeIds.has(p.notebookId));
        setNotebooks((prev) => prev.filter((n) => !removeIds.has(n.id)));
        setSections((prev) => prev.filter((s) => !removeIds.has(s.notebookId)));
        setPages((prev) => prev.filter((p) => !removeIds.has(p.notebookId)));
        for (const p of nbPages) deletePageContentLocal(p.id);
        if (removeIds.has(activeNotebookId)) {
          const remaining = notebooks.filter(
            (n) => !removeIds.has(n.id) && n.workspaceId === activeWorkspaceId
          );
          const nextNb = remaining[0];
          setActiveNotebookId(nextNb?.id || '');
          const nextSec = sections.find((s) => s.notebookId === nextNb?.id);
          setActiveSectionId(nextSec?.id || '');
          const nextPg = pages.find((p) => p.sectionId === nextSec?.id);
          setActivePageId(nextPg?.id || '');
        }
        setConfirmState(null);
        notify(`Deleted "${nb.name}"`);
      },
    });
  };

  const handleCreateSection = (name: string, secColor: string, icon: string) => {
    if (!activeNotebookId) return;
    const now = Date.now();
    const sec: Section = {
      id: makeId('sec'),
      notebookId: activeNotebookId,
      ownerId: LOCAL_OWNER_ID,
      name,
      color: secColor,
      icon,
      order: sections.filter((s) => s.notebookId === activeNotebookId).length,
      createdAt: now,
      updatedAt: now,
    };
    setSections((prev) => [...prev, sec]);
    setActiveSectionId(sec.id);
    setActivePageId('');
    notify(`Created section "${name}"`);
  };

  const handleCreatePage = (parentPageId?: string) => {
    if (!activeNotebookId || !activeSectionId) return;
    const now = Date.now();
    const secPages = pages.filter((p) => p.sectionId === activeSectionId && !p.deletedAt);
    const rootSecPages = secPages.filter((p) => !p.parentPageId);
    const usedPageNumbers = new Set(
      rootSecPages
        .map((p) => {
          const match = /^Page\s+(\d+)$/i.exec(p.title.trim());
          return match ? Number(match[1]) : null;
        })
        .filter((n): n is number => n !== null)
    );
    let nextPageNumber = rootSecPages.length + 1;
    while (usedPageNumbers.has(nextPageNumber)) {
      nextPageNumber += 1;
    }
    const pg: PageMeta = {
      id: makeId('page'),
      notebookId: activeNotebookId,
      sectionId: activeSectionId,
      ownerId: LOCAL_OWNER_ID,
      parentPageId,
      title: parentPageId ? 'Subpage' : `Page ${nextPageNumber}`,
      order: secPages.length,
      pageMode: 'infinite',
      pageSize: 'A4',
      orientation: 'portrait',
      paperStyle: sessionPaperDefaultsRef.current.paperStyle ?? 'blank',
      backgroundColor:
        sessionPaperDefaultsRef.current.backgroundColor ??
        activePage?.backgroundColor ??
        getThemeDefinition(prefs.theme).defaultCanvasBg,
      templateId: 'none',
      createdAt: now,
      updatedAt: now,
    };
    const empty: PageContentData = { pageId: pg.id, strokes: [], shapes: [], textBoxes: [], images: [] };
    setPages((prev) => [...prev, pg]);
    setContentsCache((prev) => ({ ...prev, [pg.id]: empty }));
    setActivePageId(pg.id);
    setLastOpenedPageId(pg.id);
    setSelectedRefs([]);
    persistPageContentLocal(empty, true);
  };

  const handleDuplicatePage = async (id: string) => {
    const orig = pages.find((p) => p.id === id);
    if (!orig) return;
    const now = Date.now();
    const newId = makeId('page');
    const dup: PageMeta = {
      ...orig,
      id: newId,
      title: `${orig.title} (Copy)`,
      order: pages.filter((p) => p.sectionId === orig.sectionId).length,
      pageMode: 'infinite',
      createdAt: now,
      updatedAt: now,
    };
    const origContent = contentsCache[id] || (await loadPageContentLocal(id));
    const dupContent: PageContentData = origContent
      ? { ...structuredClone(origContent), pageId: newId }
      : { pageId: newId, strokes: [], shapes: [], textBoxes: [], images: [] };

    setPages((prev) => [...prev, dup]);
    setContentsCache((prev) => ({ ...prev, [newId]: dupContent }));
    setActivePageId(newId);
    persistPageContentLocal(dupContent, true);
    notify(`Duplicated "${orig.title}"`);
  };

  const handleDeletePage = (id: string) => {
    const pg = pages.find((p) => p.id === id);
    if (!pg) return;
    setConfirmState({
      title: 'Delete Page',
      message: `Delete "${pg.title}"? Any subpages under it will also be removed.`,
      onConfirm: () => {
        const toRemove = new Set(
          pages.filter((p) => p.id === id || p.parentPageId === id).map((p) => p.id)
        );
        setPages((prev) => prev.filter((p) => !toRemove.has(p.id)));
        toRemove.forEach((pid) => deletePageContentLocal(pid));
        if (toRemove.has(activePageId)) {
          const next = pages.find((p) => p.sectionId === pg.sectionId && !toRemove.has(p.id));
          setActivePageId(next?.id || '');
        }
        setConfirmState(null);
        notify(`Deleted "${pg.title}"`);
      },
    });
  };

  const handleUpdatePaper = (
    patch: Partial<
      Pick<
        PageMeta,
        'paperStyle' | 'backgroundColor' | 'pageMode' | 'pageSize' | 'orientation' | 'customWidth' | 'customHeight'
      >
    >
  ) => {
    if (!activePage) return;
    historyRef.current.push(activePage.id, {
      label: 'Paper & Artboard Change',
      content: activeContent,
      paperMeta: {
        backgroundColor: activePage.backgroundColor,
        paperStyle: activePage.paperStyle,
        pageMode: activePage.pageMode,
        pageSize: activePage.pageSize,
        orientation: activePage.orientation,
        customWidth: activePage.customWidth,
        customHeight: activePage.customHeight,
        templateId: activePage.templateId ?? 'none',
      },
    });
    if (patch.paperStyle) {
      sessionPaperDefaultsRef.current.paperStyle = patch.paperStyle;
    }
    if (patch.backgroundColor) {
      sessionPaperDefaultsRef.current.backgroundColor = patch.backgroundColor;
    }
    const updated: PageMeta = { ...activePage, ...patch, updatedAt: Date.now() };
    setPages((prev) => prev.map((p) => (p.id === activePage.id ? updated : p)));

    // When canvas background changes, ensure active ink and any low-contrast strokes/shapes/text stay clearly visible
    if (
      patch.backgroundColor &&
      patch.backgroundColor.toLowerCase() !== activePage.backgroundColor.toLowerCase()
    ) {
      const nextBg = patch.backgroundColor;
      for (const toolKey of Object.keys(toolColorsRef.current)) {
        if (toolKey === 'laser' || toolKey === 'highlighter') continue;
        if (userCustomizedToolColorsRef.current.has(toolKey)) continue;
        toolColorsRef.current[toolKey] = adaptInkColorForCanvas(toolColorsRef.current[toolKey], nextBg);
      }
      const activeColorKey =
        activeToolRef.current in toolColorsRef.current
          ? activeToolRef.current
          : lastColoredToolRef.current;
      if (
        activeColorKey !== 'laser' &&
        activeColorKey !== 'highlighter' &&
        !userCustomizedToolColorsRef.current.has(activeColorKey)
      ) {
        setColor(toolColorsRef.current[activeColorKey]);
      }

      let contentChanged = false;
      const nextStrokes = activeContent.strokes.map((st) => {
        if (st.tool === 'highlighter') return st;
        const nextCol = adaptInkColorForCanvas(st.color, nextBg);
        if (nextCol === st.color) return st;
        contentChanged = true;
        return { ...st, color: nextCol };
      });
      const nextShapes = activeContent.shapes.map((sh) => {
        const nextCol = adaptInkColorForCanvas(sh.strokeColor, nextBg);
        if (nextCol === sh.strokeColor) return sh;
        contentChanged = true;
        return { ...sh, strokeColor: nextCol };
      });
      const nextTextBoxes = activeContent.textBoxes.map((tb) => {
        const nextCol = adaptInkColorForCanvas(tb.color, nextBg);
        if (nextCol === tb.color) return tb;
        contentChanged = true;
        return { ...tb, color: nextCol };
      });

      if (contentChanged) {
        const adaptedContent: PageContentData = {
          ...activeContent,
          strokes: nextStrokes,
          shapes: nextShapes,
          textBoxes: nextTextBoxes,
        };
        setContentsCache((prev) => ({ ...prev, [activePage.id]: adaptedContent }));
        persistPageContentLocal(adaptedContent, true);
      }
    }

    setHistoryTick((t) => t + 1);
  };

  // Ensure uncustomized default pen colors stay visible when switching between light and dark pages,
  // while strictly preserving any color the user explicitly picked for a pen during this session.
  useEffect(() => {
    if (!activePage?.backgroundColor) return;
    const bg = activePage.backgroundColor;
    for (const toolKey of Object.keys(toolColorsRef.current)) {
      if (toolKey === 'laser' || toolKey === 'highlighter') continue;
      if (userCustomizedToolColorsRef.current.has(toolKey)) continue;
      toolColorsRef.current[toolKey] = adaptInkColorForCanvas(toolColorsRef.current[toolKey], bg);
    }
    const activeColorKey =
      activeToolRef.current in toolColorsRef.current
        ? activeToolRef.current
        : lastColoredToolRef.current;
    if (
      activeColorKey !== 'laser' &&
      activeColorKey !== 'highlighter' &&
      !userCustomizedToolColorsRef.current.has(activeColorKey)
    ) {
      setColor(toolColorsRef.current[activeColorKey]);
    }
  }, [activePage?.id, activePage?.backgroundColor]);

  const handleSelectTheme = (nextTheme: ThemeMode) => {
    setPrefs((prev) => {
      const next: AppPreferences = {
        ...prev,
        theme: nextTheme,
        updatedAt: Date.now(),
      };
      try {
        localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      persistSettingsLocal(next, true);
      return next;
    });
    const nextDef = getThemeDefinition(nextTheme);
    const activeColorKey =
      activeToolRef.current in toolColorsRef.current
        ? activeToolRef.current
        : lastColoredToolRef.current;
    const canAdaptActive =
      activeColorKey !== 'laser' &&
      activeColorKey !== 'highlighter' &&
      !userCustomizedToolColorsRef.current.has(activeColorKey);

    const defaultInks = new Set([
      '#F5F0E6',
      '#F5F4EE',
      '#F1F5F9',
      '#FFFFFF',
      '#F6F7FB',
      '#1A2420',
      '#0F172A',
      '#0F1115',
      '#111111',
      '#000000',
      '#1C3144',
      '#141414',
    ]);

    for (const toolKey of Object.keys(toolColorsRef.current)) {
      if (toolKey === 'laser' || toolKey === 'highlighter') continue;
      if (userCustomizedToolColorsRef.current.has(toolKey)) continue;
      if (defaultInks.has(toolColorsRef.current[toolKey].toUpperCase())) {
        toolColorsRef.current[toolKey] = nextDef.defaultInkColor;
      }
    }
    if (canAdaptActive && defaultInks.has(color.toUpperCase())) {
      setColor(nextDef.defaultInkColor);
    }
    if (activePage && ALL_DEFAULT_CANVAS_BGS.has(activePage.backgroundColor.toUpperCase())) {
      handleUpdatePaper({ backgroundColor: nextDef.defaultCanvasBg });
    }
  };

  // --- Backup Restore & PDF Import ---
  const handleRestoreBackup = async (file: File) => {
    try {
      const raw = await file.text();
      const archive = JSON.parse(raw) as NotebookBackupArchive;
      if (!archive?.notebook || !Array.isArray(archive.pages)) {
        throw new Error('Invalid W Board backup file.');
      }
      const now = Date.now();
      const newNbId = makeId('nb');
      const newNb: Notebook = {
        ...archive.notebook,
        id: newNbId,
        workspaceId: activeWorkspaceId || workspaces[0]?.id || 'ws-default',
        ownerId: LOCAL_OWNER_ID,
        name: `${archive.notebook.name} (Restored)`,
        createdAt: now,
        updatedAt: now,
      };
      const secMap = new Map<string, string>();
      const newSecs: Section[] = (archive.sections || []).map((s) => {
        const sid = makeId('sec');
        secMap.set(s.id, sid);
        return { ...s, id: sid, notebookId: newNbId, ownerId: LOCAL_OWNER_ID, createdAt: now, updatedAt: now };
      });
      const pageMap = new Map<string, string>();
      archive.pages.forEach((p) => pageMap.set(p.id, makeId('page')));

      const newPages: PageMeta[] = archive.pages.map((p) => ({
        ...p,
        id: pageMap.get(p.id)!,
        notebookId: newNbId,
        sectionId: secMap.get(p.sectionId) || newSecs[0]?.id || '',
        ownerId: LOCAL_OWNER_ID,
        parentPageId: p.parentPageId ? pageMap.get(p.parentPageId) : undefined,
        pageMode: 'infinite',
        templateId: 'none',
        createdAt: now,
        updatedAt: now,
      }));

      const newContents: Record<string, PageContentData> = {};
      for (const p of archive.pages) {
        const nid = pageMap.get(p.id)!;
        const c = archive.contents?.[p.id];
        const cloned: PageContentData = c
          ? { ...c, pageId: nid }
          : { pageId: nid, strokes: [], shapes: [], textBoxes: [], images: [] };
        newContents[nid] = cloned;
        persistPageContentLocal(cloned, true);
      }

      setNotebooks((prev) => [...prev, newNb]);
      setSections((prev) => [...prev, ...newSecs]);
      setPages((prev) => [...prev, ...newPages]);
      setContentsCache((prev) => ({ ...prev, ...newContents }));
      setActiveNotebookId(newNbId);
      if (newSecs[0]) setActiveSectionId(newSecs[0].id);
      if (newPages[0]) setActivePageId(newPages[0].id);
      notify(`Restored notebook "${newNb.name}"`);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to restore notebook backup.');
    }
  };

  const handleImportPdfBackground = async (file: File) => {
    if (!activePage) return;
    setBusyExport('pdf-import');
    try {
      const rendered = await importPdfPagesAsImages(file, 8);
      if (rendered.length === 0) throw new Error('No pages found in PDF.');
      let curY = 40;
      const bgImages: ImageObject[] = rendered.map((r, idx) => {
        const im: ImageObject = {
          id: makeId('pdfbg'),
          x: 60,
          y: curY,
          width: r.width,
          height: r.height,
          rotation: 0,
          assetUrl: r.url,
          naturalWidth: r.width,
          naturalHeight: r.height,
          crop: { x: 0, y: 0, w: 1, h: 1 },
          opacity: 1,
          isPdfBackground: true,
          zIndex: idx,
        };
        curY += r.height + 32;
        return im;
      });
      const next: PageContentData = {
        ...activeContent,
        images: [...bgImages, ...activeContent.images],
      };
      handleCommitContent(next, 'Import PDF Background');
      setOpenModal(null);
      notify(`Imported ${rendered.length} PDF page${rendered.length === 1 ? '' : 's'} onto canvas`);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not import PDF.');
    } finally {
      setBusyExport(null);
    }
  };

  const selectedImage = useMemo(() => {
    if (selectedRefs.length !== 1 || selectedRefs[0].kind !== 'image') return null;
    return activeContent.images.find((im) => im.id === selectedRefs[0].id) || null;
  }, [selectedRefs, activeContent.images]);

  const selectedConvertedShape = useMemo(() => {
    if (selectedRefs.length !== 1 || selectedRefs[0].kind !== 'shape') return null;
    const sh = activeContent.shapes.find((s) => s.id === selectedRefs[0].id);
    return sh && sh.originalStroke ? sh : null;
  }, [selectedRefs, activeContent.shapes]);

  const selectedSmoothedStroke = useMemo(() => {
    if (selectedRefs.length !== 1 || selectedRefs[0].kind !== 'stroke') return null;
    const st = activeContent.strokes.find((s) => s.id === selectedRefs[0].id);
    return st && st.rawPoints && st.rawPoints.length > 1 && (st.smoothness ?? 0) > 0 ? st : null;
  }, [selectedRefs, activeContent.strokes]);

  const selectionBounds = useMemo(() => {
    if (selectedRefs.length === 0) return null;
    return getSelectionBounds(activeContent, selectedRefs);
  }, [activeContent, selectedRefs]);

  const selectedOpacity = useMemo(() => {
    if (selectedRefs.length === 0) return 1;
    const first = selectedRefs[0];
    if (first.kind === 'shape') {
      return activeContent.shapes.find((s) => s.id === first.id)?.opacity ?? 1;
    }
    if (first.kind === 'stroke') {
      return activeContent.strokes.find((s) => s.id === first.id)?.opacity ?? 1;
    }
    if (first.kind === 'image') {
      return activeContent.images.find((im) => im.id === first.id)?.opacity ?? 1;
    }
    return 1;
  }, [selectedRefs, activeContent]);

  const handleRestoreRawInk = useCallback(
    (strokeId: string) => {
      const target = activeContent.strokes.find((s) => s.id === strokeId);
      if (!target || !target.rawPoints || target.rawPoints.length === 0) return;
      const restoredPoints = target.rawPoints.map((p) => ({ ...p }));
      const next: PageContentData = {
        ...activeContent,
        strokes: activeContent.strokes.map((s) =>
          s.id === strokeId
            ? {
                ...s,
                points: restoredPoints,
                smoothness: 0,
                bounds: computeStrokeBounds(restoredPoints, s.size + 4),
              }
            : s
        ),
      };
      handleCommitContent(next, 'Restore Raw Ink');
      notify('Restored original 0% raw stylus ink');
    },
    [activeContent, handleCommitContent, notify]
  );

  const handleRestoreOriginalStroke = useCallback(
    (shapeId: string) => {
      const target = activeContent.shapes.find((s) => s.id === shapeId);
      if (!target || !target.originalStroke) return;
      const next: PageContentData = {
        ...activeContent,
        shapes: activeContent.shapes.filter((s) => s.id !== shapeId),
        strokes: [...activeContent.strokes, target.originalStroke],
      };
      handleCommitContent(next, 'Restore Original Stroke');
      setSelectedRefs([]);
      notify('Restored original handwritten stroke');
    },
    [activeContent, handleCommitContent, notify]
  );

  const handleShapeConverted = useCallback(
    (_shape: PageContentData['shapes'][number], _debug: ShapeClassificationDebug) => {},
    []
  );

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || null,
    [workspaces, activeWorkspaceId]
  );

  const nonDeletedPages = useMemo(() => pages.filter((p) => !p.deletedAt), [pages]);

  const showSplash = isLoadingData || !minSplashDone;

  const currentOpenPage = useMemo(() => {
    if (!lastOpenedPageId) return null;
    return pages.find((p) => p.id === lastOpenedPageId && !p.deletedAt) || null;
  }, [lastOpenedPageId, pages]);

  if (activeView === 'home') {
    return (
      <>
        <LoadingScreen visible={showSplash} />
        {!isLoadingData && (
          <HomeScreen
            workspace={activeWorkspace}
            notebooks={notebooks}
            pages={pages}
            contentsCache={contentsCache}
            theme={prefs.theme}
            onOpenSettings={() => setOpenModal('drawing')}
            currentOpenPage={currentOpenPage}
            onResumeCurrentPage={() => {
              if (!currentOpenPage) return;
              if (activePageId === currentOpenPage.id) {
                setActiveView('editor');
              } else {
                void openNoteInEditor(currentOpenPage.id);
              }
            }}
            onOpenPage={(pageId) => {
              void openNoteInEditor(pageId);
            }}
            onCreateNote={handleCreateHomeNote}
            onCreateFolder={handleCreateHomeFolder}
            onActiveFolderChange={(id) => {
              homeActiveFolderRef.current = id;
            }}
            onRenameFolder={(id, name) => {
              setNotebooks((prev) =>
                prev.map((n) => (n.id === id ? { ...n, name, updatedAt: Date.now() } : n))
              );
            }}
            onDeleteFolder={handleDeleteNotebook}
            onUpdateWorkspaceDescription={(desc) => {
              if (!activeWorkspace) return;
              setWorkspaces((prev) =>
                prev.map((w) =>
                  w.id === activeWorkspace.id ? { ...w, description: desc, updatedAt: Date.now() } : w
                )
              );
            }}
            onUpdateFolderDescription={(nbId, desc) => {
              setNotebooks((prev) =>
                prev.map((n) => (n.id === nbId ? { ...n, description: desc, updatedAt: Date.now() } : n))
              );
            }}
            onRenamePage={(id, title) => {
              setPages((prev) =>
                prev.map((p) => (p.id === id ? { ...p, title, updatedAt: Date.now() } : p))
              );
            }}
            onSoftDeletePage={handleSoftDeletePage}
            onRestorePage={handleRestorePage}
            onPermanentDeletePage={handlePermanentDeletePage}
            onEmptyTrash={handleEmptyTrash}
          />
        )}

        <AnimatePresence>
          {openModal === 'drawing' && (
            <DrawingSettingsModal
              key="home-settings-drawer"
              settings={prefs.drawing}
              activePage={null}
              theme={prefs.theme}
              boardLayout={prefs.boardLayout}
              onSelectTheme={handleSelectTheme}
              onChangeBoardLayout={(boardLayout) =>
                setPrefs((prev) => {
                  const next: AppPreferences = { ...prev, boardLayout, updatedAt: Date.now() };
                  persistSettingsLocal(next, true);
                  return next;
                })
              }
              onUpdatePaper={handleUpdatePaper}
              onChange={handleUpdateDrawingSettings}
              onRestoreDefaults={() => {
                setPrefs((prev) => ({
                  ...prev,
                  updatedAt: Date.now(),
                  drawing: {
                    ...DEFAULT_DRAWING_SETTINGS,
                    toolSmoothness: { ...DEFAULT_TOOL_SMOOTHNESS },
                  },
                }));
                notify('Restored default drawing settings');
              }}
              onSaveLocalBackup={async () => {
                const snap = await createLocalBackupOnDisk();
                if (snap) {
                  notify(`Saved local snapshot (${snap.filename})`);
                } else {
                  notify('Saved locally in browser storage');
                }
              }}
              onClose={() => setOpenModal(null)}
            />
          )}
        </AnimatePresence>

        {confirmState && (
          <ConfirmModal
            title={confirmState.title}
            message={confirmState.message}
            onConfirm={confirmState.onConfirm}
            onCancel={() => setConfirmState(null)}
          />
        )}

        {updateModalMode && (
          <UpdateModal
            mode={updateModalMode}
            status={updateStatus}
            currentVersion={currentAppVersion}
            result={updateResult}
            installing={updateInstalling}
            progress={updateProgress}
            installError={updateInstallError}
            onRefresh={() => void runUpdateCheck(true)}
            onUpdateNow={() => void handleInstallAvailableUpdate()}
            onCancel={handleDismissUpdateModal}
          />
        )}

        {toast && (
          <div className="pointer-events-none fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-lg bg-th-accent text-th-accent-fg text-xs font-medium border border-th-border shadow-xl">
            {toast}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-th-bg text-th-fg">
      {/* Hidden Image File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) {
            const wx = (-viewport.x + 200) / viewport.scale;
            const wy = (-viewport.y + 140) / viewport.scale;
            insertImagesAt(files, wx, wy);
          }
          e.target.value = '';
        }}
      />

      {/* SLIM CONCEPTS-INSPIRED TOP BAR (Current Layout Mode) */}
      {prefs.boardLayout === 'current' && (
        <MinimalTopBar
          activePage={activePage}
          zoom={viewport.scale}
          zoomLocked={zoomLocked}
          theme={prefs.theme}
          manualShapeType={manualShapeType}
          polygonConfig={polygonConfig}
          shapeFillPattern={shapeFillPattern}
          isShapeToolActive={activeTool === 'shape'}
          onGoHome={handleGoHome}
          onTogglePagesDrawer={() => setPagesDrawerOpen((v) => !v)}
          onRenamePageTitle={(title) => {
            if (!activePage) return;
            setPages((prev) =>
              prev.map((p) => (p.id === activePage.id ? { ...p, title, updatedAt: Date.now() } : p))
            );
          }}
          onUpdatePaper={handleUpdatePaper}
          snapToGrid={snapToGrid}
          onToggleSnapToGrid={() => {
            setSnapToGrid((prev) => {
              const next = !prev;
              try {
                localStorage.setItem('wboard_snap_to_grid', String(next));
              } catch {
                // ignore storage errors
              }
              notify(next ? 'Snap to Grid enabled' : 'Snap to Grid off');
              return next;
            });
          }}
          onSelectManualShape={(shape) => {
            setManualShapeType(shape);
            handleSelectTool('shape');
          }}
          onUpdatePolygonConfig={(next) => {
            setPolygonConfig(next);
            setManualShapeType('polygon');
            handleSelectTool('shape');
          }}
          onChangeShapeFillPattern={setShapeFillPattern}
          onTriggerImageUpload={() => fileInputRef.current?.click()}
          onSelectZoom={(nextScale) => {
            if (zoomLocked) {
              notify('Zoom is locked');
              return;
            }
            const clamped = Math.max(0.15, Math.min(5, nextScale));
            setViewport((vp) => {
              const cx = window.innerWidth / 2;
              const cy = Math.max(200, (window.innerHeight - 40) / 2);
              const worldX = (cx - vp.x) / vp.scale;
              const worldY = (cy - vp.y) / vp.scale;
              return {
                scale: clamped,
                x: cx - worldX * clamped,
                y: cy - worldY * clamped,
              };
            });
          }}
          onZoomReset={() => {
            if (zoomLocked) {
              notify('Zoom is locked');
              return;
            }
            setViewport((vp) => {
              const cx = window.innerWidth / 2;
              const cy = Math.max(200, (window.innerHeight - 40) / 2);
              const worldX = (cx - vp.x) / vp.scale;
              const worldY = (cy - vp.y) / vp.scale;
              return {
                scale: 1,
                x: cx - worldX,
                y: cy - worldY,
              };
            });
          }}
          onToggleZoomLock={() => {
            setZoomLocked((prev) => {
              const next = !prev;
              notify(next ? 'Page zoom locked' : 'Page zoom unlocked');
              return next;
            });
          }}
          onFitToContent={fitToContent}
          onCreatePage={() => handleCreatePage()}
          onOpenExport={() => setOpenModal('export')}
          onOpenDrawingSettings={() => setOpenModal('drawing')}
          onOpenShortcuts={() => setOpenModal('shortcuts')}
          onToggleFullscreen={handleToggleFullscreen}
          hasUpdateAvailable={updateStatus === 'update-available'}
          updateVersionLabel={updateResult?.latest?.version}
          onOpenUpdates={handleOpenUpdatesFromSettings}
        />
      )}

      {/* FULL-BLEED INFINITE SKETCHPAD CANVAS + FLOATING TOP-RIGHT RADIAL TOOL & COLOR WHEEL */}
      <main className="flex-1 relative flex flex-col min-h-0 overflow-hidden">
        {isLoadingData ? (
          <div className="flex-1 flex items-center justify-center text-xs text-th-muted">
            Loading W Board...
          </div>
        ) : !activePage ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <h2 className="text-base font-semibold text-th-fg">
              No page open
            </h2>
            <button
              type="button"
              onClick={() => (activeSectionId ? handleCreatePage() : setPagesDrawerOpen(true))}
              className="px-4 py-2 rounded-lg bg-th-accent hover:bg-th-accent-hover text-th-accent-fg text-xs font-medium transition-colors th-btn-pop"
            >
              {activeSectionId ? 'Create New Page' : 'Open Pages Menu'}
            </button>
          </div>
        ) : (
          <>
            <CanvasWorkspace
              page={activePage}
              content={activeContent}
              viewport={viewport}
              zoomLocked={zoomLocked}
              onViewportChange={setViewport}
              activeTool={activeTool}
              penStrokeStyle={penStrokeStyle}
              color={color}
              size={size}
              opacity={opacity}
              smoothness={activeToolSmoothness}
              pressureSensitivityEnabled={prefs.drawing.pressureSensitivityEnabled}
              pressureCurve={prefs.drawing.pressureCurve}
              renderingMode={prefs.drawing.renderingMode}
              pencilTextured={pencilTextured}
              eraserSize={eraserSize}
              preferredEraserTool={prefs.preferredEraserTool}
              laserDurationMs={prefs.laserDurationMs}
              laserBlink={Boolean(prefs.laserBlink)}
              manualShapeType={manualShapeType}
              polygonConfig={polygonConfig}
              shapeFillColor="transparent"
              shapeFillPattern={shapeFillPattern}
              snapToGrid={snapToGrid}
              theme={prefs.theme}
              selectedRefs={selectedRefs}
              onSelectionChange={setSelectedRefs}
              onCommitContent={handleCommitContent}
              onPreviewContent={handlePreviewContent}
              onDropImageFiles={insertImagesAt}
              onNotify={notify}
              shapeConfig={shapeConfig}
              shapeDebugMode={false}
              debugOverlayData={null}
              onShapeConverted={handleShapeConverted}
            />

            {/* Contextual Floating Selection Bar anchored right on top of the selected shape/objects */}
            <SelectionBar
              selectedRefs={selectedRefs}
              selectionBounds={selectionBounds}
              viewport={viewport}
              selectedOpacity={selectedOpacity}
              selectedImage={selectedImage}
              selectedConvertedShape={selectedConvertedShape}
              onRestoreOriginalStroke={handleRestoreOriginalStroke}
              selectedSmoothedStroke={selectedSmoothedStroke}
              onRestoreRawInk={handleRestoreRawInk}
              onRecolor={(hex) => {
                const idSet = new Set(selectedRefs.map((r) => `${r.kind}:${r.id}`));
                const next: PageContentData = {
                  ...activeContent,
                  strokes: activeContent.strokes.map((s) => (idSet.has(`stroke:${s.id}`) ? { ...s, color: hex } : s)),
                  shapes: activeContent.shapes.map((s) =>
                    idSet.has(`shape:${s.id}`) ? { ...s, strokeColor: hex } : s
                  ),
                  textBoxes: activeContent.textBoxes.map((t) =>
                    idSet.has(`text:${t.id}`) ? { ...t, color: hex } : t
                  ),
                };
                handleCommitContent(next, 'Recolor Selection');
              }}
              onResizeStroke={(newSize) => {
                const idSet = new Set(selectedRefs.map((r) => `${r.kind}:${r.id}`));
                const next: PageContentData = {
                  ...activeContent,
                  strokes: activeContent.strokes.map((s) => (idSet.has(`stroke:${s.id}`) ? { ...s, size: newSize } : s)),
                  shapes: activeContent.shapes.map((s) =>
                    idSet.has(`shape:${s.id}`) ? { ...s, strokeWidth: newSize } : s
                  ),
                };
                handleCommitContent(next, 'Resize Stroke');
              }}
              onFillShape={(fill) => {
                const idSet = new Set(selectedRefs.map((r) => `${r.kind}:${r.id}`));
                const next: PageContentData = {
                  ...activeContent,
                  shapes: activeContent.shapes.map((s) =>
                    idSet.has(`shape:${s.id}`) ? { ...s, fillColor: fill } : s
                  ),
                };
                handleCommitContent(next, 'Fill Shape');
              }}
              onPatternShape={(pattern) => {
                const idSet = new Set(selectedRefs.map((r) => `${r.kind}:${r.id}`));
                const next: PageContentData = {
                  ...activeContent,
                  shapes: activeContent.shapes.map((s) =>
                    idSet.has(`shape:${s.id}`)
                      ? { ...s, fillPattern: pattern !== 'solid' ? pattern : undefined }
                      : s
                  ),
                };
                handleCommitContent(next, 'Shape Hatching');
              }}
              onChangeOpacity={(nextOpacity) => {
                const clamped = Math.max(0.1, Math.min(1, nextOpacity));
                const idSet = new Set(selectedRefs.map((r) => `${r.kind}:${r.id}`));
                const next: PageContentData = {
                  ...activeContent,
                  strokes: activeContent.strokes.map((s) =>
                    idSet.has(`stroke:${s.id}`) ? { ...s, opacity: clamped } : s
                  ),
                  shapes: activeContent.shapes.map((s) =>
                    idSet.has(`shape:${s.id}`) ? { ...s, opacity: clamped } : s
                  ),
                  images: activeContent.images.map((im) =>
                    idSet.has(`image:${im.id}`) ? { ...im, opacity: clamped } : im
                  ),
                };
                handleCommitContent(next, 'Change Opacity');
              }}
              onDuplicate={duplicateSelection}
              onRotate={(deg) => {
                const frame = getSelectionFrame(activeContent, selectedRefs);
                if (!frame) return;
                const next = rotateSelectedObjects(
                  activeContent,
                  selectedRefs,
                  frame.cx,
                  frame.cy,
                  (deg * Math.PI) / 180
                );
                handleCommitContent(next, 'Rotate Selection');
              }}
              onFlip={(axis) => {
                const next = flipSelectedObjects(activeContent, selectedRefs, axis);
                handleCommitContent(next, axis === 'horizontal' ? 'Flip Horizontal' : 'Flip Vertical');
              }}
              onGroup={groupSelection}
              onUngroup={ungroupSelection}
              onLayer={layerSelection}
              onUpdateImageCrop={(imageId, crop) => {
                const next: PageContentData = {
                  ...activeContent,
                  images: activeContent.images.map((im) => (im.id === imageId ? { ...im, crop } : im)),
                };
                handleCommitContent(next, 'Crop Image');
              }}
              onDelete={deleteSelection}
            />

            {/* BOARD TOOLBAR & SETTINGS CHROME (Current Radial Wheel OR New Bottom Dock) */}
            {prefs.boardLayout === 'current' ? (
              <RadialToolWheel
                activeTool={activeTool}
                penStrokeStyle={penStrokeStyle}
                activePresetId={activePresetId}
                penPresets={prefs.penPresets}
                color={color}
                size={size}
                toolWidths={toolWidths}
                opacity={opacity}
                smoothness={activeToolSmoothness}
                pencilTextured={pencilTextured}
                eraserSize={eraserSize}
                laserDurationMs={prefs.laserDurationMs}
                laserBlink={Boolean(prefs.laserBlink)}
                preferredEraserTool={prefs.preferredEraserTool}
                canUndo={activePageId ? historyRef.current.canUndo(activePageId) : false}
                canRedo={activePageId ? historyRef.current.canRedo(activePageId) : false}
                recentColors={prefs.recentColors}
                favoriteColors={prefs.favoriteColors}
                customColors={prefs.customColors}
                onSelectTool={handleSelectTool}
                onChangePenStrokeStyle={setPenStrokeStyle}
                onSelectPreset={handleSelectPreset}
                onChangeColor={handleChangeColor}
                onChangeSize={handleChangeSize}
                onChangeOpacity={handleChangeOpacity}
                onChangeSmoothness={handleChangeToolSmoothness}
                onChangeLaserDurationMs={(ms) => {
                  setPrefs((prev) => ({
                    ...prev,
                    laserDurationMs: Math.max(500, Math.min(5000, Math.round(ms))),
                  }));
                }}
                onChangeLaserBlink={(blink) => {
                  setPrefs((prev) => ({
                    ...prev,
                    laserBlink: blink,
                  }));
                }}
                onOpenDrawingSettings={() => setOpenModal('drawing')}
                onChangePencilTextured={setPencilTextured}
                onChangeEraserSize={setEraserSize}
                onToggleFavoriteColor={(hex) =>
                  setPrefs((prev) => {
                    const exists = prev.favoriteColors.some((c) => c.toUpperCase() === hex.toUpperCase());
                    return {
                      ...prev,
                      favoriteColors: exists
                        ? prev.favoriteColors.filter((c) => c.toUpperCase() !== hex.toUpperCase())
                        : [hex, ...prev.favoriteColors].slice(0, 16),
                    };
                  })
                }
                onAddCustomColor={(hex) =>
                  setPrefs((prev) => ({
                    ...prev,
                    customColors: [
                      hex,
                      ...prev.customColors.filter((c) => c.toUpperCase() !== hex.toUpperCase()),
                    ].slice(0, 16),
                  }))
                }
                onSavePreset={(name) => {
                  const tool = (['pen', 'pencil', 'fountain', 'brush', 'highlighter', 'laser'] as string[]).includes(
                    activeTool
                  )
                    ? (activeTool as PenPreset['tool'])
                    : 'pen';
                  const newPreset: PenPreset = {
                    id: makeId('preset'),
                    name,
                    tool,
                    color,
                    size,
                    opacity,
                    pressureSensitivity: prefs.drawing.pressureSensitivityEnabled ? 1 : 0,
                    textured: tool === 'pencil' ? pencilTextured : undefined,
                    pinned: true,
                  };
                  setPrefs((prev) => ({ ...prev, penPresets: [newPreset, ...prev.penPresets] }));
                  setActivePresetId(newPreset.id);
                  notify(`Saved preset "${name}"`);
                }}
                onUndo={handleUndo}
                onRedo={handleRedo}
              />
            ) : (
              <ModernBoardChrome
                activePage={activePage}
                activeTool={activeTool}
                penStrokeStyle={penStrokeStyle}
                color={color}
                size={size}
                opacity={opacity}
                smoothness={activeToolSmoothness}
                pencilTextured={pencilTextured}
                eraserSize={eraserSize}
                laserDurationMs={prefs.laserDurationMs}
                laserBlink={Boolean(prefs.laserBlink)}
                preferredEraserTool={prefs.preferredEraserTool}
                canUndo={activePageId ? historyRef.current.canUndo(activePageId) : false}
                canRedo={activePageId ? historyRef.current.canRedo(activePageId) : false}
                recentColors={prefs.recentColors}
                favoriteColors={prefs.favoriteColors}
                zoom={viewport.scale}
                zoomLocked={zoomLocked}
                theme={prefs.theme}
                manualShapeType={manualShapeType}
                polygonConfig={polygonConfig}
                shapeFillPattern={shapeFillPattern}
                snapToGrid={snapToGrid}
                hasUpdateAvailable={updateStatus === 'update-available'}
                updateVersionLabel={updateResult?.latest?.version}
                onTogglePagesDrawer={() => setPagesDrawerOpen((v) => !v)}
                onSelectTool={handleSelectTool}
                onChangePenStrokeStyle={setPenStrokeStyle}
                onChangeColor={handleChangeColor}
                onChangeSize={handleChangeSize}
                onChangeOpacity={handleChangeOpacity}
                onChangeSmoothness={handleChangeToolSmoothness}
                onChangeLaserDurationMs={(ms) => {
                  setPrefs((prev) => ({
                    ...prev,
                    laserDurationMs: Math.max(500, Math.min(5000, Math.round(ms))),
                  }));
                }}
                onChangeLaserBlink={(blink) => {
                  setPrefs((prev) => ({
                    ...prev,
                    laserBlink: blink,
                  }));
                }}
                onChangePencilTextured={setPencilTextured}
                onChangeEraserSize={setEraserSize}
                onToggleFavoriteColor={(hex) =>
                  setPrefs((prev) => {
                    const exists = prev.favoriteColors.some((c) => c.toUpperCase() === hex.toUpperCase());
                    return {
                      ...prev,
                      favoriteColors: exists
                        ? prev.favoriteColors.filter((c) => c.toUpperCase() !== hex.toUpperCase())
                        : [hex, ...prev.favoriteColors].slice(0, 16),
                    };
                  })
                }
                onUpdatePaper={handleUpdatePaper}
                onToggleSnapToGrid={() => {
                  setSnapToGrid((prev) => {
                    const next = !prev;
                    try {
                      localStorage.setItem('wboard_snap_to_grid', String(next));
                    } catch {
                      // ignore storage errors
                    }
                    notify(next ? 'Snap to Grid enabled' : 'Snap to Grid off');
                    return next;
                  });
                }}
                onSelectManualShape={(shape) => {
                  setManualShapeType(shape);
                  handleSelectTool('shape');
                }}
                onUpdatePolygonConfig={(next) => {
                  setPolygonConfig(next);
                  setManualShapeType('polygon');
                  handleSelectTool('shape');
                }}
                onChangeShapeFillPattern={setShapeFillPattern}
                onTriggerImageUpload={() => fileInputRef.current?.click()}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onSelectZoom={(nextScale) => {
                  if (zoomLocked) {
                    notify('Zoom is locked');
                    return;
                  }
                  const clamped = Math.max(0.15, Math.min(5, nextScale));
                  setViewport((vp) => {
                    const cx = window.innerWidth / 2;
                    const cy = Math.max(200, window.innerHeight / 2);
                    const worldX = (cx - vp.x) / vp.scale;
                    const worldY = (cy - vp.y) / vp.scale;
                    return {
                      scale: clamped,
                      x: cx - worldX * clamped,
                      y: cy - worldY * clamped,
                    };
                  });
                }}
                onZoomReset={() => {
                  if (zoomLocked) {
                    notify('Zoom is locked');
                    return;
                  }
                  setViewport((vp) => {
                    const cx = window.innerWidth / 2;
                    const cy = Math.max(200, window.innerHeight / 2);
                    const worldX = (cx - vp.x) / vp.scale;
                    const worldY = (cy - vp.y) / vp.scale;
                    return {
                      scale: 1,
                      x: cx - worldX,
                      y: cy - worldY,
                    };
                  });
                }}
                onToggleZoomLock={() => {
                  setZoomLocked((prev) => {
                    const next = !prev;
                    notify(next ? 'Page zoom locked' : 'Page zoom unlocked');
                    return next;
                  });
                }}
                onFitToContent={fitToContent}
                onOpenExport={() => setOpenModal('export')}
                onOpenDrawingSettings={() => setOpenModal('drawing')}
                onOpenShortcuts={() => setOpenModal('shortcuts')}
                onToggleFullscreen={handleToggleFullscreen}
                onOpenUpdates={handleOpenUpdatesFromSettings}
              />
            )}
          </>
        )}

        {/* Quiet transient feedback toast */}
        {toast && (
          <div
            className={`pointer-events-none absolute ${
              prefs.boardLayout === 'new' ? 'bottom-20' : 'bottom-4'
            } left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-lg bg-th-accent text-th-accent-fg text-xs font-medium border border-th-border shadow-xl`}
          >
            {toast}
          </div>
        )}
      </main>

      {/* HAMBURGER SLIDE-OVER DRAWER FOR HOME, NOTEBOOKS, SECTIONS & PAGES */}
      <Sidebar
        open={pagesDrawerOpen}
        onClose={() => setPagesDrawerOpen(false)}
        onGoHome={handleGoHome}
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        notebooks={notebooks}
        activeNotebookId={activeNotebookId}
        sections={sections}
        activeSectionId={activeSectionId}
        pages={nonDeletedPages}
        activePageId={activePageId}
        onSelectWorkspace={(wsId) => {
          setActiveWorkspaceId(wsId);
          const nb = notebooks.find((n) => n.workspaceId === wsId);
          setActiveNotebookId(nb?.id || '');
          const sec = sections.find((s) => s.notebookId === nb?.id);
          setActiveSectionId(sec?.id || '');
          const pg = nonDeletedPages.find((p) => p.sectionId === sec?.id);
          if (pg) void openNoteInEditor(pg.id);
          else setActivePageId('');
        }}
        onCreateWorkspace={handleCreateWorkspace}
        onRenameWorkspace={handleRenameWorkspace}
        onSelectNotebook={(nbId) => {
          setActiveNotebookId(nbId);
          const sec = sections.find((s) => s.notebookId === nbId);
          setActiveSectionId(sec?.id || '');
          const pg = nonDeletedPages.find((p) => p.sectionId === sec?.id);
          if (pg) void openNoteInEditor(pg.id);
          else setActivePageId('');
          setSelectedRefs([]);
        }}
        onCreateNotebook={handleCreateNotebook}
        onUpdateNotebook={(id, patch) => {
          setNotebooks((prev) =>
            prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n))
          );
        }}
        onDuplicateNotebook={handleDuplicateNotebook}
        onDeleteNotebook={handleDeleteNotebook}
        onSelectSection={(secId) => {
          setActiveSectionId(secId);
          const pg = nonDeletedPages.find((p) => p.sectionId === secId);
          if (pg) void openNoteInEditor(pg.id);
          else setActivePageId('');
          setSelectedRefs([]);
        }}
        onCreateSection={handleCreateSection}
        onUpdateSection={(id, patch) => {
          setSections((prev) =>
            prev.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: Date.now() } : s))
          );
        }}
        onReorderSection={(id, dir) => {
          const list = sections
            .filter((s) => s.notebookId === activeNotebookId)
            .sort((a, b) => a.order - b.order);
          const idx = list.findIndex((s) => s.id === id);
          const target = idx + dir;
          if (idx < 0 || target < 0 || target >= list.length) return;
          const a = { ...list[idx], order: list[target].order, updatedAt: Date.now() };
          const b = { ...list[target], order: list[idx].order, updatedAt: Date.now() };
          setSections((prev) => prev.map((s) => (s.id === a.id ? a : s.id === b.id ? b : s)));
        }}
        onDeleteSection={(id) => {
          const sec = sections.find((s) => s.id === id);
          if (!sec) return;
          setConfirmState({
            title: 'Delete Section',
            message: `Delete section "${sec.name}" and all pages inside it?`,
            onConfirm: () => {
              const secPages = pages.filter((p) => p.sectionId === id);
              setSections((prev) => prev.filter((s) => s.id !== id));
              setPages((prev) => prev.filter((p) => p.sectionId !== id));
              secPages.forEach((p) => deletePageContentLocal(p.id));
              if (activeSectionId === id) {
                const nextSec = sections.find((s) => s.notebookId === sec.notebookId && s.id !== id);
                setActiveSectionId(nextSec?.id || '');
                const nextPg = pages.find((p) => p.sectionId === nextSec?.id);
                setActivePageId(nextPg?.id || '');
              }
              setConfirmState(null);
            },
          });
        }}
        onSelectPage={(id) => {
          void openNoteInEditor(id);
        }}
        onCreatePage={handleCreatePage}
        onRenamePage={(id, title) => {
          setPages((prev) => prev.map((p) => (p.id === id ? { ...p, title, updatedAt: Date.now() } : p)));
        }}
        onDuplicatePage={handleDuplicatePage}
        onReorderPage={(id, dir) => {
          const targetPg = pages.find((p) => p.id === id);
          if (!targetPg) return;
          const siblings = pages
            .filter(
              (p) =>
                !p.deletedAt &&
                p.sectionId === targetPg.sectionId &&
                (p.parentPageId || '') === (targetPg.parentPageId || '')
            )
            .sort((a, b) => a.order - b.order);
          const idx = siblings.findIndex((p) => p.id === id);
          const swapIdx = idx + dir;
          if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;
          const a = { ...siblings[idx], order: siblings[swapIdx].order, updatedAt: Date.now() };
          const b = { ...siblings[swapIdx], order: siblings[idx].order, updatedAt: Date.now() };
          setPages((prev) => prev.map((p) => (p.id === a.id ? a : p.id === b.id ? b : p)));
        }}
        onDeletePage={handleDeletePage}
      />

      {/* MODALS */}
      {openModal === 'search' && (
        <GlobalSearchModal
          notebooks={notebooks}
          sections={sections}
          pages={nonDeletedPages}
          contentsCache={contentsCache}
          onJumpToPage={(nbId, secId, pgId) => {
            const nb = notebooks.find((n) => n.id === nbId);
            if (nb) setActiveWorkspaceId(nb.workspaceId);
            setActiveNotebookId(nbId);
            setActiveSectionId(secId);
            void openNoteInEditor(pgId);
          }}
          onClose={() => setOpenModal(null)}
        />
      )}

      {openModal === 'export' && (
        <ExportImportModal
          busyAction={busyExport}
          onExportPagePNG={async () => {
            if (!activePage) return;
            setBusyExport('png');
            try {
              await exportPageAsPNG(activePage, activeContent, prefs.theme);
              notify('Exported PNG');
            } finally {
              setBusyExport(null);
            }
          }}
          onExportPagePDF={async () => {
            if (!activePage) return;
            setBusyExport('pdf-page');
            try {
              await exportPageAsPDF(activePage, activeContent, prefs.theme);
              notify('Exported PDF');
            } finally {
              setBusyExport(null);
            }
          }}
          onExportNotebookPDF={async () => {
            if (!activeNotebook) return;
            setBusyExport('pdf-nb');
            try {
              const nbPages = pages.filter((p) => p.notebookId === activeNotebook.id);
              await exportNotebookAsPDF(
                activeNotebook,
                nbPages,
                async (pid) =>
                  contentsCache[pid] ||
                  (await loadPageContentLocal(pid)) || {
                    pageId: pid,
                    strokes: [],
                    shapes: [],
                    textBoxes: [],
                    images: [],
                  },
                prefs.theme
              );
              notify(`Exported "${activeNotebook.name}" PDF`);
            } finally {
              setBusyExport(null);
            }
          }}
          onExportBackup={async () => {
            if (!activeNotebook) return;
            const nbSecs = sections.filter((s) => s.notebookId === activeNotebook.id);
            const nbPages = pages.filter((p) => p.notebookId === activeNotebook.id);
            const allContents: Record<string, PageContentData> = {};
            for (const p of nbPages) {
              allContents[p.id] =
                contentsCache[p.id] ||
                (await loadPageContentLocal(p.id)) || {
                  pageId: p.id,
                  strokes: [],
                  shapes: [],
                  textBoxes: [],
                  images: [],
                };
            }
            exportNotebookBackup(activeNotebook, nbSecs, nbPages, allContents);
            notify('Downloaded backup');
          }}
          onImportBackup={handleRestoreBackup}
          onImportPdfBackground={handleImportPdfBackground}
          onImportImage={(file) => {
            const wx = (-viewport.x + 200) / viewport.scale;
            const wy = (-viewport.y + 140) / viewport.scale;
            insertImagesAt([file], wx, wy);
          }}
          onClose={() => setOpenModal(null)}
        />
      )}

      <AnimatePresence>
        {openModal === 'drawing' && (
          <DrawingSettingsModal
            key="drawing-settings-drawer"
            settings={prefs.drawing}
            activePage={activePage}
            theme={prefs.theme}
            boardLayout={prefs.boardLayout}
            onSelectTheme={handleSelectTheme}
            onChangeBoardLayout={(boardLayout) =>
              setPrefs((prev) => {
                const next: AppPreferences = { ...prev, boardLayout, updatedAt: Date.now() };
                persistSettingsLocal(next, true);
                return next;
              })
            }
            onUpdatePaper={handleUpdatePaper}
            onChange={handleUpdateDrawingSettings}
            onRestoreDefaults={() => {
              userCustomizedToolColorsRef.current.clear();
              const resetColors = buildDefaultToolColors(
                DEFAULT_DRAWING_SETTINGS.defaultPenColor,
                prefs.penPresets
              );
              toolColorsRef.current = resetColors;
              setColor(resetColors[activeToolRef.current] ?? DEFAULT_DRAWING_SETTINGS.defaultPenColor);
              const resetWidths = buildDefaultToolWidths(
                DEFAULT_DRAWING_SETTINGS.defaultPenSize,
                prefs.penPresets
              );
              setToolWidths(resetWidths);
              toolWidthsRef.current = resetWidths;
              if (activeWorkspaceId) {
                workspaceToolWidthsRef.current[activeWorkspaceId] = resetWidths;
              }
              setSize(resetWidths[activeToolRef.current] ?? DEFAULT_DRAWING_SETTINGS.defaultPenSize);
              setOpacity(DEFAULT_DRAWING_SETTINGS.defaultPenOpacity);
              notify('Restored default drawing settings');
            }}
            onSaveLocalBackup={async () => {
              const snap = await createLocalBackupOnDisk();
              if (snap) {
                notify(`Saved local snapshot (${snap.filename})`);
              } else {
                notify('Saved locally in browser storage');
              }
            }}
            onClose={() => setOpenModal(null)}
          />
        )}
      </AnimatePresence>

      {openModal === 'shortcuts' && (
        <ShortcutsModal
          shortcuts={prefs.shortcuts}
          onChangeShortcuts={(shortcuts) => setPrefs((prev) => ({ ...prev, shortcuts }))}
          onClose={() => setOpenModal(null)}
        />
      )}

      {updateModalMode && (
        <UpdateModal
          mode={updateModalMode}
          status={updateStatus}
          currentVersion={currentAppVersion}
          result={updateResult}
          installing={updateInstalling}
          progress={updateProgress}
          installError={updateInstallError}
          onRefresh={() => void runUpdateCheck(true)}
          onUpdateNow={() => void handleInstallAvailableUpdate()}
          onCancel={handleDismissUpdateModal}
        />
      )}

      {confirmState && (
        <ConfirmModal
          title={confirmState.title}
          message={confirmState.message}
          onConfirm={confirmState.onConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}
