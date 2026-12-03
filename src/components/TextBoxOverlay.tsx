import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import DOMPurify from 'dompurify';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Copy,
  Italic,
  List,
  ListOrdered,
  Pencil,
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
  onStopEdit: (dismissEvent?: PointerEvent) => void;
  onChangeTextBox: (id: string, patch: Partial<TextBoxObject>, commitHistory?: boolean) => void;
  onDuplicateTextBox: (id: string) => void;
  onDeleteTextBox: (id: string) => void;
}

const sanitizeHtml = (raw: string) =>
  DOMPurify.sanitize(raw, {
    ALLOWED_TAGS: ['b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'br', 'div', 'p', 'span'],
    ALLOWED_ATTR: ['style'],
  });

function placeCaretAtEnd(el: HTMLElement) {
  try {
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch {
    // ignore selection errors
  }
}

const EditableTextBox: React.FC<{
  tb: TextBoxObject;
  isEditing: boolean;
  isSelected: boolean;
  isTextTool: boolean;
  canReEdit: boolean;
  allowSelectOnClick: boolean;
  isTextInteractiveTool: boolean;
  readOnly: boolean;
  viewport: ViewportTransform;
  onSelect: () => void;
  onStartEdit: () => void;
  onStopEdit: (dismissEvent?: PointerEvent) => void;
  onChange: (patch: Partial<TextBoxObject>, commitHistory?: boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}> = ({
  tb,
  isEditing,
  isSelected,
  isTextTool,
  canReEdit,
  allowSelectOnClick,
  isTextInteractiveTool,
  readOnly,
  viewport,
  onSelect,
  onStartEdit,
  onStopEdit,
  onChange,
  onDuplicate,
  onDelete,
}) => {
  const scale = viewport.scale;
  const boxContainerRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [toolbarPos, setToolbarPos] = useState<{ left: number; top: number } | null>(null);
  const dragRef = useRef<{
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    moved: boolean;
  } | null>(null);

  const isEditingActive = isEditing && isTextInteractiveTool && !readOnly;
  const showMoveResize = !isEditingActive && isSelected && isTextInteractiveTool && !readOnly;
  const isPointerInteractive =
    !readOnly && isTextInteractiveTool && (isEditingActive || isSelected || allowSelectOnClick);

  // Keep innerHTML synced when not actively typing inside this box
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (!isEditingActive) {
      const clean = sanitizeHtml(tb.htmlContent || '');
      if (el.innerHTML !== clean) {
        el.innerHTML = clean;
      }
    }
  }, [tb.htmlContent, isEditingActive]);

  // Immediately focus and place caret when entering edit mode
  useEffect(() => {
    if (!isEditingActive) return;
    const focusNow = () => {
      const el = editorRef.current;
      if (!el) return;
      if (document.activeElement !== el) {
        el.focus({ preventScroll: true });
        placeCaretAtEnd(el);
      }
    };
    focusNow();
    const raf = requestAnimationFrame(focusNow);
    return () => cancelAnimationFrame(raf);
  }, [isEditingActive]);

  // Keep portaled formatting toolbar anchored above (or below near top edge) the editing text box
  useLayoutEffect(() => {
    if (!isEditingActive) {
      setToolbarPos(null);
      return;
    }

    const updateToolbarPosition = () => {
      const boxEl = boxContainerRef.current;
      if (!boxEl) return;
      const rect = boxEl.getBoundingClientRect();
      const tbW = toolbarRef.current?.offsetWidth || 490;
      const tbH = toolbarRef.current?.offsetHeight || 38;
      const gap = 10;
      const margin = 10;

      let top = rect.top - tbH - gap;
      if (top < 48) {
        top = rect.bottom + gap;
      }
      top = Math.max(48, Math.min(window.innerHeight - tbH - margin, top));
      const left = Math.max(margin, Math.min(window.innerWidth - tbW - margin, rect.left));
      setToolbarPos({ left, top });
    };

    updateToolbarPosition();
    const raf = requestAnimationFrame(updateToolbarPosition);
    window.addEventListener('resize', updateToolbarPosition);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateToolbarPosition);
    };
  }, [isEditingActive, tb.x, tb.y, tb.width, tb.height, viewport.x, viewport.y, viewport.scale]);

  // Close editing cleanly ONLY when clicking outside this text box + its portaled formatting toolbar
  useEffect(() => {
    if (!isEditingActive) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        (boxContainerRef.current?.contains(target) || toolbarRef.current?.contains(target))
      ) {
        return;
      }
      if (editorRef.current) {
        const clean = sanitizeHtml(editorRef.current.innerHTML);
        onChange({ htmlContent: clean, plainText: editorRef.current.innerText }, true);
      }
      onStopEdit(e);
    };
    // Capture phase commits cleanly and tags the event so CanvasWorkspace won't spawn a new box on dismissal
    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
    };
  }, [isEditingActive, onChange, onStopEdit]);

  const syncEditorContent = (commitHistory: boolean) => {
    if (!editorRef.current) return;
    const clean = sanitizeHtml(editorRef.current.innerHTML);
    onChange({ htmlContent: clean, plainText: editorRef.current.innerText }, commitHistory);
  };

  const applyFormat = (cmd: string, value?: string) => {
    if (readOnly) return;
    editorRef.current?.focus({ preventScroll: true });
    document.execCommand(cmd, false, value);
    syncEditorContent(true);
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
      moved: false,
    };
  };

  const handleDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    const screenDist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
    if (screenDist > 4) {
      d.moved = true;
    }
    if (!d.moved) return;
    const dx = (e.clientX - d.startX) / scale;
    const dy = (e.clientY - d.startY) / scale;
    if (d.mode === 'move') {
      onChange({ x: d.origX + dx, y: d.origY + dy }, false);
    } else {
      onChange({ width: Math.max(80, d.origW + dx), height: Math.max(32, d.origH + dy) }, false);
    }
  };

  const handleDragEnd = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    dragRef.current = null;
    if (d.moved) {
      onChange({}, true);
    } else if (d.mode === 'move' && isTextTool && canReEdit && !readOnly) {
      // Single click on existing text with Text tool opens inline text editing directly
      onSelect();
      onStartEdit();
    }
  };

  const invScale = 1 / Math.max(0.45, scale);

  return (
    <div
      ref={boxContainerRef}
      data-textbox-id={tb.id}
      style={{
        position: 'absolute',
        left: tb.x,
        top: tb.y,
        width: tb.width,
        minHeight: tb.height,
        transform: tb.rotation ? `rotate(${tb.rotation}rad)` : undefined,
        transformOrigin: 'center center',
        pointerEvents: isPointerInteractive ? 'auto' : 'none',
        zIndex: isEditingActive ? 100 : isSelected ? 60 : tb.zIndex,
      }}
      onPointerDown={(e) => {
        if (!isPointerInteractive) return;
        e.stopPropagation();
        if (isEditingActive) return;
        if (!isTextTool && !isSelected && allowSelectOnClick) {
          onSelect();
        }
        // Track drag-to-move; on Text tool a click without drag opens text editing on pointerUp
        if (!readOnly && (isSelected || allowSelectOnClick)) {
          handleDragStart('move', e);
        }
      }}
      onPointerMove={!isEditingActive && isPointerInteractive ? handleDragMove : undefined}
      onPointerUp={!isEditingActive && isPointerInteractive ? handleDragEnd : undefined}
      onPointerCancel={!isEditingActive && isPointerInteractive ? handleDragEnd : undefined}
      onDoubleClick={(e) => {
        if (readOnly || !canReEdit) return;
        e.stopPropagation();
        onStartEdit();
      }}
      className={`rounded-md transition-colors ${
        isEditingActive
          ? 'border border-dashed border-[#C8B48A]/75'
          : showMoveResize
            ? 'border border-dashed border-[#C8B48A]/85 cursor-move select-none'
            : allowSelectOnClick
              ? `border border-transparent hover:border-dashed hover:border-[#C8B48A]/80 hover:bg-[#C8B48A]/[0.05] ${
                  isTextTool ? 'cursor-text' : 'cursor-pointer'
                } select-none`
              : ''
      }`}
    >
      {/* Floating Rich Text Formatting Toolbar portaled to body above Radial Tool Wheel & all panels */}
      {isEditingActive && typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={toolbarRef}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              left: toolbarPos?.left ?? -9999,
              top: toolbarPos?.top ?? -9999,
              visibility: toolbarPos ? 'visible' : 'hidden',
            }}
            className="fixed z-[90] flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl text-xs text-[#4B5850] dark:text-[#D5DBD6] whitespace-nowrap"
          >
          <select
            aria-label="Font family"
            value={tb.fontFamily}
            onChange={(e) => {
              const nextFont = e.target.value;
              onChange({ fontFamily: nextFont }, true);
              requestAnimationFrame(() => editorRef.current?.focus({ preventScroll: true }));
            }}
            className="bg-[#EFE9DC] dark:bg-[#141A18] text-[#1A2420] dark:text-[#F5F0E6] rounded px-1.5 py-0.5 text-[11px] outline-none max-w-[125px] cursor-pointer"
          >
            {FONT_FAMILIES.map((f) => (
              <option
                key={f.label}
                value={f.value}
                style={{ fontFamily: f.value }}
                className="bg-[#FCFBF8] dark:bg-[#1C2522] text-[#1A2420] dark:text-[#F5F0E6]"
              >
                {f.label}
              </option>
            ))}
          </select>

          <input
            type="number"
            min={10}
            max={72}
            value={tb.fontSize}
            onChange={(e) =>
              onChange({ fontSize: Math.max(10, Math.min(72, Number(e.target.value) || 16)) }, true)
            }
            className="w-11 px-1 py-0.5 text-[11px] font-sans tabular-nums rounded bg-[#EFE9DC] dark:bg-[#141A18] text-[#1A2420] dark:text-[#F5F0E6] outline-none"
            title="Font size"
          />

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('bold');
            }}
            className="p-1 rounded hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
            title="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('italic');
            }}
            className="p-1 rounded hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
            title="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('underline');
            }}
            className="p-1 rounded hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
            title="Underline"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-[#DFD7C5] dark:bg-[#2E3C37] mx-0.5" />

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('insertUnorderedList');
            }}
            className="p-1 rounded hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
            title="Bullet List"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('insertOrderedList');
            }}
            className="p-1 rounded hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
            title="Numbered List"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-[#DFD7C5] dark:bg-[#2E3C37] mx-0.5" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange({ align: 'left' }, true)}
            className={`p-1 rounded ${tb.align === 'left' ? 'bg-[#1E3B2F]/15 dark:bg-[#C8B48A]/20 text-[#1E3B2F] dark:text-[#C8B48A]' : 'hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'}`}
            title="Align left"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange({ align: 'center' }, true)}
            className={`p-1 rounded ${tb.align === 'center' ? 'bg-[#1E3B2F]/15 dark:bg-[#C8B48A]/20 text-[#1E3B2F] dark:text-[#C8B48A]' : 'hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'}`}
            title="Align center"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange({ align: 'right' }, true)}
            className={`p-1 rounded ${tb.align === 'right' ? 'bg-[#1E3B2F]/15 dark:bg-[#C8B48A]/20 text-[#1E3B2F] dark:text-[#C8B48A]' : 'hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'}`}
            title="Align right"
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>

          {/* Copy / Duplicate text box right beside alignment */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              syncEditorContent(false);
              onDuplicate();
            }}
            className="p-1 rounded hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
            title="Copy / Duplicate text"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-[#DFD7C5] dark:bg-[#2E3C37] mx-0.5" />

          <label title="Text color" className="flex items-center cursor-pointer">
            <input
              type="color"
              value={tb.color.startsWith('#') ? tb.color : '#F5F0E6'}
              onChange={(e) => onChange({ color: e.target.value }, true)}
              className="w-5 h-5 rounded cursor-pointer bg-transparent border-0"
            />
          </label>

          <select
            title="Box background"
            value={tb.backgroundColor}
            onChange={(e) => {
              onChange({ backgroundColor: e.target.value }, true);
              requestAnimationFrame(() => editorRef.current?.focus({ preventScroll: true }));
            }}
            className="bg-[#EFE9DC] dark:bg-[#141A18] text-[#1A2420] dark:text-[#F5F0E6] rounded px-1 py-0.5 text-[11px] outline-none cursor-pointer"
          >
            <option value="transparent" className="bg-[#FCFBF8] dark:bg-[#1C2522]">
              No Fill
            </option>
            <option value="rgba(28, 37, 34, 0.88)" className="bg-[#FCFBF8] dark:bg-[#1C2522]">
              Forest Card
            </option>
            <option value="rgba(245, 240, 230, 0.94)" className="bg-[#FCFBF8] dark:bg-[#1C2522]">
              Cream Card
            </option>
            <option value="rgba(200, 180, 138, 0.22)" className="bg-[#FCFBF8] dark:bg-[#1C2522]">
              Sand Tint
            </option>
            <option value="rgba(127, 140, 106, 0.20)" className="bg-[#FCFBF8] dark:bg-[#1C2522]">
              Sage Tint
            </option>
          </select>

          <button
            type="button"
            onClick={onDelete}
            title="Delete text box"
            className="p-1 rounded text-red-500 hover:bg-red-500/15"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>,
        document.body
      )}

      {/* Compact Edit button shown ONLY when re-selected via Lasso / Select tool */}
      {showMoveResize && canReEdit && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ transform: `scale(${invScale})`, transformOrigin: 'bottom right' }}
          className="absolute -top-8 right-0 flex items-center gap-1 z-50"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onStartEdit();
            }}
            title="Edit text"
            className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1E3B2F] hover:bg-[#284D3E] dark:bg-[#C8B48A] dark:hover:bg-[#D5C198] text-[#F5F0E6] dark:text-[#141918] text-[11px] shadow-md transition-colors"
          >
            <Pencil className="w-3 h-3" />
            <span>Edit</span>
          </button>
        </div>
      )}

      {/* Editable Content Area — clean cursor only while typing, Nunito Sans Regular default */}
      <div
        ref={editorRef}
        contentEditable={isEditingActive}
        suppressContentEditableWarning
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            syncEditorContent(true);
            onStopEdit();
          }
        }}
        onInput={(e) => {
          const el = e.currentTarget;
          const clean = sanitizeHtml(el.innerHTML);
          onChange({ htmlContent: clean, plainText: el.innerText }, false);
        }}
        onBlur={() => {
          if (isEditingActive && editorRef.current) {
            syncEditorContent(true);
          }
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
        className={`w-full px-1.5 py-1 rounded-md outline-none font-normal break-words [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 ${
          isEditingActive
            ? 'cursor-text'
            : showMoveResize
              ? 'cursor-move pointer-events-none'
              : allowSelectOnClick
                ? 'pointer-events-none'
                : ''
        }`}
      />

      {/* Bottom-right resize handle — shown in editing or move & resize mode */}
      {(showMoveResize || isEditingActive) && (
        <div
          onPointerDown={(e) => handleDragStart('resize', e)}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          title="Drag to resize text box"
          className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-[#FCFBF8] border-2 border-[#C8B48A] cursor-nwse-resize shadow"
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
  onDuplicateTextBox,
  onDeleteTextBox,
}) => {
  const isTextTool = activeTool === 'text';
  const isTextInteractiveTool = activeTool === 'text' || activeTool === 'select' || activeTool === 'lasso';
  const canReEdit = !readOnly && isTextInteractiveTool;
  const allowSelectOnClick = activeTool === 'select' || activeTool === 'text';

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
            isTextTool={isTextTool}
            canReEdit={canReEdit}
            allowSelectOnClick={allowSelectOnClick}
            isTextInteractiveTool={isTextInteractiveTool}
            readOnly={readOnly}
            viewport={viewport}
            onSelect={() => onSelectText(tb.id)}
            onStartEdit={() => onStartEdit(tb.id)}
            onStopEdit={onStopEdit}
            onChange={(patch, commit) => onChangeTextBox(tb.id, patch, commit)}
            onDuplicate={() => onDuplicateTextBox(tb.id)}
            onDelete={() => onDeleteTextBox(tb.id)}
          />
        ))}
      </div>
    </div>
  );
};
