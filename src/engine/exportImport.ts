import { jsPDF } from 'jspdf';
import type {
  Notebook,
  NotebookBackupArchive,
  PageContentData,
  PageMeta,
  Section,
} from '../types';
import { getFixedPageSize } from '../lib/defaults';
import {
  ARTBOARD_ORIGIN_X,
  ARTBOARD_ORIGIN_Y,
  drawPaperBackground,
  renderCommittedPage,
} from './inkRenderer';
import { getPageContentBounds } from './spatialIndex';

// Render a full page (paper + images + highlighter + strokes + shapes + text boxes) to an offscreen canvas
export async function renderPageToCanvas(
  page: PageMeta,
  content: PageContentData,
  appTheme: 'dark' | 'light',
  scale = 2
): Promise<HTMLCanvasElement> {
  // Preload all images before drawing
  await Promise.all(
    content.images.map(
      (im) =>
        new Promise<void>((resolve) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve();
          el.onerror = () => resolve();
          el.src = im.assetUrl;
        })
    )
  );

  let worldX = 0;
  let worldY = 0;
  let width = 1000;
  let height = 1200;

  if (page.pageMode === 'fixed') {
    const dim = getFixedPageSize(page.pageSize, page.orientation, page.customWidth, page.customHeight);
    worldX = ARTBOARD_ORIGIN_X;
    worldY = ARTBOARD_ORIGIN_Y;
    width = dim.width;
    height = dim.height;
  } else {
    const bounds = getPageContentBounds(content);
    if (bounds) {
      const pad = 80;
      worldX = bounds.minX - pad;
      worldY = bounds.minY - pad;
      width = Math.max(800, bounds.maxX - bounds.minX + pad * 2);
      height = Math.max(600, bounds.maxY - bounds.minY + pad * 2);
    }
  }

  // Cap backing pixel area safely for very large custom artboards while keeping Retina clarity
  const maxPixels = 16_000_000;
  const effectiveScale =
    width * height * scale * scale > maxPixels
      ? Math.max(1, Math.sqrt(maxPixels / Math.max(1, width * height)))
      : scale;

  const out = document.createElement('canvas');
  out.width = Math.round(width * effectiveScale);
  out.height = Math.round(height * effectiveScale);
  const ctx = out.getContext('2d')!;

  const hiCanvas = document.createElement('canvas');
  hiCanvas.width = out.width;
  hiCanvas.height = out.height;
  const hiCtx = hiCanvas.getContext('2d')!;

  const viewport = {
    x: -worldX * effectiveScale,
    y: -worldY * effectiveScale,
    scale: effectiveScale,
  };

  // 1. Paper background + grid/template (without editor artboard guide border)
  drawPaperBackground(ctx, page, viewport, out.width, out.height, appTheme, false);

  // 2. Committed objects layer onto an intermediate canvas so we don't wipe paper
  const objCanvas = document.createElement('canvas');
  objCanvas.width = out.width;
  objCanvas.height = out.height;
  const objCtx = objCanvas.getContext('2d')!;
  renderCommittedPage(objCtx, hiCtx, content, viewport, out.width, out.height, undefined, page.backgroundColor);
  ctx.drawImage(objCanvas, 0, 0);

  // 3. Rich text boxes rendered cleanly onto export canvas
  ctx.save();
  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.scale, viewport.scale);
  for (const tb of content.textBoxes) {
    ctx.save();
    const cx = tb.x + tb.width / 2;
    const cy = tb.y + tb.height / 2;
    if (tb.rotation) {
      ctx.translate(cx, cy);
      ctx.rotate(tb.rotation);
      ctx.translate(-cx, -cy);
    }
    if (tb.backgroundColor && tb.backgroundColor !== 'transparent') {
      ctx.fillStyle = tb.backgroundColor;
      ctx.beginPath();
      ctx.roundRect(tb.x, tb.y, tb.width, tb.height, 6);
      ctx.fill();
    }
    ctx.fillStyle = tb.color;
    ctx.font = `${tb.fontSize}px ${tb.fontFamily}`;
    ctx.textAlign = tb.align;
    ctx.textBaseline = 'top';

    const lines = (tb.plainText || '').split('\n');
    const lineHeight = tb.fontSize * 1.45;
    let curY = tb.y + 8;
    const textX =
      tb.align === 'center' ? tb.x + tb.width / 2 : tb.align === 'right' ? tb.x + tb.width - 10 : tb.x + 10;

    for (const rawLine of lines) {
      const words = rawLine.split(' ');
      let line = '';
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > tb.width - 20 && line) {
          ctx.fillText(line, textX, curY);
          line = word;
          curY += lineHeight;
        } else {
          line = test;
        }
      }
      ctx.fillText(line, textX, curY);
      curY += lineHeight;
    }
    ctx.restore();
  }
  ctx.restore();

  return out;
}

export async function exportPageAsPNG(page: PageMeta, content: PageContentData, appTheme: 'dark' | 'light') {
  const canvas = await renderPageToCanvas(page, content, appTheme, 2);
  const url = canvas.toDataURL('image/png');
  triggerDownload(url, `${sanitizeFileName(page.title)}.png`);
}

export async function exportPageAsPDF(page: PageMeta, content: PageContentData, appTheme: 'dark' | 'light') {
  const canvas = await renderPageToCanvas(page, content, appTheme, 2);
  const imgData = canvas.toDataURL('image/jpeg', 0.94);
  const pdfW =
    page.pageMode === 'fixed'
      ? getFixedPageSize(page.pageSize, page.orientation, page.customWidth, page.customHeight).width
      : canvas.width / 2;
  const pdfH =
    page.pageMode === 'fixed'
      ? getFixedPageSize(page.pageSize, page.orientation, page.customWidth, page.customHeight).height
      : canvas.height / 2;
  const landscape = pdfW > pdfH;
  const pdf = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'px',
    format: [pdfW, pdfH],
  });
  pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH);
  pdf.save(`${sanitizeFileName(page.title)}.pdf`);
}

export async function exportNotebookAsPDF(
  notebook: Notebook,
  pages: PageMeta[],
  getContent: (pageId: string) => Promise<PageContentData>,
  appTheme: 'dark' | 'light'
) {
  if (pages.length === 0) return;
  let pdf: jsPDF | null = null;

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const content = await getContent(p.id);
    const canvas = await renderPageToCanvas(p, content, appTheme, 1.5);
    const imgData = canvas.toDataURL('image/jpeg', 0.9);
    const fixedDim =
      p.pageMode === 'fixed'
        ? getFixedPageSize(p.pageSize, p.orientation, p.customWidth, p.customHeight)
        : null;
    const w = fixedDim ? fixedDim.width : canvas.width / 1.5;
    const h = fixedDim ? fixedDim.height : canvas.height / 1.5;
    const orientation = w > h ? 'landscape' : 'portrait';
    if (!pdf) {
      pdf = new jsPDF({ orientation, unit: 'px', format: [w, h] });
    } else {
      pdf.addPage([w, h], orientation);
    }
    pdf.addImage(imgData, 'JPEG', 0, 0, w, h);
  }

  pdf?.save(`${sanitizeFileName(notebook.name)}.pdf`);
}

export function exportNotebookBackup(
  notebook: Notebook,
  sections: Section[],
  pages: PageMeta[],
  contents: Record<string, PageContentData>
) {
  const archive: NotebookBackupArchive = {
    version: 1,
    exportedAt: Date.now(),
    notebook,
    sections,
    pages,
    contents,
  };
  const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, `${sanitizeFileName(notebook.name)}.wboard.json`);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function uploadImageAsset(fileOrDataUrl: File | string): Promise<{
  url: string;
  naturalWidth: number;
  naturalHeight: number;
}> {
  const dataUrl =
    typeof fileOrDataUrl === 'string'
      ? fileOrDataUrl
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(fileOrDataUrl);
        });

  const dims = await new Promise<{ w: number; h: number }>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 400, h: img.naturalHeight || 300 });
    img.onerror = () => resolve({ w: 400, h: 300 });
    img.src = dataUrl;
  });

  try {
    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl }),
    });
    if (res.ok) {
      const json = (await res.json()) as { url: string };
      return { url: json.url, naturalWidth: dims.w, naturalHeight: dims.h };
    }
  } catch {
    // Fallback to local data URL if offline
  }
  return { url: dataUrl, naturalWidth: dims.w, naturalHeight: dims.h };
}

// Import PDF pages using pdfjs-dist and render each page as an uploaded background image
export async function importPdfPagesAsImages(
  file: File,
  maxPages = 10
): Promise<Array<{ url: string; width: number; height: number }>> {
  const pdfjs = await import('pdfjs-dist');
  // Configure worker via Vite-resolved module URL
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
  const pageCount = Math.min(pdf.numPages, maxPages);
  const results: Array<{ url: string; width: number; height: number }> = [];

  for (let p = 1; p <= pageCount; p++) {
    const pdfPage = await pdf.getPage(p);
    const viewport = pdfPage.getViewport({ scale: 1.6 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await pdfPage.render({ canvasContext: ctx, viewport, canvas }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    const uploaded = await uploadImageAsset(dataUrl);
    results.push({
      url: uploaded.url,
      width: Math.round(viewport.width / 1.6),
      height: Math.round(viewport.height / 1.6),
    });
  }

  return results;
}

function sanitizeFileName(name: string): string {
  return (name || 'w-board-note').replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'w-board-note';
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
