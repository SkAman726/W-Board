import type {
  AppPreferences,
  Notebook,
  PageContentData,
  PageMeta,
  PageOrientation,
  PageSize,
  PenPreset,
  Section,
  ShortcutMap,
  Workspace,
} from '../types';

export const PAGE_DIMENSIONS: Record<Exclude<PageSize, 'custom'>, { width: number; height: number }> = {
  A4: { width: 794, height: 1123 },
  A3: { width: 1123, height: 1587 },
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  Letter: { width: 816, height: 1056 },
};

export function getFixedPageSize(
  pageSize: PageSize,
  orientation: PageOrientation,
  customWidth?: number,
  customHeight?: number
): { width: number; height: number } {
  if (pageSize === 'custom') {
    return {
      width: Math.max(240, customWidth || 1280),
      height: Math.max(240, customHeight || 900),
    };
  }
  if (pageSize === '720p' || pageSize === '1080p') {
    return PAGE_DIMENSIONS[pageSize];
  }
  const base = PAGE_DIMENSIONS[pageSize];
  if (orientation === 'landscape') {
    return {
      width: Math.max(base.width, base.height),
      height: Math.min(base.width, base.height),
    };
  }
  return {
    width: Math.min(base.width, base.height),
    height: Math.max(base.width, base.height),
  };
}

export const COLOR_PALETTE_CATEGORIES: Array<{ name: string; colors: string[] }> = [
  {
    name: 'Studio Inks',
    colors: ['#F1F5F9', '#CBD5E1', '#64748B', '#1E293B', '#0F172A', '#3B82F6', '#60A5FA', '#2563EB'],
  },
  {
    name: 'Architectural',
    colors: ['#06B6D4', '#14B8A6', '#10B981', '#F59E0B', '#F97316', '#EF4444', '#EC4899', '#8B5CF6'],
  },
  {
    name: 'Highlighters',
    colors: ['#FDE047', '#BEF264', '#67E8F9', '#F9A8D4', '#FDBA74', '#C4B5FD', '#93C5FD', '#86EFAC'],
  },
  {
    name: 'Paper Tones',
    colors: ['#141918', '#1A221F', '#1E3B2F', '#242F2B', '#F5F0E6', '#FFFFFF', '#ECE5D5', '#E8ECE6'],
  },
];

export const NOTEBOOK_COLORS = [
  '#7F8C6A',
  '#C8B48A',
  '#1E3B2F',
  '#5A7D7C',
  '#B5836B',
  '#8C7A6B',
  '#64748B',
  '#3B82F6',
];

export const NOTEBOOK_ICONS = ['📓', '📐', '💡', '🧪', '🎨', '📚', '🧠', '⚡', '🗺️', '📝', '🏗️', '🎯'];

export const FONT_FAMILIES = [
  { label: 'Neue Machina', value: '"PP Neue Machina", "Neue Machina", "Syne", sans-serif' },
  { label: 'Nunito Sans', value: '"Nunito Sans", sans-serif' },
  { label: 'DM Sans', value: '"DM Sans", sans-serif' },
  { label: 'Plus Jakarta Sans', value: '"Plus Jakarta Sans", sans-serif' },
  { label: 'Lora Serif', value: '"Lora", serif' },
  { label: 'JetBrains Mono', value: '"JetBrains Mono", monospace' },
  { label: 'Georgia', value: 'Georgia, serif' },
];

export const DEFAULT_PEN_PRESETS: PenPreset[] = [
  {
    id: 'preset-fineliner',
    name: 'Studio Fineliner',
    tool: 'pen',
    color: '#F5F0E6',
    size: 4.5,
    opacity: 1,
    pressureSensitivity: 0.72,
    pinned: true,
  },
  {
    id: 'preset-cobalt',
    name: 'Amber Note Ink',
    tool: 'pen',
    color: '#FB923C',
    size: 4,
    opacity: 1,
    pressureSensitivity: 0.65,
    pinned: true,
  },
  {
    id: 'preset-graphite',
    name: '2B Graphite Pencil',
    tool: 'pencil',
    color: '#CBD5E1',
    size: 4.5,
    opacity: 0.85,
    pressureSensitivity: 0.85,
    textured: true,
    pinned: true,
  },
  {
    id: 'preset-fountain',
    name: 'Calligraphy Nib',
    tool: 'fountain',
    color: '#38BDF8',
    size: 5,
    opacity: 1,
    pressureSensitivity: 0.9,
    pinned: true,
  },
  {
    id: 'preset-brush',
    name: 'Expressive Brush',
    tool: 'brush',
    color: '#F97316',
    size: 10,
    opacity: 0.92,
    pressureSensitivity: 0.95,
    pinned: false,
  },
  {
    id: 'preset-highlighter-yellow',
    name: 'Amber Highlight',
    tool: 'highlighter',
    color: '#FDE047',
    size: 22,
    opacity: 0.36,
    pressureSensitivity: 0.15,
    pinned: true,
  },
];

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Shift+Z',
  copy: 'Ctrl+C',
  paste: 'Ctrl+V',
  cut: 'Ctrl+X',
  selectAll: 'Ctrl+A',
  save: 'Ctrl+S',
  toolPen: 'P',
  toolPencil: 'B',
  toolFountain: 'F',
  toolBrush: 'M',
  toolHighlighter: 'H',
  toolLaser: 'L',
  toolEraser: 'E',
  toolPartialEraser: 'Shift+E',
  toolLasso: 'Q',
  toolSelect: 'S',
  toolText: 'T',
  toolShape: 'R',
  zoomIn: '=',
  zoomOut: '-',
  zoomReset: '0',
  deleteSelected: 'Delete',
  escape: 'Escape',
  search: 'Ctrl+K',
};

export const DEFAULT_TOOL_SMOOTHNESS: Record<string, number> = {
  pen: 15,
  pencil: 8,
  laser: 25,
  fountain: 12,
  brush: 18,
  highlighter: 20,
};

export const DEFAULT_DRAWING_SETTINGS = {
  smoothness: 15,
  toolSmoothness: { ...DEFAULT_TOOL_SMOOTHNESS },
  pressureSensitivityEnabled: true,
  pressureCurve: 'balanced' as const,
  defaultPenSize: 4.5,
  defaultPenColor: '#F5F0E6',
  defaultPenOpacity: 1,
  renderingMode: 'auto' as const,
};

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'dark',
  boardLayout: 'new',
  palmRejection: true,
  autoShapeRecognition: true,
  laserDurationMs: 1650,
  laserBlink: false,
  preferredEraserTool: 'stroke-eraser',
  drawing: DEFAULT_DRAWING_SETTINGS,
  recentColors: ['#F5F0E6', '#C8B48A', '#7F8C6A', '#FB923C', '#38BDF8', '#FDE047'],
  favoriteColors: ['#F5F0E6', '#C8B48A', '#7F8C6A', '#FB923C', '#38BDF8'],
  customColors: ['#C8B48A', '#7F8C6A'],
  penPresets: DEFAULT_PEN_PRESETS,
  toolbar: {
    position: 'bottom',
    orientation: 'horizontal',
    density: 'expanded',
    visibleTools: [
      'pen',
      'pencil',
      'laser',
      'brush',
      'highlighter',
      'stroke-eraser',
      'partial-eraser',
      'lasso',
      'select',
      'shape',
      'text',
      'image',
      'pan',
    ],
  },
  shortcuts: DEFAULT_SHORTCUTS,
};

export function createStarterData(ownerId: string): {
  workspaces: Workspace[];
  notebooks: Notebook[];
  sections: Section[];
  pages: PageMeta[];
  contents: Record<string, PageContentData>;
} {
  const now = Date.now();
  const wsId = 'ws-studio-default';
  const nbId = 'nb-skribble-notes';
  const sec1Id = 'sec-sketchpad';
  const page1Id = 'page-drawing-1';
  const page2Id = 'page-notes-2';

  const workspaces: Workspace[] = [
    {
      id: wsId,
      name: 'Personal Studio',
      ownerId,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const notebooks: Notebook[] = [
    {
      id: nbId,
      workspaceId: wsId,
      ownerId,
      name: 'W Board Notes',
      color: '#7F8C6A',
      icon: '📓',
      order: 0,
      shareRole: 'none',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const sections: Section[] = [
    {
      id: sec1Id,
      notebookId: nbId,
      ownerId,
      name: 'Sketchpads',
      color: '#7F8C6A',
      icon: '📐',
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const pages: PageMeta[] = [
    {
      id: page1Id,
      notebookId: nbId,
      sectionId: sec1Id,
      ownerId,
      title: 'Page 1',
      order: 0,
      pageMode: 'infinite',
      pageSize: 'A4',
      orientation: 'portrait',
      paperStyle: 'blank',
      backgroundColor: '#1A221F',
      templateId: 'none',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: page2Id,
      notebookId: nbId,
      sectionId: sec1Id,
      ownerId,
      title: 'Page 2',
      order: 1,
      pageMode: 'infinite',
      pageSize: 'A4',
      orientation: 'portrait',
      paperStyle: 'blank',
      backgroundColor: '#1A221F',
      templateId: 'none',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const contents: Record<string, PageContentData> = {
    [page1Id]: {
      pageId: page1Id,
      strokes: [],
      shapes: [],
      textBoxes: [],
      images: [],
    },
    [page2Id]: {
      pageId: page2Id,
      strokes: [],
      shapes: [],
      textBoxes: [],
      images: [],
    },
  };

  return { workspaces, notebooks, sections, pages, contents };
}
