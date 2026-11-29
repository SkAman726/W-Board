import React, { useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  List,
  ListOrdered,
  Trash2,
  Underline,
} from 'lucide-react';
import type { CanvasToolType, TextBoxObject, ViewportTransform } from '../types';
import { FONT_FAMILIES } from '../lib/defaults';

interface TextBoxOverlayProps {
  textBoxes: TextBoxObject[];
  viewport: ViewportTransform;
  activeTool: CanvasToolType;
  editingTextId: string | null;
  selectedTextIds: Set<string>;
  readOnly: boolean;
  onSelectText: (id: string) => void;
  onStartEdit: (id: string) => void;
  onStopEdit: () => void;
  onChangeTextBox: (id: string, patch: Partial<TextBoxObject>, commitHistory?: boolean) => void;
  onDeleteTextBox: (id: string) => void;
}

const sanitizeHtml = (raw: string) =>
  DOMPurify.sanitize(raw, {
    ALLOWED_TAGS: ['b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'br', 'div', 'p', 'span'],
    ALLOWED_ATTR: ['style'],
  });

const EditableTextBox: React.FC<{
  tb: TextBoxObject;
  isEditing: boolean;
  isSelected: boolean;
  interactive: boolean;
  readOnly: boolean;
  scale: number;
  onSelect: () => void;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onChange: (patch: Partial<TextBoxObject>, commitHistory?: boolean) => void;
  onDelete: () => void;
}> = ({
  tb,
  isEditing,
  isSelected,
  interactive,
  readOnly,
  scale,
  onSelect,
  onStartEdit,
  onStopEdit,
  onChange,
  onDelete,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ mode: 'move' | 'resize'; startX: number; startY: number; origX: number; origY: number; origW: number; origH: number } | null>(null);

  // Keep innerHTML synced when not actively typing inside this box
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (!isEditing) {
      const clean = sanitizeHtml(tb.htmlContent || '');
      if (el.innerHTML !== clean) {
        el.innerHTML = clean;
      }
    }
  }, [tb.htmlContent, isEditing]);

  useEffect(() => {
    if (isEditing && editorRef.current) {
      editorRef.current.focus();
    }
  }, [isEditing]);

  const applyFormat = (cmd: string, value?: string) => {
    if (readOnly) return;
    document.execCommand(cmd, false, value);
    if (editorRef.current) {
      const clean = sanitizeHtml(editorRef.current.innerHTML);
      onChange({ htmlContent: clean, plainText: editorRef.current.innerText }, true);
    }
  };

  const handleDragStart = (mode: 'move' | 'resize', e: React.PointerEvent) => {
    if (readOnly) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: tb.x,
      origY: tb.y,
      origW: tb.width,
      origH: tb.height,
    };
  };

  const handleDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    const dx = (e.clientX - d.startX) / scale;
    const dy = (e.clientY - d.startY) / scale;
    if (d.mode === 'move') {
      onChange({ x: d.origX + dx, y: d.origY + dy }, false);
    } else {
      onChange({ width: Math.max(110, d.origW + dx), height: Math.max(40, d.origH + dy) }, false);
    }
  };

  const handleDragEnd = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    dragRef.current = null;
    onChange({}, true);
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: tb.x,
        top: tb.y,
        width: tb.width,
        minHeight: tb.height,
        transform: tb.rotation ? `rotate(${tb.rotation}rad)` : undefined,
        transformOrigin: 'center center',
        pointerEvents: interactive || isEditing ? 'auto' : 'none',
        zIndex: isEditing ? 100 : tb.zIndex,
      }}
      onPointerDown={(e) => {
        if (!interactive && !isEditing) return;
        e.stopPropagation();
        onSelect();
      }}
      onDoubleClick={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        onStartEdit();
      }}
      className={`rounded-md transition-shadow ${
        isEditing
          ? 'ring-2 ring-blue-500 shadow-lg'
          : isSelected
            ? 'ring-1 ring-blue-500/80'
            : interactive
              ? 'hover:ring-1 hover:ring-slate-400/50'
              : ''
      }`}
    >
      {/* Floating Rich Text Formatting Toolbar when editing */}
      {isEditing && !readOnly && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ transform: `scale(${1 / Math.max(0.45, scale)})`, transformOrigin: 'bottom left' }}
          className="absolute -top-11 left-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#1A1F2B] border border-slate-200 dark:border-[#2D3548] shadow-xl text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap z-50"
        >
          <select
            value={tb.fontFamily}
            onChange={(e) => onChange({ fontFamily: e.target.value }, true)}
            className="bg-slate-100 dark:bg-[#12151E] rounded px-1.5 py-0.5 text-[11px] outline-none max-w-[100px]"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          <input
            type="number"
            min={10}
            max={72}
            value={tb.fontSize}
            onChange={(e) => onChange({ fontSize: Math.max(10, Math.min(72, Number(e.target.value) || 15)) }, true)}
            className="w-11 px-1 py-0.5 text-[11px] font-mono tabular-nums rounded bg-slate-100 dark:bg-[#12151E] outline-none"
            title="Font size"
          />

          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyFormat('bold'); }} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#252B3B]" title="Bold">
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyFormat('italic'); }} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#252B3B]" title="Italic">
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyFormat('underline'); }} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#252B3B]" title="Underline">
            <Underline className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-slate-200 dark:bg-[#2D3548] mx-0.5" />

          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyFormat('insertUnorderedList'); }} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#252B3B]" title="Bullet List">
            <List className="w-3.5 h-3.5" />
          </button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); applyFormat('insertOrderedList'); }} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#252B3B]" title="Numbered List">
            <ListOrdered className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-slate-200 dark:bg-[#2D3548] mx-0.5" />

          <button type="button" onClick={() => onChange({ align: 'left' }, true)} className={`p-1 rounded ${tb.align === 'left' ? 'bg-blue-600/20 text-blue-500' : 'hover:bg-slate-100 dark:hover:bg-[#252B3B]'}`} title="Align left">
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => onChange({ align: 'center' }, true)} className={`p-1 rounded ${tb.align === 'center' ? 'bg-blue-600/20 text-blue-500' : 'hover:bg-slate-100 dark:hover:bg-[#252B3B]'}`} title="Align center">
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => onChange({ align: 'right' }, true)} className={`p-1 rounded ${tb.align === 'right' ? 'bg-blue-600/20 text-blue-500' : 'hover:bg-slate-100 dark:hover:bg-[#252B3B]'}`} title="Align right">
            <AlignRight className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-slate-200 dark:bg-[#2D3548] mx-0.5" />

          <label title="Text color" className="flex items-center cursor-pointer">
            <input
              type="color"
              value={tb.color.startsWith('#') ? tb.color : '#F1F5F9'}
              onChange={(e) => onChange({ color: e.target.value }, true)}
              className="w-5 h-5 rounded cursor-pointer bg-transparent border-0"
            />
          </label>

          <select
            title="Box background"
            value={tb.backgroundColor}
            onChange={(e) => onChange({ backgroundColor: e.target.value }, true)}
            className="bg-slate-100 dark:bg-[#12151E] rounded px-1 py-0.5 text-[11px] outline-none"
          >
            <option value="transparent">No Fill</option>
            <option value="rgba(26, 31, 43, 0.85)">Dark Card</option>
            <option value="rgba(255, 255, 255, 0.92)">White Card</option>
            <option value="rgba(254, 240, 138, 0.22)">Sticky Yellow</option>
            <option value="rgba(59, 130, 246, 0.16)">Cobalt Tint</option>
          </select>

          <button
            type="button"
            onClick={onDelete}
            title="Delete text box"
            className="p-1 rounded text-red-500 hover:bg-red-500/15"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Drag handle bar when selected or editing */}
      {(isEditing || isSelected) && !readOnly && (
        <div
          onPointerDown={(e) => handleDragStart('move', e)}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          title="Drag to move text box"
          className="h-3.5 w-full cursor-move flex items-center justify-center bg-blue-600/15 rounded-t-md"
        >
          <span className="w-8 h-1 rounded-full bg-blue-500/60" />
        </div>
      )}

      {/* Editable Content Area */}
      <div
        ref={editorRef}
        contentEditable={isEditing && !readOnly}
        suppressContentEditableWarning
        onInput={(e) => {
          const el = e.currentTarget;
          const clean = sanitizeHtml(el.innerHTML);
          onChange({ htmlContent: clean, plainText: el.innerText }, false);
        }}
        onBlur={() => {
          if (isEditing && editorRef.current) {
            const clean = sanitizeHtml(editorRef.current.innerHTML);
            onChange({ htmlContent: clean, plainText: editorRef.current.innerText }, true);
          }
          onStopEdit();
        }}
        style={{
          fontFamily: tb.fontFamily,
          fontSize: `${tb.fontSize}px`,
          color: tb.color,
          backgroundColor: tb.backgroundColor,
          textAlign: tb.align,
          lineHeight: 1.48,
          minHeight: tb.height,
        }}
        className="w-full px-2.5 py-1.5 rounded-md outline-none break-words [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
      />

      {/* Bottom-right resize handle */}
      {(isEditing || isSelected) && !readOnly && (
        <div
          onPointerDown={(e) => handleDragStart('resize', e)}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          title="Drag to resize text box"
          className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-blue-600 border-2 border-white cursor-nwse-resize shadow"
        />
      )}
    </div>
  );
};

export const TextBoxOverlay: React.FC<TextBoxOverlayProps> = ({
  textBoxes,
  viewport,
  activeTool,
  editingTextId,
  selectedTextIds,
  readOnly,
  onSelectText,
  onStartEdit,
  onStopEdit,
  onChangeTextBox,
  onDeleteTextBox,
}) => {
  const interactive = activeTool === 'text' || activeTool === 'select';

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
      <div
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
          transformOrigin: '0 0',
          position: 'absolute',
          top: 0,
          left: 0,
        }}
      >
        {textBoxes.map((tb) => (
          <EditableTextBox
            key={tb.id}
            tb={tb}
            isEditing={editingTextId === tb.id}
            isSelected={selectedTextIds.has(tb.id)}
            interactive={interactive}
            readOnly={readOnly}
            scale={viewport.scale}
            onSelect={() => onSelectText(tb.id)}
            onStartEdit={() => onStartEdit(tb.id)}
            onStopEdit={onStopEdit}
            onChange={(patch, commit) => onChangeTextBox(tb.id, patch, commit)}
            onDelete={() => onDeleteTextBox(tb.id)}
          />
        ))}
      </div>
    </div>
  );
};
