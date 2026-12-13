export type ThemeMode = 'dark' | 'light' | 'midnight' | 'coastal' | 'astrox' | 'sunbeam';
export type BoardLayoutStyle = 'current' | 'new';

export type PenToolType = 'pen' | 'pencil' | 'fountain' | 'brush' | 'highlighter' | 'laser';
export type EraserToolType = 'stroke-eraser' | 'partial-eraser';
export type CanvasToolType =
  | PenToolType
  | EraserToolType
  | 'lasso'
  | 'select'
  | 'text'
  | 'shape'
  | 'image'
  | 'pan';

export type ShapeType =
  | 'line'
  | 'arrow'
  | 'rectangle'
  | 'square'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'polygon'
  | 'flowchart-process'
  | 'flowchart-decision'
  | 'flowchart-terminator'
  | 'flowchart-io';

export type PageMode = 'infinite' | 'fixed';
export type PageSize = 'A4' | 'A3' | '720p' | '1080p' | 'Letter' | 'custom';
export type PageOrientation = 'portrait' | 'landscape';
export type PaperStyle =
  | 'blank'
  | 'ruled'
  | 'dot'
  | 'grid'
  | 'graph'
  | 'isometric'
  | 'cornell'
  | 'music';
export type PageTemplateId = 'none' | 'cornell' | 'planner' | 'storyboard' | 'isometric';

export type PressureCurvePreset = 'soft' | 'balanced' | 'firm';
export type RenderingMode = 'auto' | 'software-fallback';

export interface DrawingSettings {
  smoothness: number; // 0..100 (0 = raw, 1-99 = adaptive stabilized, 100 = straight line)
  toolSmoothness?: Record<string, number>; // Independent 0..100 smoothness per drawing tool (pen, pencil, laser, brush, highlighter, fountain)
  pressureSensitivityEnabled: boolean; // ON/OFF toggle
  pressureCurve: PressureCurvePreset;
  defaultPenSize: number;
  defaultPenColor: string;
  defaultPenOpacity: number;
  renderingMode: RenderingMode;
}

export interface StrokePoint {
  x: number;
  y: number;
  p: number; // real hardware pressure 0..1 (0.5 constant when pressure disabled or non-pressure device)
  tx: number; // tiltX -90..90
  ty: number; // tiltY -90..90
  t: number; // timestamp ms
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type PenStrokeStyle = 'solid' | 'dotted' | 'dashed';
export type ShapeFillPattern = 'solid' | 'hatch' | 'cross-hatch';

export interface StrokeObject {
  id: string;
  tool: Exclude<PenToolType, 'laser'>;
  strokeStyle?: PenStrokeStyle;
  color: string;
  size: number;
  opacity: number;
  pressureSensitivity: number; // 0 when pressure OFF, >0 when pressure ON
  pressureEnabled?: boolean;
  pressureCurve?: PressureCurvePreset;
  smoothness?: number; // 0..100 applied to produce `points`
  textured?: boolean;
  points: StrokePoint[]; // stabilized rendering points
  rawPoints?: StrokePoint[]; // untouched original raw stylus points
  bounds: BoundingBox;
  zIndex: number;
  groupId?: string;
}

export interface PolygonConfig {
  sides: number; // 3..24
  regular: boolean; // lock width === height for equal side lengths
  angleDeg: number; // starting rotation angle in degrees (0..360)
}

export interface ShapeObject {
  id: string;
  shapeType: ShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number; // radians
  flipX?: boolean;
  flipY?: boolean;
  points?: Array<{ x: number; y: number }>; // for line, arrow, polygon
  sides?: number; // number of sides for custom n-gon polygons (3..32)
  strokeColor: string;
  strokeWidth: number;
  strokeStyle?: PenStrokeStyle;
  strokeTool?: Exclude<PenToolType, 'laser'>;
  textured?: boolean;
  fillColor: string; // 'transparent' or hex
  fillPattern?: ShapeFillPattern;
  opacity: number;
  zIndex: number;
  groupId?: string;
  originalStroke?: StrokeObject; // allows Undo/Restore of auto shape recognition
}

export interface TextBoxObject {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  htmlContent: string;
  plainText: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  backgroundColor: string;
  align: 'left' | 'center' | 'right';
  zIndex: number;
  groupId?: string;
}

export interface ImageCrop {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  w: number; // normalized 0..1
  h: number; // normalized 0..1
}

export interface ImageObject {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  assetUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  crop: ImageCrop;
  opacity: number;
  isPdfBackground?: boolean;
  zIndex: number;
  groupId?: string;
}

export interface PageContentData {
  pageId: string;
  strokes: StrokeObject[];
  shapes: ShapeObject[];
  textBoxes: TextBoxObject[];
  images: ImageObject[];
}

export interface Workspace {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
}

export interface Notebook {
  id: string;
  workspaceId: string;
  parentId?: string;
  ownerId: string;
  name: string;
  description?: string;
  color: string;
  icon: string;
  order: number;
  shareRole?: 'none' | 'viewer' | 'editor';
  createdAt: number;
  updatedAt: number;
}

export interface Section {
  id: string;
  notebookId: string;
  ownerId: string;
  name: string;
  color: string;
  icon: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface PageMeta {
  id: string;
  notebookId: string;
  sectionId: string;
  ownerId: string;
  parentPageId?: string;
  title: string;
  order: number;
  pageMode: PageMode;
  pageSize: PageSize;
  orientation: PageOrientation;
  customWidth?: number;
  customHeight?: number;
  paperStyle: PaperStyle;
  backgroundColor: string;
  templateId?: PageTemplateId;
  lastViewport?: ViewportTransform;
  lastOpenedAt?: number;
  deletedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface PenPreset {
  id: string;
  name: string;
  tool: PenToolType;
  color: string;
  size: number;
  opacity: number;
  pressureSensitivity: number;
  textured?: boolean;
  pinned?: boolean;
}

export type ToolbarPosition = 'bottom' | 'top' | 'left' | 'right';
export type ToolbarDensity = 'expanded' | 'compact';

export interface ToolbarConfig {
  position: ToolbarPosition;
  orientation: 'horizontal' | 'vertical';
  density: ToolbarDensity;
  visibleTools: CanvasToolType[];
}

export type ShortcutAction =
  | 'undo'
  | 'redo'
  | 'copy'
  | 'paste'
  | 'cut'
  | 'selectAll'
  | 'save'
  | 'toolPen'
  | 'toolPencil'
  | 'toolFountain'
  | 'toolBrush'
  | 'toolHighlighter'
  | 'toolLaser'
  | 'toolEraser'
  | 'toolPartialEraser'
  | 'toolLasso'
  | 'toolSelect'
  | 'toolText'
  | 'toolShape'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset'
  | 'deleteSelected'
  | 'escape'
  | 'search';

export type ShortcutMap = Record<ShortcutAction, string>;

export interface ViewportTransform {
  x: number;
  y: number;
  scale: number;
}

export interface LaserTrail {
  id: string;
  color: string;
  size: number;
  blink?: boolean;
  smoothness?: number;
  points: Array<{ x: number; y: number; t: number }>;
}

export type SaveStatus = 'saved' | 'saving' | 'local' | 'error';

export interface AppPreferences {
  theme: ThemeMode;
  boardLayout: BoardLayoutStyle;
  updatedAt?: number;
  palmRejection: boolean;
  autoShapeRecognition: boolean;
  laserDurationMs: number;
  laserBlink?: boolean;
  preferredEraserTool: EraserToolType;
  drawing: DrawingSettings;
  recentColors: string[];
  favoriteColors: string[];
  customColors: string[];
  penPresets: PenPreset[];
  toolbar: ToolbarConfig;
  shortcuts: ShortcutMap;
}

export interface SelectedObjectRef {
  kind: 'stroke' | 'shape' | 'text' | 'image';
  id: string;
}

export interface NotebookBackupArchive {
  version: 1;
  exportedAt: number;
  notebook: Notebook;
  sections: Section[];
  pages: PageMeta[];
  contents: Record<string, PageContentData>;
}
