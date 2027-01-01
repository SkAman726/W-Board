import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CanvasToolType,
  LaserTrail,
  PageContentData,
  PageMeta,
  PenStrokeStyle,
  PolygonConfig,
  PressureCurvePreset,
  RenderingMode,
  SelectedObjectRef,
  ShapeFillPattern,
  ShapeObject,
  ShapeType,
  StrokeObject,
  StrokePoint,
  TextBoxObject,
  ThemeMode,
  ViewportTransform,
} from '../types';
import {
  computeStrokeBounds,
  drawLaserTrail,
  drawPaperBackground,
  drawShape,
  drawStroke,
  getPaperGridStep,
  isLightColor,
  renderCommittedPage,
} from '../engine/inkRenderer';
import {
  analyzeStrokeShape,
  type ShapeClassificationDebug,
  type ShapeRecognitionConfig,
} from '../engine/shapeRecognition';
import {
  expandGroupSelection,
  getMaxZIndex,
  getSelectionFrame,
  hitTestTopObject,
  rotatePoint2D,
  rotateSelectedObjects,
  scaleOrientedObject,
  scaleSelectedObjects,
  selectObjectsInPolygon,
  type SelectionFrame,
  shapeIntersectsCircle,
  SpatialGridIndex,
  splitShapeByEraser,
  splitStrokeByEraser,
  strokeIntersectsCircle,
  translateSelectedObjects,
} from '../engine/spatialIndex';
import { RealtimeStrokeStabilizer } from '../engine/strokeStabilizer';
import { createReusableBuffer } from '../engine/gpuCapabilities';
import { TextBoxOverlay } from './TextBoxOverlay';

interface CanvasWorkspaceProps {
  page: PageMeta;
  content: PageContentData;
  viewport: ViewportTransform;
  zoomLocked: boolean;
  onViewportChange: (next: ViewportTransform) => void;
  activeTool: CanvasToolType;
  penStrokeStyle: PenStrokeStyle;
  color: string;
  size: number;
  opacity: number;
  smoothness: number;
  pressureSensitivityEnabled: boolean;
  pressureCurve: PressureCurvePreset;
  renderingMode: RenderingMode;
  pencilTextured: boolean;
  eraserSize: number;
  preferredEraserTool: 'stroke-eraser' | 'partial-eraser';
  laserDurationMs: number;
  laserBlink: boolean;
  manualShapeType: ShapeType;
  polygonConfig: PolygonConfig;
  shapeFillColor: string;
  shapeFillPattern: ShapeFillPattern;
  snapToGrid: boolean;
  theme: ThemeMode;
  selectedRefs: SelectedObjectRef[];
  onSelectionChange: (refs: SelectedObjectRef[]) => void;
  onCommitContent: (
    nextContent: PageContentData,
    label: string,
    extraPreviousState?: PageContentData
  ) => void;
  onPreviewContent: (nextContent: PageContentData) => void;
  onDropImageFiles: (files: File[], worldX: number, worldY: number) => void;
  onNotify: (msg: string) => void;
  shapeConfig: ShapeRecognitionConfig;
  shapeDebugMode: boolean;
  debugOverlayData?: ShapeClassificationDebug | null;
  onShapeAnalysis?: (debug: ShapeClassificationDebug) => void;
  onShapeConverted?: (shape: ShapeObject, debug: ShapeClassificationDebug) => void;
}

type HandleType = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w' | 'rotate';

// W3C Ink API (Windows Ink hardware-accelerated delegated ink trail on Edge / Chromium)
interface DelegatedInkTrailPresenterLike {
  updateInkTrailStartPoint: (evt: PointerEvent, style: { color: string; diameter: number }) => void;
}
interface NavigatorInkLike {
  requestPresenter?: (param?: { presentationArea?: Element | null }) => Promise<DelegatedInkTrailPresenterLike>;
}

function snapCoord(value: number, step: number): number {
  return step > 0 ? Math.round(value / step) * step : value;
}

function snapShapeToGrid(shape: ShapeObject, paperStyle: PageMeta['paperStyle']): ShapeObject {
  const grid = getPaperGridStep(paperStyle);
  if (!grid) return shape;

  if ((shape.shapeType === 'line' || shape.shapeType === 'arrow') && shape.points && shape.points.length >= 2) {
    const snappedPts = shape.points.map((p) => ({
      x: snapCoord(p.x, grid.stepX),
      y: snapCoord(p.y, grid.stepY),
    }));
    const minX = Math.min(...snappedPts.map((p) => p.x));
    const maxX = Math.max(...snappedPts.map((p) => p.x));
    const minY = Math.min(...snappedPts.map((p) => p.y));
    const maxY = Math.max(...snappedPts.map((p) => p.y));
    return {
      ...shape,
      points: snappedPts,
      x: minX,
      y: minY,
      width: Math.max(2, maxX - minX),
      height: Math.max(2, maxY - minY),
    };
  }

  const nx = snapCoord(shape.x, grid.stepX);
  const ny = snapCoord(shape.y, grid.stepY);
  const nw =
    grid.stepX > 0
      ? Math.max(grid.stepX, Math.round(shape.width / grid.stepX) * grid.stepX)
      : shape.width;
  const nh =
    grid.stepY > 0
      ? Math.max(grid.stepY, Math.round(shape.height / grid.stepY) * grid.stepY)
      : shape.height;

  let nextPoints = shape.points;
  if (shape.points && shape.points.length > 0) {
    const sx = shape.width > 0 ? nw / shape.width : 1;
    const sy = shape.height > 0 ? nh / shape.height : 1;
    nextPoints = shape.points.map((p) => ({
      x: nx + (p.x - shape.x) * sx,
      y: ny + (p.y - shape.y) * sy,
    }));
  }

  return {
    ...shape,
    x: nx,
    y: ny,
    width: nw,
    height: nh,
    points: nextPoints,
  };
}

export const CanvasWorkspace: React.FC<CanvasWorkspaceProps> = React.memo(({
  page,
  content,
  viewport,
  zoomLocked,
  onViewportChange,
  activeTool,
  penStrokeStyle,
  color,
  size,
  opacity,
  smoothness,
  pressureSensitivityEnabled,
  pressureCurve,
  renderingMode,
  pencilTextured,
  eraserSize,
  preferredEraserTool,
  laserDurationMs,
  laserBlink,
  manualShapeType,
  polygonConfig,
  shapeFillColor,
  shapeFillPattern,
  snapToGrid,
  theme,
  selectedRefs,
  onSelectionChange,
  onCommitContent,
  onPreviewContent,
  onDropImageFiles,
  onNotify,
  shapeConfig,
  shapeDebugMode,
  debugOverlayData = null,
  onShapeAnalysis,
  onShapeConverted,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const lastCursorRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const highlighterBufferRef = useRef<{
    canvas: HTMLCanvasElement | OffscreenCanvas;
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  } | null>(null);
  const highlighterBufferModeRef = useRef<RenderingMode>(renderingMode);
  const activeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 1200, height: 800 });
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const editingTextIdRef = useRef<string | null>(null);
  editingTextIdRef.current = editingTextId;
  const [spacePressed, setSpacePressed] = useState(false);
  const [hoveredHandle, setHoveredHandle] = useState<HandleType | null>(null);
  const hoveredHandleRef = useRef<HandleType | null>(null);

  const lastTextDismissEventRef = useRef<PointerEvent | null>(null);
  const lastTextDismissTimeRef = useRef<number>(0);

  const stopEditingTextBox = useCallback(
    (dismissEvent?: PointerEvent) => {
      if (dismissEvent) {
        lastTextDismissEventRef.current = dismissEvent;
      }
      lastTextDismissTimeRef.current = performance.now();

      const prevId = editingTextIdRef.current;
      editingTextIdRef.current = null;
      setEditingTextId(null);
      if (!prevId) return;
      const box = contentRef.current.textBoxes.find((tb) => tb.id === prevId);
      if (box && !box.plainText.trim()) {
        const cleaned: PageContentData = {
          ...contentRef.current,
          textBoxes: contentRef.current.textBoxes.filter((tb) => tb.id !== prevId),
        };
        contentRef.current = cleaned;
        onCommitContent(cleaned, 'Remove Empty Text Box');
        onSelectionChange([]);
      } else if (activeTool !== 'select' && activeTool !== 'lasso') {
        onSelectionChange([]);
      }
    },
    [activeTool, onCommitContent, onSelectionChange]
  );

  // Immediately exit text editing and clear text-only selection when switching to Pen or any drawing/eraser tool
  useEffect(() => {
    if (activeTool === 'text' || activeTool === 'select' || activeTool === 'lasso') {
      return;
    }
    if (editingTextIdRef.current) {
      stopEditingTextBox();
    }
    if (
      selectedRefsRef.current.length > 0 &&
      selectedRefsRef.current.every((r) => r.kind === 'text')
    ) {
      onSelectionChange([]);
    }
  }, [activeTool, stopEditingTextBox, onSelectionChange]);

  const snapToGridRef = useRef(snapToGrid);
  snapToGridRef.current = snapToGrid;

  // Refs for zero-React-re-render active drawing & 60–120fps smooth viewport scrolling
  const spatialIndexRef = useRef(new SpatialGridIndex());
  const contentRef = useRef(content);
  contentRef.current = content;
  const pageRef = useRef(page);
  pageRef.current = page;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const renderingModeRef = useRef(renderingMode);
  renderingModeRef.current = renderingMode;
  const zoomLockedRef = useRef(zoomLocked);
  zoomLockedRef.current = zoomLocked;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const viewportRef = useRef<ViewportTransform>(viewport);
  const targetViewportRef = useRef<ViewportTransform>(viewport);
  const lastPropViewportRef = useRef<ViewportTransform>(viewport);
  const emittedViewportsRef = useRef<WeakSet<ViewportTransform>>(new WeakSet());
  const viewportRafRef = useRef<number>(0);
  const lastViewportFrameTimeRef = useRef<number>(0);
  const lastViewportSyncTimeRef = useRef<number>(0);
  const panRafRef = useRef<number>(0);

  // Sync external viewport changes (Zoom buttons, Fit, Reset, Page switch) without interrupting active wheel inertia
  if (viewport !== lastPropViewportRef.current) {
    lastPropViewportRef.current = viewport;
    if (!emittedViewportsRef.current.has(viewport)) {
      viewportRef.current = viewport;
      targetViewportRef.current = viewport;
      if (viewportRafRef.current !== 0) {
        cancelAnimationFrame(viewportRafRef.current);
        viewportRafRef.current = 0;
      }
    }
  }

  const selectedRefsRef = useRef(selectedRefs);
  selectedRefsRef.current = selectedRefs;
  const toolStyleRef = useRef({
    color,
    size,
    opacity,
    spacePressed,
    activeTool,
    eraserSize,
    laserDurationMs,
    laserBlink,
    smoothness,
    pressureSensitivityEnabled,
    pressureCurve,
  });
  toolStyleRef.current = {
    color,
    size,
    opacity,
    spacePressed,
    activeTool,
    eraserSize,
    laserDurationMs,
    laserBlink,
    smoothness,
    pressureSensitivityEnabled,
    pressureCurve,
  };
  const canvasSizeRef = useRef(canvasSize);
  canvasSizeRef.current = canvasSize;

  const shapeConfigRef = useRef(shapeConfig);
  shapeConfigRef.current = shapeConfig;
  const shapeDebugModeRef = useRef(shapeDebugMode);
  shapeDebugModeRef.current = shapeDebugMode;
  const debugOverlayRef = useRef<ShapeClassificationDebug | null>(debugOverlayData);
  debugOverlayRef.current = debugOverlayData;
  const onShapeAnalysisRef = useRef(onShapeAnalysis);
  onShapeAnalysisRef.current = onShapeAnalysis;
  const onShapeConvertedRef = useRef(onShapeConverted);
  onShapeConvertedRef.current = onShapeConverted;

  const activeStrokeRef = useRef<StrokeObject | null>(null);
  const stabilizerRef = useRef<RealtimeStrokeStabilizer | null>(null);
  const activeStrokeUsesPenPressureRef = useRef<boolean>(false);
  const predictedPointsRef = useRef<StrokePoint[]>([]);
  const snappedShapePreviewRef = useRef<ShapeObject | null>(null);
  const snappedDebugRef = useRef<ShapeClassificationDebug | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const manualShapeRef = useRef<{ startX: number; startY: number; shape: ShapeObject } | null>(null);
  const lassoPointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const laserTrailsRef = useRef<LaserTrail[]>([]);
  const activeLaserRef = useRef<LaserTrail | null>(null);
  const laserStabilizerRef = useRef<RealtimeStrokeStabilizer | null>(null);
  const cursorWorldRef = useRef<{ x: number; y: number } | null>(null);
  const lastInkScreenPosRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastPenTimeRef = useRef<number>(0);
  const inkPresenterRef = useRef<DelegatedInkTrailPresenterLike | null>(null);
  const bgCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const committedCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const activeCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const activeRafIdRef = useRef<number>(0);

  // Panning, Erasing, & Selection transform state refs
  const panStateRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const eraseSessionRef = useRef<{
    active: boolean;
    mode: 'stroke-eraser' | 'partial-eraser';
    initialContent: PageContentData;
    dirty: boolean;
    lastWorld: { x: number; y: number } | null;
  } | null>(null);
  const transformSessionRef = useRef<{
    handle: HandleType;
    startWorldX: number;
    startWorldY: number;
    initialContent: PageContentData;
    initialBounds: { minX: number; minY: number; maxX: number; maxY: number };
    initialFrame: SelectionFrame;
    lastAngle: number;
  } | null>(null);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const vp = viewportRef.current;
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - vp.x) / vp.scale,
      y: (clientY - rect.top - vp.y) / vp.scale,
    };
  }, []);

  // ResizeObserver for crisp HiDPI canvas sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, Math.floor(entry.contentRect.width));
        const h = Math.max(200, Math.floor(entry.contentRect.height));
        setCanvasSize({ width: w, height: h });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Spacebar temporary pan mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !editingTextId && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement)?.isContentEditable)) {
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [editingTextId]);

  // Rebuild spatial index whenever committed page content changes
  useEffect(() => {
    spatialIndexRef.current.rebuildFromPage(content);
  }, [content]);

  // Layer 1: Paper & Grid Background (native DPR for crisp, low-latency desktop rendering)
  const redrawBackground = useCallback(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const { width, height } = canvasSizeRef.current;
    const dpr = Math.min(2, Math.max(window.devicePixelRatio || 1, 1));
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      bgCtxRef.current = canvas.getContext('2d', { alpha: false });
    }
    if (!bgCtxRef.current || bgCtxRef.current.canvas !== canvas) {
      bgCtxRef.current = canvas.getContext('2d', { alpha: false });
    }
    const ctx = bgCtxRef.current;
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPaperBackground(ctx, pageRef.current, viewportRef.current, width, height, themeRef.current);
  }, []);

  useEffect(() => {
    redrawBackground();
  }, [redrawBackground, canvasSize, page, theme]);

  // Layer 2: Committed Objects (Images + Highlighters + Strokes + Shapes)
  const redrawCommitted = useCallback(() => {
    const canvas = committedCanvasRef.current;
    if (!canvas) return;
    const { width, height } = canvasSizeRef.current;
    const mode = renderingModeRef.current;
    const dpr = Math.min(2, Math.max(window.devicePixelRatio || 1, 1));
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    const resized = canvas.width !== targetW || canvas.height !== targetH;
    if (resized) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    if (!committedCtxRef.current || committedCtxRef.current.canvas !== canvas) {
      committedCtxRef.current = canvas.getContext('2d', { alpha: true });
    }
    const ctx = committedCtxRef.current;
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (resized) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
    }

    // Reuse OffscreenCanvas (hardware-friendly) or HTMLCanvasElement buffer across redraws
    if (!highlighterBufferRef.current || highlighterBufferModeRef.current !== mode) {
      highlighterBufferRef.current = createReusableBuffer(targetW, targetH, mode);
      highlighterBufferModeRef.current = mode;
    }
    const hiBuf = highlighterBufferRef.current;
    if (!hiBuf) return;
    if (hiBuf.canvas.width !== targetW || hiBuf.canvas.height !== targetH) {
      hiBuf.canvas.width = targetW;
      hiBuf.canvas.height = targetH;
    }
    const hiCtx = hiBuf.ctx;
    hiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    renderCommittedPage(
      ctx,
      hiCtx,
      contentRef.current,
      viewportRef.current,
      width,
      height,
      () => {
        redrawCommitted();
      },
      pageRef.current.backgroundColor
    );
  }, []);

  useEffect(() => {
    redrawCommitted();
  }, [redrawCommitted, canvasSize, renderingMode, content, page.backgroundColor]);

  // Initialize Windows Ink W3C Delegated Ink Trail presenter when supported (Edge / Chrome on Windows)
  useEffect(() => {
    const canvas = activeCanvasRef.current;
    const navInk = (navigator as Navigator & { ink?: NavigatorInkLike }).ink;
    if (!canvas || !navInk?.requestPresenter) return;

    let cancelled = false;
    navInk
      .requestPresenter({ presentationArea: canvas })
      .then((presenter) => {
        if (!cancelled) inkPresenterRef.current = presenter;
      })
      .catch(() => {
        // Fallback silently to standard 60-120fps low-latency canvas ink
      });

    return () => {
      cancelled = true;
      inkPresenterRef.current = null;
    };
  }, []);

  // Layer 3: Demand-driven rAF renderer (zero idle GPU/CPU drain; 60-120fps during active ink & fading laser trails)
  const renderActiveFrame = useCallback(() => {
    activeRafIdRef.current = 0;
    const canvas = activeCanvasRef.current;
    if (!canvas) return;

    const { width, height } = canvasSizeRef.current;
    const dpr = Math.min(2, Math.max(window.devicePixelRatio || 1, 1));
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    const resized = canvas.width !== targetW || canvas.height !== targetH;
    if (resized) {
      canvas.width = targetW;
      canvas.height = targetH;
      lastCursorRectRef.current = null;
    }
    if (!activeCtxRef.current || activeCtxRef.current.canvas !== canvas) {
      activeCtxRef.current =
        canvas.getContext('2d', { alpha: true }) || canvas.getContext('2d');
      if (activeCtxRef.current) {
        activeCtxRef.current.imageSmoothingEnabled = true;
        activeCtxRef.current.imageSmoothingQuality = 'medium';
      }
    }
    const ctx = activeCtxRef.current;
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const vp = viewportRef.current;
    const now = performance.now();
    const style = toolStyleRef.current;

    const isPureHoverFrame =
      !activeStrokeRef.current &&
      !snappedShapePreviewRef.current &&
      !manualShapeRef.current &&
      !activeLaserRef.current &&
      laserTrailsRef.current.length === 0 &&
      lassoPointsRef.current.length === 0 &&
      selectedRefsRef.current.length === 0 &&
      !(shapeDebugModeRef.current && debugOverlayRef.current);

    if (isPureHoverFrame && lastCursorRectRef.current && !resized) {
      const prevRect = lastCursorRectRef.current;
      ctx.clearRect(prevRect.x, prevRect.y, prevRect.w, prevRect.h);
      lastCursorRectRef.current = null;
    } else {
      ctx.clearRect(0, 0, width, height);
      lastCursorRectRef.current = null;
    }

    ctx.save();
    ctx.translate(vp.x, vp.y);
    ctx.scale(vp.scale, vp.scale);

    // 1. Local Active Stroke (with transient Windows Ink predicted tip) OR Snapped Shape Preview
    if (snappedShapePreviewRef.current) {
      drawShape(ctx, snappedShapePreviewRef.current, pageRef.current.backgroundColor);
      const sh = snappedShapePreviewRef.current;
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.25 / vp.scale;
      ctx.setLineDash([4 / vp.scale, 4 / vp.scale]);
      ctx.strokeRect(
        sh.x - 5 / vp.scale,
        sh.y - 5 / vp.scale,
        sh.width + 10 / vp.scale,
        sh.height + 10 / vp.scale
      );
      ctx.restore();
    } else if (activeStrokeRef.current) {
      const pred = predictedPointsRef.current;
      const strokeSmoothness = activeStrokeRef.current.smoothness ?? 0;
      if (
        pred.length > 0 &&
        activeStrokeRef.current.tool !== 'highlighter' &&
        strokeSmoothness > 0 &&
        strokeSmoothness < 100
      ) {
        drawStroke(ctx, {
          ...activeStrokeRef.current,
          points: [...activeStrokeRef.current.points, ...pred],
        });
      } else {
        drawStroke(ctx, activeStrokeRef.current);
      }
    }

    // 3. Manual Shape Drag Preview
    if (manualShapeRef.current) {
      drawShape(ctx, manualShapeRef.current.shape, pageRef.current.backgroundColor);
    }

    // 4. Ephemeral Laser Trails
    laserTrailsRef.current = laserTrailsRef.current.filter(
      (t) => t.points.length > 0 && now - t.points[t.points.length - 1].t < style.laserDurationMs
    );
    for (const trail of laserTrailsRef.current) {
      drawLaserTrail(ctx, trail, now, style.laserDurationMs, style.laserBlink);
    }
    if (activeLaserRef.current) {
      drawLaserTrail(ctx, activeLaserRef.current, now, style.laserDurationMs, style.laserBlink);
    }

    // 5. Active Lasso Polygon
    if (lassoPointsRef.current.length > 1) {
      const pts = lassoPointsRef.current;
      ctx.save();
      ctx.strokeStyle = '#3B82F6';
      ctx.fillStyle = 'rgba(59, 130, 246, 0.1)';
      ctx.lineWidth = 1.5 / vp.scale;
      ctx.setLineDash([5 / vp.scale, 4 / vp.scale]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 6. Selection Bounding Box & Interactive Resize / Rotate Handles
    // (Skip for text-only selections since TextBoxOverlay renders clean cursor / move-resize UI directly)
    const sel = selectedRefsRef.current;
    if (sel.length > 0 && !sel.every((r) => r.kind === 'text')) {
      const frame = getSelectionFrame(contentRef.current, sel);
      if (frame) {
        const pad = 6 / vp.scale;
        const bx = frame.x - pad;
        const by = frame.y - pad;
        const bw = frame.width + pad * 2;
        const bh = frame.height + pad * 2;

        ctx.save();
        if (frame.rotation) {
          ctx.translate(frame.cx, frame.cy);
          ctx.rotate(frame.rotation);
          ctx.translate(-frame.cx, -frame.cy);
        }
        ctx.strokeStyle = '#3B82F6';
        ctx.lineWidth = 1.5 / vp.scale;
        ctx.setLineDash([5 / vp.scale, 3 / vp.scale]);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.setLineDash([]);

        const hs = 9.5 / vp.scale;
        const handles = [
          { x: bx, y: by },
          { x: bx + bw, y: by },
          { x: bx, y: by + bh },
          { x: bx + bw, y: by + bh },
          { x: bx + bw / 2, y: by },
          { x: bx + bw / 2, y: by + bh },
          { x: bx, y: by + bh / 2 },
          { x: bx + bw, y: by + bh / 2 },
        ];
        for (const c of handles) {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 1.8 / vp.scale;
          ctx.fillRect(c.x - hs / 2, c.y - hs / 2, hs, hs);
          ctx.strokeRect(c.x - hs / 2, c.y - hs / 2, hs, hs);
        }

        const rotX = bx + bw / 2;
        const rotY = by - 24 / vp.scale;
        ctx.beginPath();
        ctx.moveTo(rotX, by - hs / 2);
        ctx.lineTo(rotX, rotY);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(rotX, rotY, 6 / vp.scale, 0, Math.PI * 2);
        ctx.fillStyle = '#3B82F6';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5 / vp.scale;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6b. Optional Shape Recognition Developer Debug Overlay
    const dbg = shapeDebugModeRef.current ? debugOverlayRef.current : null;
    if (dbg) {
      ctx.save();
      if (dbg.fittedSegments.length > 0) {
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 2 / vp.scale;
        ctx.setLineDash([6 / vp.scale, 4 / vp.scale]);
        for (const seg of dbg.fittedSegments) {
          ctx.beginPath();
          ctx.moveTo(seg.start.x, seg.start.y);
          ctx.lineTo(seg.end.x, seg.end.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      if (dbg.reconstructedQuad && dbg.reconstructedQuad.length === 4) {
        const q = dbg.reconstructedQuad;
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
        ctx.lineWidth = 1.6 / vp.scale;
        ctx.beginPath();
        ctx.moveTo(q[0].x, q[0].y);
        ctx.lineTo(q[1].x, q[1].y);
        ctx.lineTo(q[2].x, q[2].y);
        ctx.lineTo(q[3].x, q[3].y);
        ctx.closePath();
        ctx.stroke();
      }

      if (dbg.ellipseFit && (dbg.selectedShape === 'circle' || dbg.selectedShape === 'ellipse')) {
        const ef = dbg.ellipseFit;
        ctx.save();
        ctx.translate(ef.cx, ef.cy);
        ctx.rotate(ef.angle);
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.85)';
        ctx.lineWidth = 1.6 / vp.scale;
        ctx.setLineDash([4 / vp.scale, 4 / vp.scale]);
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(1, ef.rx), Math.max(1, ef.ry), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const r = 5 / vp.scale;
      ctx.font = `600 ${Math.max(9, 10 / vp.scale)}px ui-monospace, SFMono-Regular, monospace`;
      for (const c of dbg.detectedCorners) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.4 / vp.scale;
        ctx.stroke();

        const label = `${Math.round(c.interiorDeg)}°`;
        const lx = c.x + 7 / vp.scale;
        const ly = c.y - 6 / vp.scale;
        const tw = ctx.measureText(label).width;
        const padX = 3 / vp.scale;
        const boxH = 13 / vp.scale;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.fillRect(lx - padX, ly - boxH + 3 / vp.scale, tw + padX * 2, boxH);
        ctx.fillStyle = '#FDE68A';
        ctx.fillText(label, lx, ly);
      }
      ctx.restore();
    }

    // 7. Live tool cursor previews (Eraser ring, Pen width-scaled dot, Highlighter rectangle)
    if (
      cursorWorldRef.current &&
      !style.spacePressed &&
      !(selectedRefsRef.current.length > 0 && hoveredHandleRef.current)
    ) {
      const { x: cx, y: cy } = cursorWorldRef.current;
      const { color: toolColor, size: toolSize, opacity: toolOpacity, activeTool: curTool, eraserSize: curEraserSize } = style;

      const activeEraseCursorMode = eraseSessionRef.current?.active
        ? eraseSessionRef.current.mode
        : curTool === 'stroke-eraser' || curTool === 'partial-eraser'
          ? curTool
          : null;

      const isActivelyWriting =
        activeStrokeRef.current !== null || activeLaserRef.current !== null;

      if (activeEraseCursorMode) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, curEraserSize, 0, Math.PI * 2);
        ctx.strokeStyle = activeEraseCursorMode === 'stroke-eraser' ? '#EF4444' : '#F59E0B';
        ctx.fillStyle =
          activeEraseCursorMode === 'stroke-eraser' ? 'rgba(239,68,68,0.08)' : 'rgba(245,158,11,0.08)';
        ctx.lineWidth = 1.5 / vp.scale;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (!isActivelyWriting && curTool === 'highlighter') {
        const rectH = Math.max(8 / vp.scale, toolSize);
        const rectW = Math.max(4 / vp.scale, toolSize * 0.32);
        const borderColor = isLightColor(toolColor)
          ? 'rgba(15, 23, 42, 0.75)'
          : 'rgba(255, 255, 255, 0.82)';

        ctx.save();
        ctx.beginPath();
        ctx.rect(cx - rectW * 0.5, cy - rectH * 0.5, rectW, rectH);
        ctx.globalAlpha = Math.max(0.35, Math.min(0.65, toolOpacity));
        ctx.fillStyle = toolColor;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 1.2 / vp.scale;
        ctx.stroke();
        ctx.restore();
      } else if (
        !isActivelyWriting &&
        (curTool === 'pen' ||
          curTool === 'pencil' ||
          curTool === 'fountain' ||
          curTool === 'brush' ||
          curTool === 'laser')
      ) {
        const dotRadius = Math.max(2 / vp.scale, toolSize * 0.5 + 0.8 / vp.scale);
        const screenDiameter = dotRadius * 2 * vp.scale;
        const dotColor = toolColor;
        const borderColor = isLightColor(dotColor)
          ? 'rgba(15, 23, 42, 0.72)'
          : 'rgba(255, 255, 255, 0.8)';

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
        ctx.globalAlpha = screenDiameter > 18 ? 0.55 : Math.max(0.78, toolOpacity);
        ctx.fillStyle = dotColor;
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 1.15 / vp.scale;
        ctx.stroke();
        ctx.restore();
      }

      // Record screen-space bounding box of cursor preview for ultra-fast dirty-rect clears
      if (isPureHoverFrame) {
        const sx = cx * vp.scale + vp.x;
        const sy = cy * vp.scale + vp.y;
        const previewR = activeEraseCursorMode
          ? Math.max(8, curEraserSize * vp.scale)
          : curTool === 'highlighter'
            ? Math.max(12, Math.max(8, toolSize * vp.scale) * 0.7)
            : Math.max(8, toolSize * vp.scale * 0.6 + 4);
        const pad = previewR + 8;
        lastCursorRectRef.current = {
          x: Math.max(0, Math.floor(sx - pad)),
          y: Math.max(0, Math.floor(sy - pad)),
          w: Math.ceil(pad * 2),
          h: Math.ceil(pad * 2),
        };
      }
    }

    ctx.restore();

    // Only keep ticking automatically while ephemeral laser trails are fading out
    if (laserTrailsRef.current.length > 0 || activeLaserRef.current !== null) {
      activeRafIdRef.current = requestAnimationFrame(renderActiveFrame);
    }
  }, []);

  const scheduleActiveRender = useCallback(() => {
    if (activeRafIdRef.current === 0) {
      activeRafIdRef.current = requestAnimationFrame(renderActiveFrame);
    }
  }, [renderActiveFrame]);

  // Trigger a single active-layer repaint when React visual state updates
  useEffect(() => {
    scheduleActiveRender();
  }, [
    scheduleActiveRender,
    canvasSize,
    content,
    selectedRefs,
    activeTool,
    color,
    size,
    opacity,
    eraserSize,
    spacePressed,
    hoveredHandle,
    shapeDebugMode,
    debugOverlayData,
  ]);

  // Repaint all 3 layers on external viewport updates (Zoom Reset, Fit to Content, TopBar zoom buttons, Page switch)
  useEffect(() => {
    if (emittedViewportsRef.current.has(viewport)) return;
    redrawBackground();
    redrawCommitted();
    scheduleActiveRender();
  }, [viewport, redrawBackground, redrawCommitted, scheduleActiveRender]);

  // Throttled viewport sync to React (keeps zoom %, TextBoxOverlay, and SelectionBar aligned without 120Hz React thrashing)
  const emitViewportSync = useCallback((vp: ViewportTransform, force: boolean) => {
    const now = performance.now();
    const hasDomOverlays =
      contentRef.current.textBoxes.length > 0 || selectedRefsRef.current.length > 0;
    const minInterval = hasDomOverlays ? 32 : 85;
    if (!force && now - lastViewportSyncTimeRef.current < minInterval) return;
    lastViewportSyncTimeRef.current = now;
    const snapshot: ViewportTransform = { x: vp.x, y: vp.y, scale: vp.scale };
    emittedViewportsRef.current.add(snapshot);
    onViewportChangeRef.current(snapshot);
  }, []);

  // Paint all 3 canvas layers + text DOM overlay synchronously in the same rAF frame (zero shear or bounce)
  const paintViewportFrame = useCallback(() => {
    const vp = viewportRef.current;
    if (textLayerRef.current) {
      textLayerRef.current.style.transform = `translate3d(${vp.x}px, ${vp.y}px, 0) scale(${vp.scale})`;
    }
    redrawBackground();
    redrawCommitted();
    lastCursorRectRef.current = null;
    renderActiveFrame();
  }, [redrawBackground, redrawCommitted, renderActiveFrame]);

  // 60–120fps exponentially damped smooth scroll & zoom animation loop
  const stepViewportAnimation = useCallback(
    (now: number) => {
      viewportRafRef.current = 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastViewportFrameTimeRef.current) / 1000));
      lastViewportFrameTimeRef.current = now;

      const cur = viewportRef.current;
      const tgt = targetViewportRef.current;
      const dx = tgt.x - cur.x;
      const dy = tgt.y - cur.y;
      const ds = tgt.scale - cur.scale;

      if (Math.abs(dx) < 0.15 && Math.abs(dy) < 0.15 && Math.abs(ds) < 0.0005) {
        viewportRef.current = { x: tgt.x, y: tgt.y, scale: tgt.scale };
        paintViewportFrame();
        emitViewportSync(viewportRef.current, true);
        return;
      }

      const ease = 1 - Math.exp(-dt * 18);
      viewportRef.current = {
        x: cur.x + dx * ease,
        y: cur.y + dy * ease,
        scale: cur.scale + ds * ease,
      };
      paintViewportFrame();
      emitViewportSync(viewportRef.current, false);
      viewportRafRef.current = requestAnimationFrame(stepViewportAnimation);
    },
    [paintViewportFrame, emitViewportSync]
  );

  const scheduleViewportAnimation = useCallback(() => {
    if (viewportRafRef.current === 0) {
      lastViewportFrameTimeRef.current = performance.now();
      viewportRafRef.current = requestAnimationFrame(stepViewportAnimation);
    }
  }, [stepViewportAnimation]);

  const schedulePanRedraw = useCallback(() => {
    if (panRafRef.current !== 0) return;
    panRafRef.current = requestAnimationFrame(() => {
      panRafRef.current = 0;
      paintViewportFrame();
      emitViewportSync(viewportRef.current, false);
    });
  }, [paintViewportFrame, emitViewportSync]);

  // Native non-passive wheel listener for buttery inertial canvas scrolling & cursor-centered smooth zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();

      // Normalize delta units across trackpads, mice, and browsers
      let rawDx = e.deltaX;
      let rawDy = e.deltaY;
      if (e.deltaMode === 1) {
        rawDx *= 36;
        rawDy *= 36;
      } else if (e.deltaMode === 2) {
        rawDx *= canvasSizeRef.current.width * 0.85;
        rawDy *= canvasSizeRef.current.height * 0.85;
      }

      if (e.ctrlKey || e.metaKey) {
        if (zoomLockedRef.current) return;
        const rect = el.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const t = targetViewportRef.current;
        const clampedDelta = Math.max(-180, Math.min(180, rawDy));
        const factor = Math.exp(-clampedDelta * 0.0022);
        const nextScale = Math.max(0.15, Math.min(5, t.scale * factor));
        const worldX = (mx - t.x) / t.scale;
        const worldY = (my - t.y) / t.scale;
        targetViewportRef.current = {
          scale: nextScale,
          x: mx - worldX * nextScale,
          y: my - worldY * nextScale,
        };
      } else {
        // Shift + vertical mouse wheel pans horizontally
        const dx = e.shiftKey && rawDx === 0 ? rawDy : rawDx;
        const dy = e.shiftKey && rawDx === 0 ? 0 : rawDy;
        const t = targetViewportRef.current;
        targetViewportRef.current = {
          ...t,
          x: t.x - dx,
          y: t.y - dy,
        };
      }

      scheduleViewportAnimation();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [scheduleViewportAnimation]);

  // Cancel any pending rAF loops on unmount
  useEffect(() => {
    return () => {
      if (activeRafIdRef.current !== 0) {
        cancelAnimationFrame(activeRafIdRef.current);
        activeRafIdRef.current = 0;
      }
      if (viewportRafRef.current !== 0) {
        cancelAnimationFrame(viewportRafRef.current);
        viewportRafRef.current = 0;
      }
      if (panRafRef.current !== 0) {
        cancelAnimationFrame(panRafRef.current);
        panRafRef.current = 0;
      }
    };
  }, []);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  // Detect selection handle hit in rotated local frame
  const hitTestSelectionHandle = (worldX: number, worldY: number): HandleType | null => {
    if (selectedRefsRef.current.length === 0) return null;
    if (selectedRefsRef.current.every((r) => r.kind === 'text')) return null;
    const frame = getSelectionFrame(contentRef.current, selectedRefsRef.current);
    if (!frame) return null;

    const local = frame.rotation
      ? rotatePoint2D(worldX, worldY, frame.cx, frame.cy, -frame.rotation)
      : { x: worldX, y: worldY };

    const scale = viewportRef.current.scale;
    const pad = 6 / scale;
    const bx = frame.x - pad;
    const by = frame.y - pad;
    const bw = frame.width + pad * 2;
    const bh = frame.height + pad * 2;
    const hitTol = 16 / scale;

    if (Math.hypot(local.x - (bx + bw / 2), local.y - (by - 24 / scale)) <= hitTol) return 'rotate';
    if (Math.hypot(local.x - bx, local.y - by) <= hitTol) return 'nw';
    if (Math.hypot(local.x - (bx + bw), local.y - by) <= hitTol) return 'ne';
    if (Math.hypot(local.x - bx, local.y - (by + bh)) <= hitTol) return 'sw';
    if (Math.hypot(local.x - (bx + bw), local.y - (by + bh)) <= hitTol) return 'se';
    if (Math.hypot(local.x - (bx + bw / 2), local.y - by) <= hitTol) return 'n';
    if (Math.hypot(local.x - (bx + bw / 2), local.y - (by + bh)) <= hitTol) return 's';
    if (Math.hypot(local.x - bx, local.y - (by + bh / 2)) <= hitTol) return 'w';
    if (Math.hypot(local.x - (bx + bw), local.y - (by + bh / 2)) <= hitTol) return 'e';
    if (local.x >= bx && local.x <= bx + bw && local.y >= by && local.y <= by + bh) return 'move';
    return null;
  };

  const performEraseAt = (worldX: number, worldY: number, mode: 'stroke-eraser' | 'partial-eraser') => {
    const curr = contentRef.current;
    const queryPad = eraserSize + 40;
    const hits = spatialIndexRef.current.queryRect({
      minX: worldX - queryPad,
      minY: worldY - queryPad,
      maxX: worldX + queryPad,
      maxY: worldY + queryPad,
    });

    if (hits.size === 0) return;

    let changed = false;
    let nextStrokes = curr.strokes;
    let nextShapes = curr.shapes;

    if (mode === 'stroke-eraser') {
      const removedStrokeIds = new Set<string>();
      const removedShapeIds = new Set<string>();
      for (const h of hits) {
        if (h.startsWith('stroke:')) {
          const id = h.slice(7);
          const s = curr.strokes.find((o) => o.id === id);
          if (s && strokeIntersectsCircle(s, worldX, worldY, eraserSize, 0.45)) {
            removedStrokeIds.add(id);
          }
        } else if (h.startsWith('shape:')) {
          const id = h.slice(6);
          const sh = curr.shapes.find((o) => o.id === id);
          // Exact outline-edge hit test — never deletes an auto-detected shape just for being inside its bounding box
          if (
            sh &&
            shapeIntersectsCircle(sh, worldX, worldY, eraserSize, {
              includeFill: false,
              sizeFactor: 0.45,
            })
          ) {
            removedShapeIds.add(id);
          }
        }
      }
      if (removedStrokeIds.size > 0 || removedShapeIds.size > 0) {
        changed = true;
        nextStrokes = curr.strokes.filter((s) => !removedStrokeIds.has(s.id));
        nextShapes = curr.shapes.filter((sh) => !removedShapeIds.has(sh.id));
      }
    } else {
      // Partial / Normal Eraser: geometrically splits strokes AND recognized shapes around eraser radius
      const rebuiltStrokes: StrokeObject[] = [];
      for (const s of curr.strokes) {
        if (hits.has(`stroke:${s.id}`)) {
          const res = splitStrokeByEraser(s, worldX, worldY, eraserSize);
          if (res.modified) changed = true;
          rebuiltStrokes.push(...res.replacements);
        } else {
          rebuiltStrokes.push(s);
        }
      }

      const rebuiltShapes: ShapeObject[] = [];
      for (const sh of curr.shapes) {
        if (hits.has(`shape:${sh.id}`)) {
          const res = splitShapeByEraser(sh, worldX, worldY, eraserSize);
          if (res.modified) {
            changed = true;
            rebuiltStrokes.push(...res.replacements);
          } else {
            rebuiltShapes.push(sh);
          }
        } else {
          rebuiltShapes.push(sh);
        }
      }

      if (changed) {
        nextStrokes = rebuiltStrokes;
        nextShapes = rebuiltShapes;
      }
    }

    if (changed) {
      const updated: PageContentData = {
        ...curr,
        strokes: nextStrokes,
        shapes: nextShapes,
      };
      contentRef.current = updated;
      spatialIndexRef.current.rebuildFromPage(updated);
      if (eraseSessionRef.current) eraseSessionRef.current.dirty = true;
      redrawCommitted();
      onPreviewContent(updated);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const now = performance.now();

    // Always-ON Windows Ink & Tablet Palm Rejection:
    // Reject large palm touch areas immediately and ignore touch while stylus is active
    if (e.pointerType === 'pen') {
      lastPenTimeRef.current = now;
    } else if (e.pointerType === 'touch') {
      const isPalmContact = e.width > 24 || e.height > 24;
      if (isPalmContact || now - lastPenTimeRef.current < 2500) {
        return;
      }
    }

    // Ignore non-pen right-click
    if (e.pointerType !== 'pen' && e.button === 2) {
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const world = screenToWorld(e.clientX, e.clientY);
    cursorWorldRef.current = world;

    // Middle mouse button or Spacebar or Pan tool -> Pan viewport
    if (e.button === 1 || spacePressed || activeTool === 'pan') {
      if (viewportRafRef.current !== 0) {
        cancelAnimationFrame(viewportRafRef.current);
        viewportRafRef.current = 0;
      }
      targetViewportRef.current = { ...viewportRef.current };
      panStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: viewportRef.current.x,
        origY: viewportRef.current.y,
      };
      return;
    }

    // Detect Windows Ink stylus inverted eraser tip (button 5 / bit 32) OR stylus barrel eraser button (button 2 / bit 2)
    const stylusEraserActive =
      e.pointerType === 'pen' &&
      (e.button === 5 || (e.buttons & 32) !== 0 || e.button === 2 || (e.buttons & 2) !== 0);
    const effectiveTool: CanvasToolType = stylusEraserActive
      ? preferredEraserTool
      : activeTool;

    // If this exact click just dismissed an actively-edited text box via TextBoxOverlay's capture listener,
    // consume the click on the Text tool so clicking outside never spawns a new text box immediately.
    const dismissedTextOnThisClick =
      lastTextDismissEventRef.current === e.nativeEvent ||
      (lastTextDismissTimeRef.current > 0 && now - lastTextDismissTimeRef.current < 40);
    if (dismissedTextOnThisClick) {
      lastTextDismissEventRef.current = null;
      lastTextDismissTimeRef.current = 0;
      if (effectiveTool === 'text') {
        return;
      }
    }

    if (editingTextIdRef.current) {
      stopEditingTextBox(e.nativeEvent);
      if (effectiveTool === 'text') {
        return;
      }
    }

    // If text box(es) are currently in move/resize selection mode, clicking outside dismisses them cleanly
    // without spawning a new text box on that dismissal click.
    const isOnlyTextSelected =
      selectedRefsRef.current.length > 0 &&
      selectedRefsRef.current.every((r) => r.kind === 'text');
    if (isOnlyTextSelected && effectiveTool !== 'select' && effectiveTool !== 'lasso') {
      onSelectionChange([]);
      if (effectiveTool === 'text') {
        return;
      }
    }

    // Allow grabbing visible resize/rotate handles (and moving a newly selected shape) immediately regardless of active tool
    if (selectedRefsRef.current.length > 0 && effectiveTool !== 'select' && effectiveTool !== 'lasso') {
      const isSelectedShape =
        selectedRefsRef.current.length === 1 && selectedRefsRef.current[0].kind === 'shape';
      const directHandle = hitTestSelectionHandle(world.x, world.y);
      if (directHandle && (directHandle !== 'move' || isSelectedShape)) {
        const frame = getSelectionFrame(contentRef.current, selectedRefsRef.current)!;
        transformSessionRef.current = {
          handle: directHandle,
          startWorldX: world.x,
          startWorldY: world.y,
          initialContent: structuredClone(contentRef.current),
          initialBounds: frame.worldBounds,
          initialFrame: frame,
          lastAngle: Math.atan2(world.y - frame.cy, world.x - frame.cx),
        };
        return;
      }

      // Clicking outside a selected shape dismisses its handles & top toolbar immediately
      if (isSelectedShape) {
        onSelectionChange([]);
        hoveredHandleRef.current = null;
        setHoveredHandle(null);
        // On shape tool, consume the dismissal click so clicking outside simply exits shape edit mode
        // (re-editing the shape later requires switching to the Selection tool).
        if (effectiveTool === 'shape') {
          return;
        }
      }
    }

    // Text Tool: single click anywhere to insert and immediately focus an editable text box
    if (effectiveTool === 'text') {
      // Prevent browser default focus shift onto <canvas> so the new contentEditable stays focused immediately
      e.preventDefault();
      const newBox: TextBoxObject = {
        id: `text-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        x: world.x,
        y: world.y,
        width: 240,
        height: 44,
        rotation: 0,
        htmlContent: '',
        plainText: '',
        fontFamily: '"PP Neue Machina", "Neue Machina", "Syne", sans-serif',
        fontSize: 18,
        color: color,
        backgroundColor: 'transparent',
        align: 'left',
        zIndex: getMaxZIndex(contentRef.current) + 1,
      };
      const next: PageContentData = {
        ...contentRef.current,
        textBoxes: [...contentRef.current.textBoxes, newBox],
      };
      contentRef.current = next;
      onCommitContent(next, 'Add Text Box');
      onSelectionChange([{ kind: 'text', id: newBox.id }]);
      editingTextIdRef.current = newBox.id;
      setEditingTextId(newBox.id);
      return;
    }

    // Erasers
    if (effectiveTool === 'stroke-eraser' || effectiveTool === 'partial-eraser') {
      eraseSessionRef.current = {
        active: true,
        mode: effectiveTool,
        initialContent: structuredClone(contentRef.current),
        dirty: false,
        lastWorld: { x: world.x, y: world.y },
      };
      performEraseAt(world.x, world.y, effectiveTool);
      return;
    }

    // Select & Transform Tool
    if (effectiveTool === 'select' || effectiveTool === 'lasso') {
      const handle = hitTestSelectionHandle(world.x, world.y);
      if (handle) {
        const frame = getSelectionFrame(contentRef.current, selectedRefsRef.current)!;
        transformSessionRef.current = {
          handle,
          startWorldX: world.x,
          startWorldY: world.y,
          initialContent: structuredClone(contentRef.current),
          initialBounds: frame.worldBounds,
          initialFrame: frame,
          lastAngle: Math.atan2(world.y - frame.cy, world.x - frame.cx),
        };
        return;
      }

      if (effectiveTool === 'select') {
        const hit = hitTestTopObject(contentRef.current, world.x, world.y, 12 / viewportRef.current.scale);
        if (hit) {
          const expanded = expandGroupSelection(contentRef.current, [hit]);
          onSelectionChange(expanded);
          const frame = getSelectionFrame(contentRef.current, expanded);
          if (frame) {
            transformSessionRef.current = {
              handle: 'move',
              startWorldX: world.x,
              startWorldY: world.y,
              initialContent: structuredClone(contentRef.current),
              initialBounds: frame.worldBounds,
              initialFrame: frame,
              lastAngle: Math.atan2(world.y - frame.cy, world.x - frame.cx),
            };
          }
        } else {
          onSelectionChange([]);
        }
        return;
      }

      // Lasso freehand selection start
      lassoPointsRef.current = [{ x: world.x, y: world.y }];
      onSelectionChange([]);
      scheduleActiveRender();
      return;
    }

    // Manual Shape Drawing
    if (effectiveTool === 'shape') {
      const grid = snapToGridRef.current ? getPaperGridStep(pageRef.current.paperStyle) : null;
      const sx = grid ? snapCoord(world.x, grid.stepX) : world.x;
      const sy = grid ? snapCoord(world.y, grid.stepY) : world.y;
      const newShape: ShapeObject = {
        id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        shapeType: manualShapeType,
        x: sx,
        y: sy,
        width: 2,
        height: 2,
        rotation: manualShapeType === 'polygon' ? (polygonConfig.angleDeg * Math.PI) / 180 : 0,
        sides: manualShapeType === 'polygon' ? Math.max(3, Math.min(24, polygonConfig.sides)) : undefined,
        points:
          manualShapeType === 'line' || manualShapeType === 'arrow'
            ? [
                { x: sx, y: sy },
                { x: sx, y: sy },
              ]
            : undefined,
        strokeColor: color,
        strokeWidth: Math.max(1.5, size),
        fillColor: shapeFillColor,
        fillPattern: shapeFillPattern !== 'solid' ? shapeFillPattern : undefined,
        opacity,
        zIndex: getMaxZIndex(contentRef.current) + 1,
      };
      manualShapeRef.current = { startX: sx, startY: sy, shape: newShape };
      scheduleActiveRender();
      return;
    }

    // Laser Pointer (ephemeral solid glowing beam with per-tool smoothness)
    if (effectiveTool === 'laser') {
      const laserStab = new RealtimeStrokeStabilizer(
        smoothness,
        false,
        viewportRef.current.scale,
        false
      );
      const initialLaserPts = laserStab.begin({
        x: world.x,
        y: world.y,
        p: 0.5,
        tx: 0,
        ty: 0,
        t: now,
      });
      laserStabilizerRef.current = laserStab;
      const trail: LaserTrail = {
        id: `laser-${Date.now()}`,
        color: color || '#EF4444',
        size: Math.max(4, size),
        blink: toolStyleRef.current.laserBlink,
        smoothness,
        points: initialLaserPts.map((pt) => ({ x: pt.x, y: pt.y, t: pt.t || now })),
      };
      activeLaserRef.current = trail;
      scheduleActiveRender();
      return;
    }

    // Ink Tools (Pen, Pencil, Fountain, Brush, Highlighter)
    if (['pen', 'pencil', 'fountain', 'brush', 'highlighter'].includes(effectiveTool)) {
      onSelectionChange([]);
      snappedShapePreviewRef.current = null;
      holdAnchorRef.current = { x: world.x, y: world.y };
      lastInkScreenPosRef.current = { x: e.clientX, y: e.clientY, t: now };

      // Use real hardware stylus pressure when enabled AND stylus/varying hardware pressure is present.
      // Never synthesize fake pressure on a standard mouse (mouse always reports 0.5).
      const hasVaryingPressure = e.pressure > 0 && Math.abs(e.pressure - 0.5) > 0.015;
      const useHardwarePressure =
        pressureSensitivityEnabled &&
        effectiveTool !== 'highlighter' &&
        (e.pointerType === 'pen' || hasVaryingPressure);
      activeStrokeUsesPenPressureRef.current = useHardwarePressure;

      const pressure =
        useHardwarePressure && e.pressure > 0 ? Math.max(0.02, Math.min(1, e.pressure)) : 0.5;
      const downTs =
        typeof e.nativeEvent.timeStamp === 'number' && e.nativeEvent.timeStamp > 0
          ? e.nativeEvent.timeStamp
          : now;

      const pt: StrokePoint = {
        x: world.x,
        y: world.y,
        p: pressure,
        tx: e.tiltX || 0,
        ty: e.tiltY || 0,
        t: downTs,
      };

      const isPatternedPen =
        effectiveTool === 'pen' && (penStrokeStyle === 'dotted' || penStrokeStyle === 'dashed');
      const isTexturedPencil = effectiveTool === 'pencil' && pencilTextured;
      const stabilizer = new RealtimeStrokeStabilizer(
        smoothness,
        useHardwarePressure,
        viewportRef.current.scale,
        isPatternedPen || isTexturedPencil
      );
      stabilizerRef.current = stabilizer;
      const initialPoints = stabilizer.begin(pt);
      const newStrokeId = `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      activeStrokeRef.current = {
        id: newStrokeId,
        tool: effectiveTool as StrokeObject['tool'],
        strokeStyle:
          effectiveTool === 'pen' && penStrokeStyle !== 'solid' ? penStrokeStyle : undefined,
        color,
        size,
        opacity,
        pressureSensitivity: useHardwarePressure ? 1 : 0,
        pressureEnabled: useHardwarePressure,
        pressureCurve,
        smoothness,
        textured: effectiveTool === 'pencil' ? pencilTextured : undefined,
        points: initialPoints,
        rawPoints: [pt],
        bounds: computeStrokeBounds(initialPoints, size + 4),
        zIndex: getMaxZIndex(contentRef.current) + 1,
      };
      scheduleActiveRender();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const now = performance.now();
    // Always-ON Windows Ink & Tablet Palm Rejection
    if (e.pointerType === 'pen') {
      lastPenTimeRef.current = now;
    } else if (e.pointerType === 'touch') {
      const isPalmContact = e.width > 24 || e.height > 24;
      if (isPalmContact || now - lastPenTimeRef.current < 2500) {
        return;
      }
    }

    const world = screenToWorld(e.clientX, e.clientY);
    cursorWorldRef.current = world;

    // Update hover resize cursor only when objects are actually selected
    if (
      selectedRefsRef.current.length > 0 &&
      !panStateRef.current &&
      !eraseSessionRef.current?.active &&
      !transformSessionRef.current &&
      !activeStrokeRef.current &&
      !manualShapeRef.current &&
      lassoPointsRef.current.length === 0
    ) {
      const rawHover = hitTestSelectionHandle(world.x, world.y);
      const isSelectedShape =
        selectedRefsRef.current.length === 1 && selectedRefsRef.current[0].kind === 'shape';
      const validHover =
        rawHover &&
        (rawHover !== 'move' ||
          activeTool === 'select' ||
          activeTool === 'lasso' ||
          isSelectedShape)
          ? rawHover
          : null;
      if (validHover !== hoveredHandleRef.current) {
        hoveredHandleRef.current = validHover;
        setHoveredHandle(validHover);
      }
    } else if (hoveredHandleRef.current !== null && selectedRefsRef.current.length === 0) {
      hoveredHandleRef.current = null;
      setHoveredHandle(null);
    }

    // 1. Panning (direct rAF repaint + throttled React sync for zero-jank dragging)
    if (panStateRef.current) {
      const dx = e.clientX - panStateRef.current.startX;
      const dy = e.clientY - panStateRef.current.startY;
      const nextVp: ViewportTransform = {
        ...viewportRef.current,
        x: panStateRef.current.origX + dx,
        y: panStateRef.current.origY + dy,
      };
      viewportRef.current = nextVp;
      targetViewportRef.current = nextVp;
      schedulePanRedraw();
      return;
    }

    // 2. Erasing (interpolated along fast swipes so thin strokes/shapes are never skipped)
    if (eraseSessionRef.current?.active) {
      const sess = eraseSessionRef.current;
      const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
      const maxStep = Math.max(1.5, Math.min(6, eraserSize * 0.3));
      for (const ce of coalesced) {
        const w = screenToWorld(ce.clientX, ce.clientY);
        const prev = sess.lastWorld;
        if (prev) {
          const dist = Math.hypot(w.x - prev.x, w.y - prev.y);
          if (dist > maxStep) {
            const steps = Math.min(48, Math.ceil(dist / maxStep));
            for (let s = 1; s < steps; s++) {
              const t = s / steps;
              performEraseAt(prev.x + (w.x - prev.x) * t, prev.y + (w.y - prev.y) * t, sess.mode);
            }
          }
        }
        performEraseAt(w.x, w.y, sess.mode);
        sess.lastWorld = w;
      }
      scheduleActiveRender();
      return;
    }

    // 3. Selection Transform (Move / Resize / Rotate)
    if (transformSessionRef.current) {
      const sess = transformSessionRef.current;
      const sel = selectedRefsRef.current;
      let next: PageContentData = sess.initialContent;

      if (sess.handle === 'move') {
        let dx = world.x - sess.startWorldX;
        let dy = world.y - sess.startWorldY;
        const hasShapesInSelection = sel.some((r) => r.kind === 'shape');
        if (snapToGridRef.current && hasShapesInSelection) {
          const grid = getPaperGridStep(pageRef.current.paperStyle);
          if (grid) {
            let anchorX = sess.initialBounds.minX;
            let anchorY = sess.initialBounds.minY;
            if (sel.length === 1 && sel[0].kind === 'shape') {
              const sh = sess.initialContent.shapes.find((s) => s.id === sel[0].id);
              if (sh) {
                if (
                  (sh.shapeType === 'line' || sh.shapeType === 'arrow') &&
                  sh.points &&
                  sh.points.length > 0
                ) {
                  const scx = sh.x + sh.width / 2;
                  const scy = sh.y + sh.height / 2;
                  const p0 = sh.rotation
                    ? rotatePoint2D(sh.points[0].x, sh.points[0].y, scx, scy, sh.rotation)
                    : sh.points[0];
                  anchorX = p0.x;
                  anchorY = p0.y;
                } else {
                  anchorX = sh.x;
                  anchorY = sh.y;
                }
              }
            }
            const snappedX = snapCoord(anchorX + dx, grid.stepX);
            const snappedY = snapCoord(anchorY + dy, grid.stepY);
            dx = snappedX - anchorX;
            dy = snappedY - anchorY;
          }
        }
        next = translateSelectedObjects(sess.initialContent, sel, dx, dy);
      } else if (sess.handle === 'rotate') {
        const cx = sess.initialFrame.cx;
        const cy = sess.initialFrame.cy;
        const angle = Math.atan2(world.y - cy, world.x - cx);
        let delta = angle - sess.lastAngle;
        if (e.shiftKey) {
          const snapStep = Math.PI / 12; // 15° increments
          const targetRot = Math.round((sess.initialFrame.rotation + delta) / snapStep) * snapStep;
          delta = targetRot - sess.initialFrame.rotation;
        }
        next = rotateSelectedObjects(sess.initialContent, sel, cx, cy, delta);
      } else {
        const isCorner =
          sess.handle === 'nw' || sess.handle === 'ne' || sess.handle === 'sw' || sess.handle === 'se';
        const onlyImagesSelected = sel.length > 0 && sel.every((r) => r.kind === 'image');
        const lockAspect = isCorner && (onlyImagesSelected ? !e.shiftKey : e.shiftKey);

        if (sess.initialFrame.isOrientedSingle && sel.length === 1) {
          const localPt = sess.initialFrame.rotation
            ? rotatePoint2D(
                world.x,
                world.y,
                sess.initialFrame.cx,
                sess.initialFrame.cy,
                -sess.initialFrame.rotation
              )
            : { x: world.x, y: world.y };
          let targetX = localPt.x;
          let targetY = localPt.y;
          if (
            snapToGridRef.current &&
            sel[0].kind === 'shape' &&
            Math.abs(sess.initialFrame.rotation) < 1e-4
          ) {
            const grid = getPaperGridStep(pageRef.current.paperStyle);
            if (grid) {
              targetX = snapCoord(targetX, grid.stepX);
              targetY = snapCoord(targetY, grid.stepY);
            }
          }
          next = scaleOrientedObject(
            sess.initialContent,
            sel[0],
            sess.initialFrame,
            sess.handle,
            targetX,
            targetY,
            lockAspect
          );
        } else {
          const b = sess.initialBounds;
          const bw = Math.max(10, b.maxX - b.minX);
          const bh = Math.max(10, b.maxY - b.minY);
          let originX = b.minX;
          let originY = b.minY;
          let sx = 1;
          let sy = 1;

          let targetX = world.x;
          let targetY = world.y;
          if (snapToGridRef.current && sel.every((r) => r.kind === 'shape')) {
            const grid = getPaperGridStep(pageRef.current.paperStyle);
            if (grid) {
              targetX = snapCoord(targetX, grid.stepX);
              targetY = snapCoord(targetY, grid.stepY);
            }
          }

          if (sess.handle === 'se') {
            originX = b.minX;
            originY = b.minY;
            sx = (targetX - originX) / bw;
            sy = (targetY - originY) / bh;
          } else if (sess.handle === 'nw') {
            originX = b.maxX;
            originY = b.maxY;
            sx = (originX - targetX) / bw;
            sy = (originY - targetY) / bh;
          } else if (sess.handle === 'ne') {
            originX = b.minX;
            originY = b.maxY;
            sx = (targetX - originX) / bw;
            sy = (originY - targetY) / bh;
          } else if (sess.handle === 'sw') {
            originX = b.maxX;
            originY = b.minY;
            sx = (originX - targetX) / bw;
            sy = (targetY - originY) / bh;
          } else if (sess.handle === 'e') {
            originX = b.minX;
            originY = (b.minY + b.maxY) / 2;
            sx = (targetX - originX) / bw;
            sy = 1;
          } else if (sess.handle === 'w') {
            originX = b.maxX;
            originY = (b.minY + b.maxY) / 2;
            sx = (originX - targetX) / bw;
            sy = 1;
          } else if (sess.handle === 's') {
            originX = (b.minX + b.maxX) / 2;
            originY = b.minY;
            sx = 1;
            sy = (targetY - originY) / bh;
          } else if (sess.handle === 'n') {
            originX = (b.minX + b.maxX) / 2;
            originY = b.maxY;
            sx = 1;
            sy = (originY - targetY) / bh;
          }

          if (lockAspect) {
            const uniform = Math.max(0.05, Math.max(sx, sy));
            sx = uniform;
            sy = uniform;
          } else {
            sx = Math.max(0.05, sx);
            sy = Math.max(0.05, sy);
          }

          next = scaleSelectedObjects(sess.initialContent, sel, originX, originY, sx, sy);
        }
      }

      contentRef.current = next;
      redrawCommitted();
      scheduleActiveRender();
      onPreviewContent(next);
      return;
    }

    // 4. Lasso Selection
    if (lassoPointsRef.current.length > 0) {
      const last = lassoPointsRef.current[lassoPointsRef.current.length - 1];
      if (Math.hypot(world.x - last.x, world.y - last.y) >= 4) {
        lassoPointsRef.current.push(world);
      }
      scheduleActiveRender();
      return;
    }

    // 5. Manual Shape Drag
    if (manualShapeRef.current) {
      const ms = manualShapeRef.current;
      const grid = snapToGridRef.current ? getPaperGridStep(pageRef.current.paperStyle) : null;
      const endX = grid ? snapCoord(world.x, grid.stepX) : world.x;
      const endY = grid ? snapCoord(world.y, grid.stepY) : world.y;
      let dx = endX - ms.startX;
      let dy = endY - ms.startY;
      const isLineOrArrow = ms.shape.shapeType === 'line' || ms.shape.shapeType === 'arrow';
      if (isLineOrArrow) {
        if (e.shiftKey) {
          const len = Math.hypot(dx, dy);
          if (len > 0.5) {
            const rawAngle = Math.atan2(dy, dx);
            const snappedAngle = Math.round(rawAngle / (Math.PI / 4)) * (Math.PI / 4);
            dx = Math.cos(snappedAngle) * len;
            dy = Math.sin(snappedAngle) * len;
          }
        }
      } else if (
        e.shiftKey ||
        ms.shape.shapeType === 'square' ||
        ms.shape.shapeType === 'circle' ||
        (ms.shape.shapeType === 'polygon' && polygonConfig.regular)
      ) {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        dx = side * Math.sign(dx || 1);
        dy = side * Math.sign(dy || 1);
      }
      const x = dx >= 0 ? ms.startX : ms.startX + dx;
      const y = dy >= 0 ? ms.startY : ms.startY + dy;
      const w = Math.max(2, Math.abs(dx));
      const h = Math.max(2, Math.abs(dy));
      ms.shape = {
        ...ms.shape,
        x,
        y,
        width: w,
        height: h,
        points:
          ms.shape.shapeType === 'line' || ms.shape.shapeType === 'arrow'
            ? [
                { x: ms.startX, y: ms.startY },
                { x: ms.startX + dx, y: ms.startY + dy },
              ]
            : undefined,
      };
      scheduleActiveRender();
      return;
    }

    // 6. Active Laser Pointer (real-time stabilized with per-tool smoothness)
    if (activeLaserRef.current) {
      const laserStab = laserStabilizerRef.current;
      if (laserStab) {
        const stabilized = laserStab.addPoint({
          x: world.x,
          y: world.y,
          p: 0.5,
          tx: 0,
          ty: 0,
          t: now,
        });
        activeLaserRef.current.points = stabilized.map((pt, idx) => ({
          x: pt.x,
          y: pt.y,
          t: idx === stabilized.length - 1 ? now : pt.t || now,
        }));
      } else {
        activeLaserRef.current.points.push({ x: world.x, y: world.y, t: now });
      }
      scheduleActiveRender();
      return;
    }

    // 7. Active Ink Stroke (Real-time 0-100% Stabilization + Coalesced High-Res Capture + Hold-to-Snap)
    if (activeStrokeRef.current && stabilizerRef.current) {
      const stroke = activeStrokeRef.current;
      const stabilizer = stabilizerRef.current;
      let useHardwarePressure = activeStrokeUsesPenPressureRef.current;
      const rawCoalesced = e.nativeEvent.getCoalescedEvents?.();
      const coalesced =
        rawCoalesced && rawCoalesced.length > 0 ? rawCoalesced : [e.nativeEvent];
      const fallbackTs =
        typeof e.nativeEvent.timeStamp === 'number' && e.nativeEvent.timeStamp > 0
          ? e.nativeEvent.timeStamp
          : now;
      const parentIsPen = e.pointerType === 'pen';
      const parentPressure = e.pressure > 0 ? Math.max(0.02, Math.min(1, e.pressure)) : 0;
      const parentHasRealPressure =
        parentPressure > 0 && Math.abs(parentPressure - 0.5) > 0.005;

      for (let idx = 0; idx < coalesced.length; idx++) {
        const ce = coalesced[idx];
        const w = screenToWorld(ce.clientX, ce.clientY);
        const ceIsPen = ce.pointerType === 'pen' || parentIsPen;
        const ceHasRealPressure = ce.pressure > 0 && Math.abs(ce.pressure - 0.5) > 0.005;
        const rawP = ceHasRealPressure
          ? Math.max(0.02, Math.min(1, ce.pressure))
          : parentHasRealPressure
            ? parentPressure
            : ce.pressure > 0
              ? Math.max(0.02, Math.min(1, ce.pressure))
              : parentPressure;

        // Dynamically enable pressure mid-stroke if tablet driver starts reporting varying pressure after pointerdown
        if (
          !useHardwarePressure &&
          pressureSensitivityEnabled &&
          stroke.tool !== 'highlighter' &&
          (ceIsPen || (rawP > 0 && Math.abs(rawP - 0.5) > 0.015))
        ) {
          useHardwarePressure = true;
          activeStrokeUsesPenPressureRef.current = true;
          stroke.pressureEnabled = true;
          stroke.pressureSensitivity = 1;
          stabilizer.enablePressure();
        }

        const lastP = stroke.points[stroke.points.length - 1]?.p ?? 0.5;
        const pVal = useHardwarePressure ? (rawP > 0 ? rawP : lastP) : 0.5;
        const sampleTime =
          typeof ce.timeStamp === 'number' && ce.timeStamp > 0
            ? ce.timeStamp
            : fallbackTs + idx * 0.5;
        stroke.points = stabilizer.addPoint({
          x: w.x,
          y: w.y,
          p: pVal,
          tx: ce.tiltX || e.tiltX || 0,
          ty: ce.tiltY || e.tiltY || 0,
          t: sampleTime,
        });
      }

      lastInkScreenPosRef.current = { x: e.clientX, y: e.clientY, t: now };
      // Keep live stroke strictly locked to stabilized ink (no unfiltered linear prediction tip jitter)
      predictedPointsRef.current = [];
      const strokeSmoothness = stroke.smoothness ?? 0;

      // Always-ON Hold-to-Snap shape recognition (disabled in 100% straight-line mode)
      if (strokeSmoothness < 100) {
        const latest = stroke.points[stroke.points.length - 1];
        const anchor = holdAnchorRef.current ?? latest;
        const screenMoveFromAnchor =
          Math.hypot(latest.x - anchor.x, latest.y - anchor.y) * viewportRef.current.scale;

        if (screenMoveFromAnchor > 7.5) {
          holdAnchorRef.current = { x: latest.x, y: latest.y };
          snappedShapePreviewRef.current = null;
          snappedDebugRef.current = null;
          clearHoldTimer();

          if (stroke.tool !== 'highlighter' && stroke.points.length >= 6) {
            holdTimerRef.current = window.setTimeout(() => {
              if (!activeStrokeRef.current) return;
              const res = analyzeStrokeShape(activeStrokeRef.current, shapeConfigRef.current);
              snappedDebugRef.current = res.debug;
              onShapeAnalysisRef.current?.(res.debug);
              if (res.shape) {
                snappedShapePreviewRef.current = snapToGridRef.current
                  ? snapShapeToGrid(res.shape, pageRef.current.paperStyle)
                  : res.shape;
                scheduleActiveRender();
              }
            }, 340);
          }
        }
      }

      scheduleActiveRender();
      return;
    }

    // Hovering cursor preview repaint (only on pointer movement)
    scheduleActiveRender();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    clearHoldTimer();
    holdAnchorRef.current = null;
    predictedPointsRef.current = [];
    lastInkScreenPosRef.current = null;

    if (panStateRef.current) {
      panStateRef.current = null;
      if (panRafRef.current !== 0) {
        cancelAnimationFrame(panRafRef.current);
        panRafRef.current = 0;
      }
      paintViewportFrame();
      emitViewportSync(viewportRef.current, true);
      return;
    }

    if (eraseSessionRef.current) {
      const sess = eraseSessionRef.current;
      eraseSessionRef.current = null;
      if (sess.dirty) {
        const finalContent = contentRef.current;
        if (selectedRefsRef.current.length > 0) {
          const strokeIds = new Set(finalContent.strokes.map((s) => s.id));
          const shapeIds = new Set(finalContent.shapes.map((sh) => sh.id));
          const surviving = selectedRefsRef.current.filter((r) =>
            r.kind === 'stroke'
              ? strokeIds.has(r.id)
              : r.kind === 'shape'
                ? shapeIds.has(r.id)
                : true
          );
          if (surviving.length !== selectedRefsRef.current.length) {
            onSelectionChange(surviving);
          }
        }
        onCommitContent(
          finalContent,
          sess.mode === 'stroke-eraser' ? 'Erase Stroke' : 'Partial Erase',
          sess.initialContent
        );
      }
      scheduleActiveRender();
      return;
    }

    if (transformSessionRef.current) {
      const sess = transformSessionRef.current;
      transformSessionRef.current = null;
      onCommitContent(contentRef.current, `Transform (${sess.handle})`, sess.initialContent);
      scheduleActiveRender();
      return;
    }

    if (lassoPointsRef.current.length > 0) {
      const pts = lassoPointsRef.current;
      lassoPointsRef.current = [];
      let selected: SelectedObjectRef[] = [];
      if (pts.length > 2) {
        selected = selectObjectsInPolygon(contentRef.current, pts);
      }
      // Tap/click fallback in Lasso mode: clicking directly on an image or object selects it
      if (selected.length === 0 && pts.length <= 4) {
        const hit = hitTestTopObject(
          contentRef.current,
          pts[0].x,
          pts[0].y,
          12 / viewportRef.current.scale
        );
        if (hit) {
          selected = expandGroupSelection(contentRef.current, [hit]);
        }
      }
      onSelectionChange(selected);
      if (selected.length > 0) {
        onNotify(`Selected ${selected.length} object${selected.length === 1 ? '' : 's'}`);
      }
      scheduleActiveRender();
      return;
    }

    if (manualShapeRef.current) {
      const sh = manualShapeRef.current.shape;
      manualShapeRef.current = null;
      if (sh.width > 6 || sh.height > 6) {
        const next: PageContentData = {
          ...contentRef.current,
          shapes: [...contentRef.current.shapes, sh],
        };
        contentRef.current = next;
        onCommitContent(next, `Draw ${sh.shapeType}`);
        onSelectionChange([{ kind: 'shape', id: sh.id }]);
      }
      scheduleActiveRender();
      return;
    }

    if (activeLaserRef.current) {
      const laserStab = laserStabilizerRef.current;
      if (laserStab) {
        const upWorld = screenToWorld(e.clientX, e.clientY);
        const nowTs = performance.now();
        const finalized = laserStab.finalize({
          x: upWorld.x,
          y: upWorld.y,
          p: 0.5,
          tx: 0,
          ty: 0,
          t: nowTs,
        });
        activeLaserRef.current.points = finalized.points.map((pt, idx) => ({
          x: pt.x,
          y: pt.y,
          t: idx === finalized.points.length - 1 ? nowTs : pt.t || nowTs,
        }));
      }
      laserStabilizerRef.current = null;
      laserTrailsRef.current.push(activeLaserRef.current);
      activeLaserRef.current = null;
      scheduleActiveRender();
      return;
    }

    if (activeStrokeRef.current) {
      const stroke = activeStrokeRef.current;
      const stabilizer = stabilizerRef.current;
      const useHardwarePressure = activeStrokeUsesPenPressureRef.current;

      if (stabilizer) {
        const upWorld = screenToWorld(e.clientX, e.clientY);
        const lastP = stroke.points[stroke.points.length - 1]?.p ?? 0.5;
        const upTs =
          typeof e.nativeEvent.timeStamp === 'number' && e.nativeEvent.timeStamp > 0
            ? e.nativeEvent.timeStamp
            : performance.now();
        const upPressure =
          useHardwarePressure && e.pressure > 0
            ? Math.max(0.02, Math.min(1, e.pressure))
            : useHardwarePressure
              ? lastP
              : 0.5;
        const finalized = stabilizer.finalize({
          x: upWorld.x,
          y: upWorld.y,
          p: upPressure,
          tx: e.tiltX || 0,
          ty: e.tiltY || 0,
          t: upTs,
        });
        stroke.points = finalized.points;
        // Preserve untouched raw input separately for non-destructive editing/recovery
        stroke.rawPoints = finalized.rawPoints;
      }

      stroke.bounds = computeStrokeBounds(stroke.points, stroke.size + 4);
      activeStrokeRef.current = null;
      stabilizerRef.current = null;

      const snapped = snappedShapePreviewRef.current;
      const snappedDebug = snappedDebugRef.current;
      snappedShapePreviewRef.current = null;
      snappedDebugRef.current = null;

      if (snapped) {
        // Two-step history: store intermediate handwritten stroke state so Undo restores the original handwritten stroke!
        const withRawStroke: PageContentData = {
          ...contentRef.current,
          strokes: [...contentRef.current.strokes, stroke],
        };
        const withSnappedShape: PageContentData = {
          ...contentRef.current,
          shapes: [...contentRef.current.shapes, snapped],
        };
        contentRef.current = withSnappedShape;
        onCommitContent(withSnappedShape, `Snap to ${snapped.shapeType}`, withRawStroke);
        onSelectionChange([{ kind: 'shape', id: snapped.id }]);
        if (snappedDebug) {
          onShapeConvertedRef.current?.(snapped, snappedDebug);
        }
      } else {
        const next: PageContentData = {
          ...contentRef.current,
          strokes: [...contentRef.current.strokes, stroke],
        };
        contentRef.current = next;
        onCommitContent(next, `Draw ${stroke.tool}`);

        // In Debug Mode, also analyze normal lifted strokes passively (without converting)
        if (
          shapeDebugModeRef.current &&
          stroke.tool !== 'highlighter' &&
          (stroke.smoothness ?? 0) < 100 &&
          stroke.points.length >= 6
        ) {
          const passive = analyzeStrokeShape(stroke, shapeConfigRef.current);
          onShapeAnalysisRef.current?.(passive.debug);
        }
      }
      scheduleActiveRender();
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) {
      const w = screenToWorld(e.clientX, e.clientY);
      onDropImageFiles(files, w.x, w.y);
    }
  };

  const selectedTextIds = useMemo(
    () => new Set(selectedRefs.filter((r) => r.kind === 'text').map((r) => r.id)),
    [selectedRefs]
  );

  const isCustomCanvasCursor =
    activeTool === 'pen' ||
    activeTool === 'pencil' ||
    activeTool === 'fountain' ||
    activeTool === 'brush' ||
    activeTool === 'highlighter' ||
    activeTool === 'laser' ||
    activeTool === 'stroke-eraser' ||
    activeTool === 'partial-eraser';

  const activeHoverHandle = selectedRefs.length > 0 ? hoveredHandle : null;
  const activeSelectionRotationDeg = useMemo(() => {
    if (selectedRefs.length !== 1) return 0;
    const frame = getSelectionFrame(content, selectedRefs);
    return frame ? (frame.rotation * 180) / Math.PI : 0;
  }, [content, selectedRefs]);

  const handleCursorClass = (() => {
    if (!activeHoverHandle) return null;
    if (activeHoverHandle === 'rotate') return 'cursor-grab active:cursor-grabbing';
    if (activeHoverHandle === 'move') return 'cursor-move';
    const baseAngles: Record<'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w', number> = {
      e: 0,
      w: 0,
      se: 45,
      nw: 45,
      s: 90,
      n: 90,
      sw: 135,
      ne: 135,
    };
    const totalDeg = (((baseAngles[activeHoverHandle] + activeSelectionRotationDeg) % 180) + 180) % 180;
    const sector = Math.round(totalDeg / 45) % 4;
    if (sector === 0) return 'cursor-ew-resize';
    if (sector === 1) return 'cursor-nwse-resize';
    if (sector === 2) return 'cursor-ns-resize';
    return 'cursor-nesw-resize';
  })();

  const cursorClass =
    spacePressed || activeTool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : handleCursorClass
        ? handleCursorClass
        : activeTool === 'text'
          ? 'cursor-text'
          : activeTool === 'select'
            ? 'cursor-default'
            : isCustomCanvasCursor
              ? 'cursor-none'
              : 'cursor-crosshair';

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="relative flex-1 h-full overflow-hidden canvas-no-touch"
    >
      {/* Layer 1: Infinite Sketchpad Paper */}
      <canvas
        ref={bgCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Layer 2: Committed Images, Highlighters, Ink, Shapes */}
      <canvas
        ref={committedCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Layer 3: Active Live Ink, Laser, Lasso, Selection Handles */}
      <canvas
        ref={activeCanvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        onPointerLeave={() => {
          cursorWorldRef.current = null;
          if (hoveredHandleRef.current !== null) {
            hoveredHandleRef.current = null;
            setHoveredHandle(null);
          }
          scheduleActiveRender();
        }}
        className={`absolute inset-0 w-full h-full canvas-no-touch ${cursorClass}`}
      />

      {/* Layer 4: Editable Rich Text Boxes (GPU-locked to canvas viewport transform) */}
      <TextBoxOverlay
        textBoxes={content.textBoxes}
        viewport={viewport}
        activeTool={activeTool}
        editingTextId={editingTextId}
        selectedTextIds={selectedTextIds}
        readOnly={false}
        transformLayerRef={textLayerRef}
        onSelectText={(id) => onSelectionChange([{ kind: 'text', id }])}
        onStartEdit={(id) => {
          editingTextIdRef.current = id;
          setEditingTextId(id);
        }}
        onStopEdit={stopEditingTextBox}
        onChangeTextBox={(id, patch, commit) => {
          const next: PageContentData = {
            ...contentRef.current,
            textBoxes: contentRef.current.textBoxes.map((tb) =>
              tb.id === id ? { ...tb, ...patch } : tb
            ),
          };
          contentRef.current = next;
          if (commit) onCommitContent(next, 'Edit Text');
          else onPreviewContent(next);
        }}
        onDuplicateTextBox={(id) => {
          const orig = contentRef.current.textBoxes.find((tb) => tb.id === id);
          if (!orig) return;
          const copy: TextBoxObject = {
            ...orig,
            id: `text-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            x: orig.x + 28,
            y: orig.y + 28,
            zIndex: getMaxZIndex(contentRef.current) + 1,
            groupId: undefined,
          };
          const next: PageContentData = {
            ...contentRef.current,
            textBoxes: [...contentRef.current.textBoxes, copy],
          };
          contentRef.current = next;
          editingTextIdRef.current = null;
          setEditingTextId(null);
          onCommitContent(next, 'Copy Text Box');
          onSelectionChange([{ kind: 'text', id: copy.id }]);
          onNotify('Copied text box');
        }}
        onDeleteTextBox={(id) => {
          const next: PageContentData = {
            ...contentRef.current,
            textBoxes: contentRef.current.textBoxes.filter((tb) => tb.id !== id),
          };
          contentRef.current = next;
          onCommitContent(next, 'Delete Text Box');
          editingTextIdRef.current = null;
          setEditingTextId(null);
          onSelectionChange([]);
        }}
      />
    </div>
  );
});

