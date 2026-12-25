import React, { useEffect, useRef, useState } from 'react';
import { ImageOff, Maximize2, Pencil, RotateCw } from 'lucide-react';
import { STICKER_MAP } from '../data/stickers';
import { useIsMobile } from '../hooks/useIsMobile';
import type {
  CanvasItem,
  DoodleMode,
  DoodleStroke,
  NoteCanvasItem,
  PhotoAspect,
  PhotoCanvasItem,
  PhotoFilter,
  ScrapbookPage,
  TextCanvasItem,
} from '../types/scrapbook';
import { uid } from '../utils/imageUtils';

interface ScrapbookPageCanvasProps {
  page: ScrapbookPage;
  readOnly?: boolean;
  selectedItemId?: string | null;
  doodleMode?: boolean;
  doodleEraser?: boolean;
  doodleColor?: string;
  doodlePenMode?: DoodleMode;
  onSelectItem?: (id: string | null) => void;
  onUpdatePage?: (next: ScrapbookPage) => void;
  pageNumber?: number;
  compact?: boolean;
  onCanvasMount?: (el: HTMLDivElement | null) => void;
}

const PAPER_CLASSES: Record<ScrapbookPage['paperStyle'], string> = {
  kraft: 'paper-kraft',
  dotted: 'paper-dotted',
  lined: 'paper-lined',
  grid: 'paper-grid',
  parchment: 'paper-parchment',
};

const NOTE_BG: Record<NoteCanvasItem['paperColor'], string> = {
  butter: 'bg-[#FFF3B0] border-[#E6D172]',
  blush: 'bg-[#FCE0DF] border-[#E8B2AF]',
  sage: 'bg-[#DCECE0] border-[#AAC6B1]',
  kraft: 'bg-[#E9D3B4] border-[#C5A479]',
  sky: 'bg-[#DCEEF7] border-[#A7CCE0]',
};

const PHOTO_FILTERS: Record<PhotoFilter, string> = {
  none: '',
  warm: 'sepia(0.18) saturate(1.18) brightness(1.03) contrast(0.98)',
  vintage: 'sepia(0.42) contrast(0.92) brightness(1.02) saturate(0.84)',
  bw: 'grayscale(1) contrast(1.12)',
  pastel: 'saturate(0.88) brightness(1.07) contrast(0.92)',
};

const PHOTO_ASPECT_CLASS: Record<PhotoAspect, string> = {
  '4/3': 'aspect-[4/3]',
  '1/1': 'aspect-square',
  '3/4': 'aspect-[3/4]',
  arch: 'aspect-[3/4] rounded-t-full',
};

const TEXT_FONT_CLASS: Record<TextCanvasItem['fontStyle'], string> = {
  hand: 'font-hand text-xl sm:text-2xl leading-tight',
  display: 'font-display text-base sm:text-lg font-bold leading-snug',
  sans: 'text-xs sm:text-sm font-semibold leading-snug tracking-wide',
};

type DragKind = 'move' | 'resize' | 'rotate';

interface DragOverride {
  itemId: string;
  x?: number;
  y?: number;
  width?: number;
  rotation?: number;
}

export const ScrapbookPageCanvas: React.FC<ScrapbookPageCanvasProps> = ({
  page,
  readOnly = false,
  selectedItemId = null,
  doodleMode = false,
  doodleEraser = false,
  doodleColor = '#C86D51',
  doodlePenMode = 'pen',
  onSelectItem,
  onUpdatePage,
  pageNumber,
  compact = false,
  onCanvasMount,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pageRef = useRef(page);
  const onUpdatePageRef = useRef(onUpdatePage);

  useEffect(() => {
    pageRef.current = page;
    onUpdatePageRef.current = onUpdatePage;
  }, [page, onUpdatePage]);

  const dragCleanupRef = useRef<(() => void) | null>(null);
  const dragOverrideRef = useRef<DragOverride | null>(null);

  const [dragOverride, setDragOverride] = useState<DragOverride | null>(null);
  const [activeDoodle, setActiveDoodle] = useState<DoodleStroke | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const isCompact = useIsMobile(compact);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      dragOverrideRef.current = null;
    };
  }, []);

  const setRefs = (el: HTMLDivElement | null) => {
    containerRef.current = el;
    onCanvasMount?.(el);
  };

  const adjust = (e: React.KeyboardEvent, id: string, field: 'width' | 'rotation') => {
    e.stopPropagation();
    const delta = ['ArrowUp', 'ArrowRight', 'Enter', ' '].includes(e.key) ? 1 :
      ['ArrowDown', 'ArrowLeft'].includes(e.key) ? -1 : 0;
    if (!delta || readOnly || doodleMode || doodleEraser) return;
    e.preventDefault();
    const page = pageRef.current;
    const [min, max] = field === 'width' ? [10, 88] : [-40, 40];
    onUpdatePageRef.current?.({
      ...page,
      items: page.items.map((it) => it.id !== id ? it : {
        ...it, [field]: Math.min(max, Math.max(min, it[field] + delta * (e.shiftKey ? 5 : 1))),
      }),
    });
  };

  const startPointerAction = (e: React.PointerEvent, item: CanvasItem, kind: DragKind) => {
    if (readOnly || doodleMode || doodleEraser) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectItem?.(item.id);

    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    dragCleanupRef.current?.();
    dragCleanupRef.current = null;

    const activePointerId = e.pointerId;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = item.x;
    const startY = item.y;
    const startWidth = item.width;
    const startRotation = item.rotation;

    // For rotation center & delta-angle calculation (handles both top & bottom rotate handles cleanly)
    const itemBox = (kind === 'move' ? e.currentTarget : e.currentTarget.parentElement!).getBoundingClientRect();
    const centerPxX = itemBox.left + itemBox.width / 2;
    const centerPxY = itemBox.top + itemBox.height / 2;
    const startPointerAngle =
      Math.atan2(startClientY - centerPxY, startClientX - centerPxX) * (180 / Math.PI);

    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      let next: DragOverride | null = null;
      if (kind === 'move') {
        const dxPct = ((ev.clientX - startClientX) / rect.width) * 100;
        const dyPct = ((ev.clientY - startClientY) / rect.height) * 100;
        const nextX = Math.max(-8, Math.min(88, startX + dxPct));
        const nextY = Math.max(-4, Math.min(88, startY + dyPct));
        next = { itemId: item.id, x: nextX, y: nextY };
      } else if (kind === 'resize') {
        const dxPct = ((ev.clientX - startClientX) / rect.width) * 100;
        const nextWidth = Math.max(10, Math.min(88, startWidth + dxPct));
        next = { itemId: item.id, width: nextWidth };
      } else if (kind === 'rotate') {
        const curAngle =
          Math.atan2(ev.clientY - centerPxY, ev.clientX - centerPxX) * (180 / Math.PI);
        let delta = curAngle - startPointerAngle;
        while (delta > 180) delta -= 360;
        while (delta < -180) delta += 360;
        const clamped = Math.max(-40, Math.min(40, Math.round(startRotation + delta)));
        next = { itemId: item.id, rotation: clamped };
      }
      if (next) {
        dragOverrideRef.current = next;
        setDragOverride(next);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };

    const handleUp = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      cleanup();
      dragCleanupRef.current = null;
      const finalOverride = dragOverrideRef.current;
      dragOverrideRef.current = null;
      setDragOverride(null);

      if (finalOverride && onUpdatePageRef.current) {
        const latestPage = pageRef.current;
        onUpdatePageRef.current({
          ...latestPage,
          items: latestPage.items.map((cur) =>
            cur.id === finalOverride.itemId
              ? {
                  ...cur,
                  x: finalOverride.x ?? cur.x,
                  y: finalOverride.y ?? cur.y,
                  width: finalOverride.width ?? cur.width,
                  rotation: finalOverride.rotation ?? cur.rotation,
                }
              : cur,
          ),
        });
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  // Freehand doodle drawing
  const getNormalizedPoint = (e: React.PointerEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (readOnly) return;
    if (!doodleMode || doodleEraser) {
      if (!doodleEraser) onSelectItem?.(null);
      return;
    }
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
    const pt = getNormalizedPoint(e);
    const widthMap: Record<DoodleMode, number> = {
      pen: 0.65,
      marker: 1.25,
      highlighter: 2.8,
      dashed: 0.85,
    };
    setActiveDoodle({
      id: uid('doodle'),
      points: [pt],
      color: doodleColor,
      width: widthMap[doodlePenMode],
      mode: doodlePenMode,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (!doodleMode || !activeDoodle) return;
    const pt = getNormalizedPoint(e);
    setActiveDoodle((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
  };

  const handleCanvasPointerUp = () => {
    if (!doodleMode || !activeDoodle) {
      setActiveDoodle(null);
      return;
    }
    const latestPage = pageRef.current;
    if (activeDoodle.points.length > 1 && onUpdatePageRef.current) {
      onUpdatePageRef.current({
        ...latestPage,
        doodles: [...(latestPage.doodles || []), activeDoodle],
      });
    }
    setActiveDoodle(null);
  };

  const renderPhotoImg = (item: PhotoCanvasItem, filterCss?: string) => {
    const imgKey = `${item.id}:${item.imageUrl}`;
    if (brokenImages[imgKey]) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-[#EAE0D0] text-[#5A473A] p-2 text-center gap-1">
          <ImageOff className="w-5 h-5 opacity-70" aria-hidden="true" />
          <span className="font-hand text-xs leading-tight">Photo unavailable</span>
        </div>
      );
    }
    return (
      <img
        src={item.imageUrl}
        alt={item.caption || 'Memory'}
        crossOrigin={item.imageUrl.startsWith('https://') ? 'anonymous' : undefined}
        draggable={false}
        style={{ filter: filterCss }}
        onError={() =>
          setBrokenImages((prev) => (prev[imgKey] ? prev : { ...prev, [imgKey]: true }))
        }
        className="w-full h-full object-cover select-none"
      />
    );
  };

  const renderPhotoFrame = (item: PhotoCanvasItem) => {
    const aspectClass = PHOTO_ASPECT_CLASS[item.aspectRatio ?? '4/3'];
    const filterCss = PHOTO_FILTERS[item.photoFilter ?? 'none'] || undefined;

    switch (item.frameStyle) {
      case 'polaroid':
        return (
          <div className="bg-[#FFFDF9] p-2 pb-5 sm:p-2.5 sm:pb-6 rounded-[3px] shadow-[0_6px_18px_rgba(45,30,15,0.22)] border border-[#E5D7C3]">
            <div className={`overflow-hidden bg-[#EAE0D0] ${aspectClass}`}>
              {renderPhotoImg(item, filterCss)}
            </div>
            {item.caption && (
              <p className="font-hand text-center text-[#382B22] text-sm sm:text-base leading-tight mt-1.5 px-1 break-words">
                {item.caption}
              </p>
            )}
          </div>
        );

      case 'washi':
        return (
          <div className="relative bg-[#FFFDF9] p-1.5 sm:p-2 rounded-[2px] shadow-[0_5px_14px_rgba(45,30,15,0.18)] border border-[#E5D7C3]">
            {/* Top-left & top-right washi tapes */}
            <div
              className="absolute -top-2 -left-2 w-10 h-3.5 -rotate-25 opacity-85 shadow-xs pointer-events-none z-10"
              style={{ backgroundColor: item.tapeColor || '#F4B6B6' }}
            />
            <div
              className="absolute -top-2 -right-2 w-10 h-3.5 rotate-25 opacity-85 shadow-xs pointer-events-none z-10"
              style={{ backgroundColor: item.tapeColor || '#A9CBB7' }}
            />
            <div className={`overflow-hidden bg-[#EAE0D0] ${aspectClass}`}>
              {renderPhotoImg(item, filterCss)}
            </div>
            {item.caption && (
              <p className="font-hand text-center text-[#5A473A] text-xs sm:text-sm leading-tight mt-1 px-1 break-words">
                {item.caption}
              </p>
            )}
          </div>
        );

      case 'torn':
        return (
          <div className="drop-shadow-[0_6px_12px_rgba(45,30,15,0.22)]">
            <div className="bg-[#F6E9D2] p-2 sm:p-2.5 frame-torn">
              <div className={`overflow-hidden bg-[#DFCBB0] ${aspectClass}`}>
                {renderPhotoImg(item, filterCss)}
              </div>
              {item.caption && (
                <p className="font-hand text-center text-[#4A382C] text-xs sm:text-sm leading-tight mt-1.5 pb-1 break-words">
                  {item.caption}
                </p>
              )}
            </div>
          </div>
        );

      case 'stamp':
        return (
          <div className="bg-[#FFFDF8] p-2.5 border-2 border-dashed border-[#C86D51]/70 shadow-[0_5px_15px_rgba(45,30,15,0.18)]">
            <div className={`overflow-hidden border border-[#D4BC96] ${aspectClass}`}>
              {renderPhotoImg(item, filterCss)}
            </div>
            <div className="flex items-center justify-between mt-1 px-0.5 gap-1">
              <span className="font-hand text-xs sm:text-sm text-[#382B22] break-words min-w-0">
                {item.caption || 'Yapak Memory'}
              </span>
              <span className="text-[9px] font-bold tracking-wider text-[#9B4228] shrink-0">
                PH • 26
              </span>
            </div>
          </div>
        );

      case 'film':
        return (
          <div className="bg-[#2B231E] px-2.5 py-2 rounded-[3px] shadow-[0_6px_18px_rgba(25,18,12,0.3)] border border-[#473A32]">
            <div className="flex justify-between mb-1 px-0.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <span key={idx} className="w-1.5 h-1 rounded-[1px] bg-[#EFE3CF]/70" />
              ))}
            </div>
            <div className={`overflow-hidden bg-black ${aspectClass}`}>
              {renderPhotoImg(item, filterCss)}
            </div>
            <div className="flex justify-between mt-1 px-0.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <span key={idx} className="w-1.5 h-1 rounded-[1px] bg-[#EFE3CF]/70" />
              ))}
            </div>
            {item.caption && (
              <p className="font-hand text-center text-[#F6EFE2] text-xs sm:text-sm leading-tight mt-1 break-words">
                {item.caption}
              </p>
            )}
          </div>
        );
    }
  };

  const visibleActiveDoodle = doodleMode && !doodleEraser ? activeDoodle : null;
  const allDoodles = [...(page.doodles || []), ...(visibleActiveDoodle ? [visibleActiveDoodle] : [])];
  const highlighterDoodles = allDoodles.filter((d) => d.mode === 'highlighter');
  const foregroundDoodles = allDoodles.filter((d) => d.mode !== 'highlighter');

  return (
    <div
      ref={setRefs}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      className={`relative isolate w-full overflow-hidden select-none rounded-md shadow-inner ${
        isCompact ? 'aspect-[4/5]' : 'aspect-[3/4]'
      } ${PAPER_CLASSES[page.paperStyle]} ${
        doodleMode ? 'cursor-crosshair touch-none' : doodleEraser ? 'cursor-not-allowed' : ''
      }`}
    >
      {/* Inline Editable Page Header Label */}
      <div
        onPointerDown={(e) => {
          if (!readOnly && onUpdatePage) e.stopPropagation();
        }}
        className="absolute top-2.5 left-4 right-4 z-[2] flex items-center justify-between gap-2 border-b border-[#8C735B]/25 pb-1"
      >
        {!readOnly && editingTitle ? (
          <input
            type="text"
            autoFocus
            value={page.title ?? ''}
            onChange={(e) => onUpdatePage?.({ ...page, title: e.target.value })}
            onBlur={() => setEditingTitle(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false);
            }}
            placeholder="Page title..."
            className="flex-1 bg-[#FFFDF8]/95 rounded px-1.5 py-0.5 font-hand text-base sm:text-lg font-bold text-[#382B22] placeholder:text-[#6E5A4B] outline-none border border-[#9B4228]"
          />
        ) : (
          <button
            type="button"
            disabled={readOnly}
            aria-label={readOnly ? undefined : 'Edit page title'}
            onClick={() => {
              if (!readOnly) setEditingTitle(true);
            }}
            className={`group flex items-center gap-1 min-w-0 text-left ${
              readOnly ? 'pointer-events-none' : 'cursor-pointer'
            }`}
          >
            <span className="font-hand text-base sm:text-lg font-bold text-[#5A473A] truncate">
              {page.title || (readOnly ? '' : 'Tap to name this page...')}
            </span>
            {!readOnly && (
              <Pencil className="w-3 h-3 text-[#6E5A4B] group-hover:text-[#9B4228] shrink-0" aria-hidden="true" />
            )}
          </button>
        )}

        {pageNumber !== undefined && (
          <span className="text-[10px] font-semibold tracking-wider text-[#5A473A] shrink-0 pointer-events-none">
            p.{pageNumber}
          </span>
        )}
      </div>

      {/* Background Highlighter Strokes (sit behind photos/notes; individual paths catch clicks when erasing) */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full z-[1] pointer-events-none"
      >
        {highlighterDoodles.map((stroke) => {
          const d = stroke.points
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
            .join(' ');
          return (
            <path
              key={stroke.id}
              d={d}
              fill="none"
              stroke={stroke.color}
              strokeWidth={stroke.width}
              strokeOpacity={0.38}
              strokeLinecap="round"
              strokeLinejoin="round"
              onClick={(e) => {
                if (!doodleEraser || !onUpdatePageRef.current) return;
                e.stopPropagation();
                const latestPage = pageRef.current;
                onUpdatePageRef.current({
                  ...latestPage,
                  doodles: (latestPage.doodles || []).filter((s) => s.id !== stroke.id),
                });
              }}
              className={doodleEraser ? 'pointer-events-auto cursor-pointer hover:stroke-red-600' : 'pointer-events-none'}
            />
          );
        })}
      </svg>

      {/* Items */}
      {page.items.map((rawItem) => {
        const item =
          dragOverride?.itemId === rawItem.id
            ? {
                ...rawItem,
                x: dragOverride.x ?? rawItem.x,
                y: dragOverride.y ?? rawItem.y,
                width: dragOverride.width ?? rawItem.width,
                rotation: dragOverride.rotation ?? rawItem.rotation,
              }
            : rawItem;
        const isSelected = !readOnly && selectedItemId === item.id;
        return (
          <div
            key={item.id}
            tabIndex={readOnly || doodleMode || doodleEraser ? undefined : 0}
            aria-label={
              item.type === 'photo'
                ? `Photo: ${item.caption || 'Memory'}`
                : item.type === 'note'
                  ? `Note: ${item.text.slice(0, 40)}`
                  : item.type === 'text'
                    ? `Text: ${item.text.slice(0, 40)}`
                    : `Sticker: ${item.label || item.stickerId}`
            }
            onPointerDown={(e) => startPointerAction(e, item, 'move')}
            onKeyDown={(e) => {
              if (readOnly || doodleMode || doodleEraser) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectItem?.(item.id);
              } else if (
                isSelected &&
                ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
              ) {
                e.preventDefault();
                const step = e.shiftKey ? 5 : 2;
                const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
                const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
                const latestPage = pageRef.current;
                onUpdatePageRef.current?.({
                  ...latestPage,
                  items: latestPage.items.map((it) =>
                    it.id === item.id
                      ? {
                          ...it,
                          x: Math.max(-8, Math.min(88, it.x + dx)),
                          y: Math.max(-4, Math.min(88, it.y + dy)),
                        }
                      : it,
                  ),
                });
              }
            }}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              width: `${item.width}%`,
              transform: `rotate(${item.rotation}deg)`,
              zIndex: item.zIndex,
              touchAction: readOnly ? 'auto' : 'none',
            }}
            className={`absolute ${
              readOnly ? '' : 'cursor-grab active:cursor-grabbing'
            } ${isSelected ? 'ring-2 ring-[#C86D51] ring-offset-2 ring-offset-transparent rounded-sm' : ''}`}
          >
            {item.type === 'photo' && renderPhotoFrame(item)}

            {item.type === 'sticker' && (
              <div className="drop-shadow-[0_3px_6px_rgba(45,30,15,0.18)]">
                {STICKER_MAP[item.stickerId]?.render('w-full h-auto pointer-events-none', item.label)}
              </div>
            )}

            {item.type === 'note' && (
              <div
                className={`p-2.5 sm:p-3 rounded-[4px] border shadow-[0_4px_12px_rgba(45,30,15,0.14)] ${
                  NOTE_BG[item.paperColor]
                }`}
              >
                <p className="font-hand text-[#382B22] text-sm sm:text-base leading-snug whitespace-pre-wrap break-words">
                  {item.text}
                </p>
              </div>
            )}

            {item.type === 'text' && (
              <div className="px-1 py-0.5">
                <p
                  style={{
                    color: item.color,
                    textAlign: item.align ?? 'center',
                  }}
                  className={`${TEXT_FONT_CLASS[item.fontStyle]} whitespace-pre-wrap break-words drop-shadow-[0_1px_1px_rgba(255,253,248,0.65)]`}
                >
                  {item.text}
                </p>
              </div>
            )}

            {/* Selection Handles */}
            {isSelected && (
              <>
                <button
                  type="button"
                  title="Rotate"
                  aria-label="Rotate item with arrow keys"
                  onKeyDown={(e) => adjust(e, item.id, 'rotation')}
                  onPointerDown={(e) => startPointerAction(e, item, 'rotate')}
                  className={`absolute left-1/2 -translate-x-1/2 rounded-full bg-[#2F5233] text-white flex items-center justify-center shadow-md cursor-ew-resize ${
                    item.y < 10 ? '-bottom-3.5' : '-top-7'
                  } w-8 h-8 after:absolute after:-inset-1.5 after:rounded-full`}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Resize"
                  aria-label="Resize item with arrow keys"
                  onKeyDown={(e) => adjust(e, item.id, 'width')}
                  onPointerDown={(e) => startPointerAction(e, item, 'resize')}
                  className="absolute -bottom-3 -right-3 rounded-full bg-[#A84D33] text-white flex items-center justify-center shadow-md cursor-nwse-resize w-8 h-8 after:absolute after:-inset-1.5 after:rounded-full"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
              </>
            )}
          </div>
        );
      })}

      {/* Foreground Pen / Marker / Dashed SVG overlay (pointer-events-none container so highlighter behind still receives erase clicks) */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full z-[40] pointer-events-none"
      >
        {foregroundDoodles.map((stroke) => {
          const d = stroke.points
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
            .join(' ');
          return (
            <path
              key={stroke.id}
              d={d}
              fill="none"
              stroke={stroke.color}
              strokeWidth={stroke.width}
              strokeDasharray={stroke.mode === 'dashed' ? '2.5 2' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
              onClick={(e) => {
                if (!doodleEraser || !onUpdatePageRef.current) return;
                e.stopPropagation();
                const latestPage = pageRef.current;
                onUpdatePageRef.current({
                  ...latestPage,
                  doodles: (latestPage.doodles || []).filter((s) => s.id !== stroke.id),
                });
              }}
              className={doodleEraser ? 'pointer-events-auto cursor-pointer hover:stroke-red-600' : 'pointer-events-none'}
            />
          );
        })}
      </svg>

      {page.items.length === 0 && (!page.doodles || page.doodles.length === 0) && !readOnly && (
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
          <div className="text-center opacity-75">
            <p className="font-hand text-xl sm:text-2xl text-[#4A3628]">
              Mag-add ng photo, sticker, o note dito ♥
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
