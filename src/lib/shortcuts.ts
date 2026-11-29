import type { ShortcutAction, ShortcutMap } from '../types';

export function formatKeyEventToCombo(e: KeyboardEvent): string | null {
  const key = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return null;

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey && key.length > 1) parts.push('Shift');
  else if (e.shiftKey && /^[a-zA-Z]$/.test(key)) parts.push('Shift');

  let normalized = key;
  if (key === ' ') normalized = 'Space';
  else if (key === '+') normalized = '=';
  else if (key.length === 1) normalized = key.toUpperCase();

  parts.push(normalized);
  return parts.join('+');
}

export function matchShortcut(e: KeyboardEvent, shortcuts: ShortcutMap): ShortcutAction | null {
  const combo = formatKeyEventToCombo(e);
  if (!combo) return null;

  // Match exact combo first (case-insensitive)
  const lower = combo.toLowerCase();
  for (const [action, binding] of Object.entries(shortcuts)) {
    if (binding.toLowerCase() === lower) {
      return action as ShortcutAction;
    }
  }
  // Support '+' key as zoomIn alias
  if (e.key === '+' && shortcuts.zoomIn === '=') {
    return 'zoomIn';
  }
  // Support Backspace as deleteSelected alias
  if (e.key === 'Backspace' && !e.ctrlKey && !e.metaKey && shortcuts.deleteSelected === 'Delete') {
    return 'deleteSelected';
  }
  return null;
}

export const SHORTCUT_LABELS: Record<ShortcutAction, string> = {
  undo: 'Undo',
  redo: 'Redo',
  copy: 'Copy Selection',
  paste: 'Paste',
  cut: 'Cut Selection',
  selectAll: 'Select All Objects',
  save: 'Force Save Now',
  toolPen: 'Normal Pen',
  toolPencil: 'Pencil',
  toolFountain: 'Fountain Pen',
  toolBrush: 'Brush Pen',
  toolHighlighter: 'Highlighter',
  toolLaser: 'Laser Pointer',
  toolEraser: 'Stroke Eraser',
  toolPartialEraser: 'Partial Eraser',
  toolLasso: 'Lasso Selection',
  toolSelect: 'Object Select',
  toolText: 'Text Tool',
  toolShape: 'Manual Shape Tool',
  zoomIn: 'Zoom In',
  zoomOut: 'Zoom Out',
  zoomReset: 'Reset Zoom (100%)',
  deleteSelected: 'Delete Selection',
  escape: 'Clear Selection / Exit Tool',
  search: 'Global Search',
};
