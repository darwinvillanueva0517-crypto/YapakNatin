import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  Frame,
  Layers,
  LayoutTemplate,
  Lightbulb,
  MapPin,
  Minus,
  Music,
  Palette,
  PenTool,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  StickyNote,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { STICKERS, type StickerCategory } from '../data/stickers';
import { useIsMobile } from '../hooks/useIsMobile';
import type {
  CanvasItem,
  DoodleMode,
  FrameStyle,
  MemoryPin,
  NoteCanvasItem,
  PaperStyle,
  PhotoAspect,
  PhotoCanvasItem,
  PhotoFilter,
  ScrapbookPage,
  StickerCanvasItem,
  TextCanvasItem,
} from '../types/scrapbook';
import {
  createBlankSpread,
  formatNiceDate,
  getLocalTodayIso,
  MONTH_NAMES,
  parseStrictIsoDate,
  uid,
} from '../utils/imageUtils';
import { playPageFlipSound, playPopSound } from '../utils/soundUtils';
import { CameraModal } from './CameraModal';
import { ScrapbookPageCanvas } from './ScrapbookPageCanvas';

interface ScrapbookEditorProps {
  pin: MemoryPin;
  onUpdatePin: (next: MemoryPin) => void;
  onDeletePin: (pinId: string) => void;
  onBackToMap: () => void;
  forceMobile?: boolean;
  soundEnabled?: boolean;
}

const FRAME_OPTIONS: Array<{ id: FrameStyle; label: string }> = [
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'washi', label: 'Washi Tape' },
  { id: 'torn', label: 'Torn Paper' },
  { id: 'stamp', label: 'Post Stamp' },
  { id: 'film', label: 'Film Strip' },
];

const PAPER_OPTIONS: Array<{ id: PaperStyle; label: string }> = [
  { id: 'kraft', label: 'Kraft' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'lined', label: 'Lined' },
  { id: 'grid', label: 'Grid' },
  { id: 'parchment', label: 'Vintage' },
];

const MEMORY_PROMPTS = [
  'Pinaka-di makakalimutang moment sa trip na ito:',
  'Anong pinakamasarap na kinain natin dito?',
  'Kung babalik tayo rito next year, anong gagawin natin?',
  'Anong kantang paulit-ulit nating pinapakinggan sa biyahe?',
  'Unang sinabi o reaksyon mo pagdating natin:',
  'Inside joke o nakakatawang pangyayari ngayong araw:',
];

const NOTE_COLORS: Array<{ id: NoteCanvasItem['paperColor']; hex: string }> = [
  { id: 'butter', hex: '#FFF3B0' },
  { id: 'blush', hex: '#FCE0DF' },
  { id: 'sage', hex: '#DCECE0' },
  { id: 'kraft', hex: '#E9D3B4' },
  { id: 'sky', hex: '#DCEEF7' },
];

const PHOTO_FILTERS: Array<{ id: PhotoFilter; label: string }> = [
  { id: 'none', label: 'Original' },
  { id: 'warm', label: 'Warm' },
  { id: 'vintage', label: 'Retro' },
  { id: 'bw', label: 'B&W' },
  { id: 'pastel', label: 'Soft' },
];

const PHOTO_ASPECTS: Array<{ id: PhotoAspect; label: string }> = [
  { id: '4/3', label: '4:3' },
  { id: '1/1', label: '1:1' },
  { id: '3/4', label: '3:4' },
  { id: 'arch', label: 'Arch' },
];

const DOODLE_COLORS = ['#C86D51', '#2F5233', '#382B22', '#D96B84', '#4B7B9C'];

const TEXT_INK_COLORS = ['#382B22', '#9B4228', '#2F5233', '#B84A62', '#2C221E'];

const DOODLE_MODES: Array<{ id: DoodleMode; label: string }> = [
  { id: 'pen', label: 'Fine' },
  { id: 'marker', label: 'Marker' },
  { id: 'highlighter', label: 'Highlight' },
  { id: 'dashed', label: 'Dashed' },
];

type TemplateId = 'polaroid-note' | 'two-photos' | 'film-ticket' | 'blank';

function formatStampDate(isoDate: string): string {
  const parsed = parseStrictIsoDate(isoDate);
  if (!parsed) return "NOV 19 '26";
  const m = (MONTH_NAMES[parsed.m - 1] ?? 'JAN').slice(0, 3).toUpperCase();
  const day = String(parsed.d).padStart(2, '0');
  const yr = String(parsed.y).slice(-2);
  return `${m} ${day} '${yr}`;
}

interface MetaDraft {
  title: string;
  locationName: string;
  dateVisited: string;
  songTitle: string;
  songUrl: string;
}

export const ScrapbookEditor: React.FC<ScrapbookEditorProps> = ({
  pin,
  onUpdatePin,
  onDeletePin,
  onBackToMap,
  forceMobile = false,
  soundEnabled = true,
}) => {
  const [spreadIdx, setSpreadIdx] = useState(0);
  const [mobileSide, setMobileSide] = useState<'left' | 'right'>('left');
  const [activeSide, setActiveSide] = useState<'left' | 'right'>('left');
  const [flipAnim, setFlipAnim] = useState<'next' | 'prev' | null>(null);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [showStickerDrawer, setShowStickerDrawer] = useState(false);
  const [showPaperDrawer, setShowPaperDrawer] = useState(false);
  const [showTemplateDrawer, setShowTemplateDrawer] = useState(false);
  const [stickerTab, setStickerTab] = useState<StickerCategory>('adventure');
  const [doodleMode, setDoodleMode] = useState(false);
  const [doodleEraser, setDoodleEraser] = useState(false);
  const [doodlePenMode, setDoodlePenMode] = useState<DoodleMode>('pen');
  const [doodleColor, setDoodleColor] = useState(DOODLE_COLORS[0]);
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaDraft, setMetaDraft] = useState<MetaDraft>({
    title: pin.title,
    locationName: pin.locationName,
    dateVisited: pin.dateVisited,
    songTitle: pin.songTitle ?? '',
    songUrl: pin.songUrl ?? '',
  });
  const [metaError, setMetaError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [confirmDeletePin, setConfirmDeletePin] = useState(false);
  const [pendingLayoutConfirm, setPendingLayoutConfirm] = useState<TemplateId | null>(null);
  const [lastPageBackup, setLastPageBackup] = useState<{ side: 'left' | 'right'; page: ScrapbookPage } | null>(null);
  const [promptIdx, setPromptIdx] = useState(0);

  const leftPageRef = useRef<HTMLDivElement | null>(null);
  const rightPageRef = useRef<HTMLDivElement | null>(null);
  const flipRafRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const isMobile = useIsMobile(forceMobile);

  const selectSide = (side: 'left' | 'right') => {
    setActiveSide(side);
    setMobileSide(side);
  };

  const safeSpreadIdx = pin.spreads.length > 0 ? Math.min(spreadIdx, pin.spreads.length - 1) : 0;
  const currentSpread = pin.spreads[safeSpreadIdx] ?? null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (flipRafRef.current !== null) {
        cancelAnimationFrame(flipRafRef.current);
      }
    };
  }, []);

  // The parent keys the editor by pin. Snapshot metadata only when opening
  // the form so background changes never wipe a draft in progress.
  const toggleMetadata = () => {
    if (!editingMeta) {
      setMetaDraft({
        title: pin.title,
        locationName: pin.locationName,
        dateVisited: pin.dateVisited,
        songTitle: pin.songTitle ?? '',
        songUrl: pin.songUrl ?? '',
      });
      setMetaError(null);
      setConfirmDeletePin(false);
    }
    setEditingMeta(!editingMeta);
  };

  // Escape key closes active drawers / panels
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || showCamera) return;
      if (editingMeta) {
        setEditingMeta(false);
      } else if (showStickerDrawer) {
        setShowStickerDrawer(false);
      } else if (showPaperDrawer) {
        setShowPaperDrawer(false);
      } else if (showTemplateDrawer) {
        setShowTemplateDrawer(false);
      } else if (doodleMode) {
        setDoodleMode(false);
        setDoodleEraser(false);
      } else if (selectedItemId) {
        setSelectedItemId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showCamera,
    editingMeta,
    showStickerDrawer,
    showPaperDrawer,
    showTemplateDrawer,
    doodleMode,
    selectedItemId,
  ]);

  const triggerFlip = (dir: 'next' | 'prev') => {
    playPageFlipSound(soundEnabled);
    if (flipRafRef.current !== null) {
      cancelAnimationFrame(flipRafRef.current);
    }
    setFlipAnim(null);
    flipRafRef.current = requestAnimationFrame(() => {
      flipRafRef.current = null;
      if (mountedRef.current) {
        setFlipAnim(dir);
      }
    });
  };

  const updateSpreadPage = (side: 'left' | 'right', nextPage: ScrapbookPage) => {
    if (pin.spreads.length === 0) return;
    const nextSpreads = pin.spreads.map((sp, i) =>
      i === safeSpreadIdx
        ? {
            ...sp,
            leftPage: side === 'left' ? nextPage : sp.leftPage,
            rightPage: side === 'right' ? nextPage : sp.rightPage,
          }
        : sp,
    );
    onUpdatePin({
      ...pin,
      spreads: nextSpreads,
      updatedAt: new Date().toISOString(),
    });
  };

  const activePage = currentSpread
    ? activeSide === 'left'
      ? currentSpread.leftPage
      : currentSpread.rightPage
    : null;

  // Locate selected item across left or right page
  const selectedContext = useMemo(() => {
    if (!selectedItemId || !currentSpread) return null;
    const inLeft = currentSpread.leftPage.items.find((i) => i.id === selectedItemId);
    if (inLeft) return { side: 'left' as const, item: inLeft, page: currentSpread.leftPage };
    const inRight = currentSpread.rightPage.items.find((i) => i.id === selectedItemId);
    if (inRight) return { side: 'right' as const, item: inRight, page: currentSpread.rightPage };
    return null;
  }, [selectedItemId, currentSpread]);

  const maxZ = (page: ScrapbookPage) =>
    page.items.reduce((m, it) => Math.max(m, it.zIndex), 1) + 1;

  const minZ = (page: ScrapbookPage) =>
    Math.max(1, page.items.reduce((m, it) => Math.min(m, it.zIndex), 10) - 1);

  const getSpawnOffset = (page: ScrapbookPage, baseX: number, baseY: number) => {
    const step = page.items.length % 5;
    return {
      x: Math.min(68, baseX + step * 5),
      y: Math.min(68, baseY + step * 5),
    };
  };

  const handleAddPhoto = (dataUrl: string) => {
    if (!currentSpread) return;
    const targetSide = activeSide;
    const targetPage = targetSide === 'left' ? currentSpread.leftPage : currentSpread.rightPage;
    const pos = getSpawnOffset(targetPage, 14, 15);
    const newItem: PhotoCanvasItem = {
      id: uid('photo'),
      type: 'photo',
      x: pos.x,
      y: pos.y,
      width: 62,
      rotation: Math.round(Math.random() * 8 - 4),
      zIndex: maxZ(targetPage),
      imageUrl: dataUrl,
      caption: 'Bagong memory ♥',
      frameStyle: 'polaroid',
      photoFilter: 'none',
      aspectRatio: '4/3',
    };
    updateSpreadPage(targetSide, {
      ...targetPage,
      items: [...targetPage.items, newItem],
    });
    playPopSound(soundEnabled);
    setSelectedItemId(newItem.id);
    setShowCamera(false);
    setDoodleMode(false);
    setDoodleEraser(false);
  };

  const handleAddSticker = (stickerId: string, defaultWidth: number) => {
    if (!currentSpread) return;
    const targetSide = activeSide;
    const targetPage = targetSide === 'left' ? currentSpread.leftPage : currentSpread.rightPage;
    const pos = getSpawnOffset(targetPage, 28, 30);
    const newItem: StickerCanvasItem = {
      id: uid('sticker'),
      type: 'sticker',
      x: pos.x,
      y: pos.y,
      width: defaultWidth,
      rotation: Math.round(Math.random() * 14 - 7),
      zIndex: maxZ(targetPage),
      stickerId,
      label: stickerId === 'stamp-date' ? formatStampDate(pin.dateVisited) : undefined,
    };
    updateSpreadPage(targetSide, {
      ...targetPage,
      items: [...targetPage.items, newItem],
    });
    playPopSound(soundEnabled);
    setSelectedItemId(newItem.id);
    setShowStickerDrawer(false);
    setDoodleMode(false);
    setDoodleEraser(false);
  };

  const handleAddNote = () => {
    if (!currentSpread) return;
    const targetSide = activeSide;
    const targetPage = targetSide === 'left' ? currentSpread.leftPage : currentSpread.rightPage;
    const pos = getSpawnOffset(targetPage, 14, 22);
    const newItem: NoteCanvasItem = {
      id: uid('note'),
      type: 'note',
      x: pos.x,
      y: pos.y,
      width: 66,
      rotation: Math.round(Math.random() * 6 - 3),
      zIndex: maxZ(targetPage),
      text: 'Isulat dito yung favorite moment ninyo...',
      paperColor: 'butter',
    };
    updateSpreadPage(targetSide, {
      ...targetPage,
      items: [...targetPage.items, newItem],
    });
    playPopSound(soundEnabled);
    setSelectedItemId(newItem.id);
    setDoodleMode(false);
    setDoodleEraser(false);
  };

  const handleAddPromptNote = () => {
    if (!currentSpread) return;
    const prompt = MEMORY_PROMPTS[promptIdx % MEMORY_PROMPTS.length];
    setPromptIdx((i) => i + 1);
    const targetSide = activeSide;
    const targetPage = targetSide === 'left' ? currentSpread.leftPage : currentSpread.rightPage;
    const pos = getSpawnOffset(targetPage, 16, 28);
    const newItem: NoteCanvasItem = {
      id: uid('note'),
      type: 'note',
      x: pos.x,
      y: pos.y,
      width: 68,
      rotation: Math.round(Math.random() * 6 - 3),
      zIndex: maxZ(targetPage),
      text: `${prompt}\n✍️ `,
      paperColor: 'blush',
    };
    updateSpreadPage(targetSide, {
      ...targetPage,
      items: [...targetPage.items, newItem],
    });
    playPopSound(soundEnabled);
    setSelectedItemId(newItem.id);
    setDoodleMode(false);
    setDoodleEraser(false);
  };

  const handleAddText = () => {
    if (!currentSpread) return;
    const targetSide = activeSide;
    const targetPage = targetSide === 'left' ? currentSpread.leftPage : currentSpread.rightPage;
    const pos = getSpawnOffset(targetPage, 18, 24);
    const newItem: TextCanvasItem = {
      id: uid('text'),
      type: 'text',
      x: pos.x,
      y: pos.y,
      width: 64,
      rotation: Math.round(Math.random() * 4 - 2),
      zIndex: maxZ(targetPage),
      text: 'best day with you ♥',
      fontStyle: 'hand',
      color: '#9B4228',
      align: 'center',
    };
    updateSpreadPage(targetSide, {
      ...targetPage,
      items: [...targetPage.items, newItem],
    });
    playPopSound(soundEnabled);
    setSelectedItemId(newItem.id);
    setDoodleMode(false);
    setDoodleEraser(false);
  };

  const handleDuplicateSelected = () => {
    if (!selectedContext) return;
    const { side, item, page } = selectedContext;
    const copy: CanvasItem = {
      ...item,
      id: uid(item.type),
      x: Math.min(72, item.x + 6),
      y: Math.min(74, item.y + 6),
      zIndex: maxZ(page),
    };
    updateSpreadPage(side, {
      ...page,
      items: [...page.items, copy],
    });
    playPopSound(soundEnabled);
    setSelectedItemId(copy.id);
  };

  const executeApplyTemplate = (tpl: TemplateId) => {
    if (!currentSpread) return;
    const targetSide = activeSide;
    const targetPage = targetSide === 'left' ? currentSpread.leftPage : currentSpread.rightPage;
    setLastPageBackup({ side: targetSide, page: targetPage });
    setPendingLayoutConfirm(null);
    const existingPhotos = targetPage.items.filter((i): i is PhotoCanvasItem => i.type === 'photo');

    if (tpl === 'blank') {
      updateSpreadPage(targetSide, { ...targetPage, items: [], doodles: [] });
      setShowTemplateDrawer(false);
      setSelectedItemId(null);
      return;
    }

    const items: CanvasItem[] = [];
    if (tpl === 'polaroid-note') {
      if (existingPhotos[0]) {
        items.push({
          ...existingPhotos[0],
          x: 14,
          y: 13,
          width: 68,
          rotation: -3,
          zIndex: 2,
          frameStyle: 'polaroid',
        });
      }
      items.push(
        {
          id: uid('sticker'),
          type: 'sticker',
          x: 36,
          y: 9,
          width: 24,
          rotation: -4,
          zIndex: 4,
          stickerId: 'washi-pink',
        },
        {
          id: uid('note'),
          type: 'note',
          x: 16,
          y: 66,
          width: 68,
          rotation: 2,
          zIndex: 3,
          text: 'Favorite memory from this day ♥',
          paperColor: 'butter',
        },
      );
    } else if (tpl === 'two-photos') {
      if (existingPhotos[0]) {
        items.push({
          ...existingPhotos[0],
          x: 10,
          y: 14,
          width: 56,
          rotation: -4,
          zIndex: 2,
          frameStyle: 'washi',
        });
      }
      if (existingPhotos[1]) {
        items.push({
          ...existingPhotos[1],
          x: 32,
          y: 48,
          width: 56,
          rotation: 4,
          zIndex: 3,
          frameStyle: 'polaroid',
        });
      }
      items.push({
        id: uid('text'),
        type: 'text',
        x: 14,
        y: 84,
        width: 72,
        rotation: 0,
        zIndex: 4,
        text: `${pin.locationName} ♥`,
        fontStyle: 'hand',
        color: '#2F5233',
        align: 'center',
      });
    } else if (tpl === 'film-ticket') {
      if (existingPhotos[0]) {
        items.push({
          ...existingPhotos[0],
          x: 14,
          y: 14,
          width: 68,
          rotation: -2,
          zIndex: 2,
          frameStyle: 'film',
        });
      }
      items.push(
        {
          id: uid('sticker'),
          type: 'sticker',
          x: 14,
          y: 66,
          width: 34,
          rotation: -6,
          zIndex: 3,
          stickerId: 'stamp-ticket',
        },
        {
          id: uid('sticker'),
          type: 'sticker',
          x: 56,
          y: 67,
          width: 28,
          rotation: 6,
          zIndex: 4,
          stickerId: 'stamp-date',
          label: formatStampDate(pin.dateVisited),
        },
      );
    }

    updateSpreadPage(targetSide, { ...targetPage, items });
    playPopSound(soundEnabled);
    setShowTemplateDrawer(false);
    setSelectedItemId(null);
  };

  const handleApplyTemplate = (tpl: TemplateId) => {
    if (!currentSpread) return;
    const targetPage = activeSide === 'left' ? currentSpread.leftPage : currentSpread.rightPage;
    const hasRiskyContent =
      tpl === 'blank'
        ? targetPage.items.length > 0 || (targetPage.doodles?.length ?? 0) > 0
        : targetPage.items.some((i) => i.type !== 'photo') || targetPage.items.filter((i) => i.type === 'photo').length > 2;
    if (hasRiskyContent && pendingLayoutConfirm !== tpl) {
      setPendingLayoutConfirm(tpl);
      return;
    }
    executeApplyTemplate(tpl);
  };

  const handleUndoLayout = () => {
    if (!lastPageBackup) return;
    updateSpreadPage(lastPageBackup.side, lastPageBackup.page);
    setLastPageBackup(null);
  };

  const handleExportPng = async () => {
    const targetEl = activeSide === 'left' ? leftPageRef.current : rightPageRef.current;
    if (!targetEl || exporting) return;
    setSelectedItemId(null);
    setExportError(null);
    setExporting(true);
    try {
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      const dataUrl = await toPng(targetEl, { pixelRatio: 2 });
      if (!mountedRef.current) return;
      const a = document.createElement('a');
      const slug = (pin.title || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const safeTitle = slug || 'yapak-page';
      a.download = `${safeTitle}-p${safeSpreadIdx * 2 + (activeSide === 'left' ? 1 : 2)}.png`;
      a.href = dataUrl;
      a.click();
    } catch {
      if (mountedRef.current) {
        setExportError('Hindi ma-export ang PNG image. Subukan ulit o i-check ang photo permissions.');
      }
    } finally {
      if (mountedRef.current) {
        setExporting(false);
      }
    }
  };

  const handleSaveMeta = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedTitle = metaDraft.title.trim();
    if (!trimmedTitle) {
      setMetaError('Maglagay ng trip title bago i-save.');
      return;
    }
    if (!parseStrictIsoDate(metaDraft.dateVisited)) {
      setMetaError('Pumili ng valid na date visited.');
      return;
    }
    const trimmedSongUrl = metaDraft.songUrl.trim();
    if (trimmedSongUrl && (!trimmedSongUrl.startsWith('https://') || !URL.canParse(trimmedSongUrl))) {
      setMetaError('Gumamit ng valid na song link na nagsisimula sa https://.');
      return;
    }
    setMetaError(null);
    onUpdatePin({
      ...pin,
      title: trimmedTitle,
      locationName: metaDraft.locationName.trim() || pin.locationName,
      dateVisited: metaDraft.dateVisited,
      songTitle: metaDraft.songTitle.trim() || undefined,
      songUrl: trimmedSongUrl || undefined,
      updatedAt: new Date().toISOString(),
    });
    setEditingMeta(false);
  };

  const updateSelectedItem = (updater: (it: CanvasItem) => CanvasItem) => {
    if (!selectedContext) return;
    const { side, item, page } = selectedContext;
    updateSpreadPage(side, {
      ...page,
      items: page.items.map((it) => (it.id === item.id ? updater(it) : it)),
    });
  };

  const deleteSelectedItem = () => {
    if (!selectedContext) return;
    const { side, item, page } = selectedContext;
    updateSpreadPage(side, {
      ...page,
      items: page.items.filter((it) => it.id !== item.id),
    });
    setSelectedItemId(null);
  };

  // Desktop spread navigation
  const goPrevSpread = () => {
    if (safeSpreadIdx <= 0) return;
    setSelectedItemId(null);
    triggerFlip('prev');
    setSpreadIdx(safeSpreadIdx - 1);
  };

  const goNextSpread = () => {
    if (safeSpreadIdx >= pin.spreads.length - 1) return;
    setSelectedItemId(null);
    triggerFlip('next');
    setSpreadIdx(safeSpreadIdx + 1);
  };

  // Mobile single-page navigation across all spreads
  const goPrevMobilePage = () => {
    setSelectedItemId(null);
    if (mobileSide === 'right') {
      triggerFlip('prev');
      selectSide('left');
    } else if (safeSpreadIdx > 0) {
      triggerFlip('prev');
      setSpreadIdx(safeSpreadIdx - 1);
      selectSide('right');
    }
  };

  const goNextMobilePage = () => {
    setSelectedItemId(null);
    if (mobileSide === 'left') {
      triggerFlip('next');
      selectSide('right');
    } else if (safeSpreadIdx < pin.spreads.length - 1) {
      triggerFlip('next');
      setSpreadIdx(safeSpreadIdx + 1);
      selectSide('left');
    }
  };

  const handleAddNewSpread = () => {
    const newSpread = createBlankSpread(`Page Spread ${pin.spreads.length + 1}`);
    const nextSpreads = [...pin.spreads, newSpread];
    onUpdatePin({
      ...pin,
      spreads: nextSpreads,
      updatedAt: new Date().toISOString(),
    });
    triggerFlip('next');
    setSpreadIdx(nextSpreads.length - 1);
    selectSide('left');
    setSelectedItemId(null);
  };

  const handleUndoDoodle = () => {
    if (!activePage?.doodles?.length) return;
    updateSpreadPage(activeSide, {
      ...activePage,
      doodles: activePage.doodles.slice(0, -1),
    });
  };

  return (
    <div className="editor-layer safe-bottom absolute inset-0 z-[1100] flex flex-col desk-surface overflow-hidden">
      {/* Top Bar */}
      <header
        className={`shrink-0 bg-[#FFFDF8]/95 backdrop-blur border-b border-[#D4BC96] flex flex-wrap items-center justify-between gap-2 ${
          isMobile ? 'px-2.5 py-2' : 'px-5 py-2.5'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBackToMap}
            aria-label="Close scrapbook editor"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#EFE3CF] hover:bg-[#E5D3B5] text-[#382B22] text-xs font-semibold transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {!isMobile && <span>Back</span>}
          </button>

          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={toggleMetadata}
              aria-label="Edit trip details"
              aria-expanded={editingMeta}
              className="text-left group cursor-pointer block max-w-full"
            >
              <h2
                className={`font-display font-bold text-[#382B22] truncate group-hover:text-[#9B4228] transition ${
                  isMobile ? 'text-sm' : 'text-lg'
                }`}
              >
                {pin.title}
              </h2>
              <div
                className={`flex items-center gap-1.5 text-[#5A473A] truncate ${
                  isMobile ? 'text-[10px]' : 'text-xs'
                }`}
              >
                <span className="inline-flex items-center gap-1 truncate">
                  <MapPin className="w-3 h-3 text-[#9B4228] shrink-0" aria-hidden="true" />
                  <span className="truncate">{pin.locationName}</span>
                </span>
                <span>•</span>
                <span className="shrink-0">{formatNiceDate(pin.dateVisited)}</span>
              </div>
            </button>
            {pin.songTitle && (
              <div className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-[#2F5233] truncate">
                <Music className="w-2.5 h-2.5 text-[#9B4228] shrink-0" aria-hidden="true" />
                {pin.songUrl && /^https?:\/\//i.test(pin.songUrl) ? (
                  <a
                    href={pin.songUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 truncate hover:text-[#9B4228]"
                  >
                    {pin.songTitle}
                  </a>
                ) : (
                  <span className="truncate">{pin.songTitle}</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Spread Indicator + Templates + Save PNG + Add Page */}
        <div className="flex items-center flex-wrap gap-1.5 shrink-0">
          {!isMobile && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#F6EFE2] border border-[#D4BC96] text-xs font-semibold text-[#5A473A]">
              Spread {pin.spreads.length > 0 ? safeSpreadIdx + 1 : 0} / {pin.spreads.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setShowStickerDrawer(false);
              setShowPaperDrawer(false);
              setDoodleMode(false);
              setShowTemplateDrawer((v) => !v);
            }}
            disabled={!currentSpread}
            title="Page Templates"
            aria-label="Page layouts"
            aria-pressed={showTemplateDrawer}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer disabled:opacity-50 ${
              showTemplateDrawer
                ? 'bg-[#F4D38B] border-[#C8A657] text-[#382B22]'
                : 'bg-[#F6EFE2] border-[#D4BC96] text-[#382B22] hover:bg-[#EFE3CF]'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-[#9B4228]" aria-hidden="true" />
            {!isMobile && <span>Layout</span>}
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            disabled={exporting || !currentSpread}
            title="Save Page as PNG"
            aria-label="Save page as PNG"
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#F6EFE2] border border-[#D4BC96] text-[#382B22] hover:bg-[#EFE3CF] text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#2F5233]" aria-hidden="true" />
            {!isMobile && <span>{exporting ? 'Saving...' : 'Save PNG'}</span>}
          </button>
          <button
            type="button"
            onClick={handleAddNewSpread}
            aria-label="Add new page spread"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#2F5233] text-white text-xs font-semibold hover:brightness-110 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isMobile ? 'Page' : 'New Page'}</span>
          </button>
        </div>
      </header>

      {exportError && (
        <div
          role="alert"
          className="shrink-0 bg-[#FCE8E6] border-b border-[#E69E87] px-4 py-2 text-xs font-semibold text-[#8E2424] flex items-center justify-between gap-2"
        >
          <span>{exportError}</span>
          <button
            type="button"
            onClick={() => setExportError(null)}
            aria-label="Dismiss export error"
            className="p-1 rounded-full hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Pin Metadata Quick Edit Drawer */}
      {editingMeta && (
        <form
          onSubmit={handleSaveMeta}
          className="shrink-0 bg-[#FFF8EB] border-b border-[#D4BC96] px-3 py-3 max-h-[55vh] overflow-y-auto"
        >
          <div
            className={`max-w-4xl mx-auto grid gap-2.5 items-end ${
              isMobile ? 'grid-cols-1' : 'grid-cols-4'
            }`}
          >
            <label className="text-xs font-semibold text-[#5A473A]">
              Trip Title
              <input
                type="text"
                required
                value={metaDraft.title}
                onChange={(e) => {
                  setMetaDraft({ ...metaDraft, title: e.target.value });
                  setMetaError(null);
                }}
                className="mt-1 w-full rounded-lg border border-[#D4BC96] bg-white px-2.5 py-1.5 text-base text-[#382B22]"
              />
            </label>
            <label className="text-xs font-semibold text-[#5A473A]">
              Location
              <input
                type="text"
                value={metaDraft.locationName}
                onChange={(e) => {
                  setMetaDraft({ ...metaDraft, locationName: e.target.value });
                  setMetaError(null);
                }}
                className="mt-1 w-full rounded-lg border border-[#D4BC96] bg-white px-2.5 py-1.5 text-base text-[#382B22]"
              />
            </label>
            <label className="text-xs font-semibold text-[#5A473A]">
              {pin.status === 'wishlist' ? 'Target Date' : 'Date Visited'}
              <input
                type="date"
                required
                max={pin.status === 'wishlist' ? undefined : getLocalTodayIso()}
                value={metaDraft.dateVisited}
                onChange={(e) => {
                  setMetaDraft({ ...metaDraft, dateVisited: e.target.value });
                  setMetaError(null);
                }}
                className="mt-1 w-full rounded-lg border border-[#D4BC96] bg-white px-2.5 py-1.5 text-base text-[#382B22]"
              />
            </label>
            <label className="text-xs font-semibold text-[#5A473A]">
              Trip Song / Soundtrack
              <input
                type="text"
                value={metaDraft.songTitle}
                onChange={(e) => {
                  setMetaDraft({ ...metaDraft, songTitle: e.target.value });
                  setMetaError(null);
                }}
                placeholder="e.g. Tahanan — Adie"
                className="mt-1 w-full rounded-lg border border-[#D4BC96] bg-white px-2.5 py-1.5 text-base text-[#382B22]"
              />
            </label>
            <label className={`text-xs font-semibold text-[#5A473A] ${isMobile ? '' : 'col-span-3'}`}>
              Song Link (Optional Spotify / YouTube URL)
              <input
                type="url"
                value={metaDraft.songUrl}
                onChange={(e) => {
                  setMetaDraft({ ...metaDraft, songUrl: e.target.value });
                  setMetaError(null);
                }}
                placeholder="https://open.spotify.com/..."
                className="mt-1 w-full rounded-lg border border-[#D4BC96] bg-white px-2.5 py-1.5 text-base text-[#382B22]"
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {confirmDeletePin ? (
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FCE8E6] border border-[#E69E87] px-2 py-1">
                  <span className="text-[11px] font-bold text-[#8E2424]">Delete pin?</span>
                  <button
                    type="button"
                    onClick={() => onDeletePin(pin.id)}
                    className="px-2 py-0.5 rounded bg-[#8E2424] text-white text-[11px] font-bold cursor-pointer"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePin(false)}
                    className="px-2 py-0.5 rounded bg-white text-[#382B22] border border-[#D4BC96] text-[11px] font-semibold cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePin(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FCE8E6] text-[#8E2424] text-xs font-semibold hover:bg-[#F9D2CE] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Delete Pin
                </button>
              )}
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-[#382B22] text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
            {metaError && (
              <p
                role="alert"
                className={`text-xs font-semibold text-[#8E2424] bg-[#FCE8E6] border border-[#E69E87] rounded-lg px-2.5 py-1.5 ${
                  isMobile ? '' : 'col-span-4'
                }`}
              >
                {metaError}
              </p>
            )}
          </div>
        </form>
      )}

      {/* Main Notebook Area */}
      <main
        className={`flex-1 overflow-y-auto flex flex-col items-center book-perspective ${
          isMobile ? 'p-2.5' : 'p-5'
        }`}
      >
        {!currentSpread ? (
          <div className="my-auto rounded-2xl bg-[#FFFDF8] border-2 border-[#D4BC96] p-6 text-center space-y-3 shadow-md">
            <p className="font-hand text-2xl text-[#382B22]">Wala pang pages ang memory na ito.</p>
            <button
              type="button"
              onClick={handleAddNewSpread}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F5233] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add First Page Spread
            </button>
          </div>
        ) : !isMobile ? (
          /* Desktop 2-Page Spread */
          <div className="my-auto flex items-center justify-center gap-3 w-full max-w-5xl">
          <button
            type="button"
            onClick={goPrevSpread}
            disabled={safeSpreadIdx === 0}
            title="Previous Page Spread"
            aria-label="Previous page spread"
            className="p-2.5 rounded-full bg-[#FFFDF8] border border-[#D4BC96] shadow hover:bg-[#EFE3CF] disabled:opacity-35 cursor-pointer disabled:cursor-default shrink-0"
          >
            <ChevronLeft className="w-5 h-5 text-[#382B22]" />
          </button>

          <div
            key={currentSpread.id}
            className={`relative flex-1 max-w-4xl rounded-2xl bg-[#6A4A35] p-2.5 shadow-[0_22px_50px_rgba(45,30,15,0.28)] border-2 border-[#4B3424] ${
              flipAnim === 'next'
                ? 'animate-flip-next'
                : flipAnim === 'prev'
                  ? 'animate-flip-prev'
                  : ''
            }`}
          >
            <div className="grid grid-cols-2 gap-1.5 relative">
              {/* Left Page */}
              <div
                onPointerDownCapture={() => selectSide('left')}
                className={`relative rounded-l-md transition ${
                  activeSide === 'left' ? 'ring-2 ring-[#F4D38B]' : ''
                }`}
              >
                <ScrapbookPageCanvas
                  page={currentSpread.leftPage}
                  selectedItemId={selectedItemId}
                  doodleMode={doodleMode}
                  doodleEraser={doodleEraser}
                  doodleColor={doodleColor}
                  doodlePenMode={doodlePenMode}
                  onSelectItem={(id) => {
                    selectSide('left');
                    setSelectedItemId(id);
                  }}
                  onUpdatePage={(next) => updateSpreadPage('left', next)}
                  pageNumber={safeSpreadIdx * 2 + 1}
                  onCanvasMount={(el) => {
                    leftPageRef.current = el;
                  }}
                />
                <span className="absolute bottom-2 left-3 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/15 text-[#382B22]/85 pointer-events-none">
                  Left Page {activeSide === 'left' ? '• Active' : ''}
                </span>
              </div>

              {/* Center Book Spine Shadow */}
              <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-5 z-30 bg-gradient-to-r from-black/15 via-black/30 to-black/15 opacity-55" />

              {/* Right Page */}
              <div
                onPointerDownCapture={() => selectSide('right')}
                className={`relative rounded-r-md transition ${
                  activeSide === 'right' ? 'ring-2 ring-[#F4D38B]' : ''
                }`}
              >
                <ScrapbookPageCanvas
                  page={currentSpread.rightPage}
                  selectedItemId={selectedItemId}
                  doodleMode={doodleMode}
                  doodleEraser={doodleEraser}
                  doodleColor={doodleColor}
                  doodlePenMode={doodlePenMode}
                  onSelectItem={(id) => {
                    selectSide('right');
                    setSelectedItemId(id);
                  }}
                  onUpdatePage={(next) => updateSpreadPage('right', next)}
                  pageNumber={safeSpreadIdx * 2 + 2}
                  onCanvasMount={(el) => {
                    rightPageRef.current = el;
                  }}
                />
                <span className="absolute bottom-2 right-3 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/15 text-[#382B22]/85 pointer-events-none">
                  Right Page {activeSide === 'right' ? '• Active' : ''}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={goNextSpread}
            disabled={safeSpreadIdx >= pin.spreads.length - 1}
            title="Next Page Spread"
            aria-label="Next page spread"
            className="p-2.5 rounded-full bg-[#FFFDF8] border border-[#D4BC96] shadow hover:bg-[#EFE3CF] disabled:opacity-35 cursor-pointer disabled:cursor-default shrink-0"
          >
            <ChevronRight className="w-5 h-5 text-[#382B22]" />
          </button>
        </div>
        ) : (
        /* Mobile Single-Page View with Page Flip */
        <div className="my-auto flex w-full max-w-[356px] flex-col items-center gap-2 shrink-0">
          <div
            key={`${currentSpread.id}-${mobileSide}`}
            className={`w-full rounded-xl bg-[#6A4A35] p-1.5 shadow-xl border border-[#4B3424] ${
              flipAnim === 'next'
                ? 'animate-flip-next'
                : flipAnim === 'prev'
                  ? 'animate-flip-prev'
                  : ''
            }`}
          >
            <ScrapbookPageCanvas
              page={mobileSide === 'left' ? currentSpread.leftPage : currentSpread.rightPage}
              selectedItemId={selectedItemId}
              doodleMode={doodleMode}
              doodleEraser={doodleEraser}
              doodleColor={doodleColor}
              doodlePenMode={doodlePenMode}
              onSelectItem={(id) => {
                selectSide(mobileSide);
                setSelectedItemId(id);
              }}
              onUpdatePage={(next) => updateSpreadPage(mobileSide, next)}
              pageNumber={safeSpreadIdx * 2 + (mobileSide === 'left' ? 1 : 2)}
              compact
              onCanvasMount={(el) => {
                if (!el) return;
                if (mobileSide === 'left') {
                  leftPageRef.current = el;
                } else {
                  rightPageRef.current = el;
                }
              }}
            />
          </div>

          {/* Mobile Page Flip Controls */}
          <div className="flex items-center justify-between w-full px-0.5">
            <button
              type="button"
              aria-label="Previous page"
              onClick={goPrevMobilePage}
              disabled={safeSpreadIdx === 0 && mobileSide === 'left'}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[#FFFDF8] border border-[#D4BC96] text-xs font-bold text-[#382B22] shadow-xs disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>
            <span className="text-xs font-bold text-[#5A473A] bg-[#FFFDF8]/85 px-3 py-1 rounded-full border border-[#D4BC96]/60">
              Page {safeSpreadIdx * 2 + (mobileSide === 'left' ? 1 : 2)} / {pin.spreads.length * 2}
            </span>
            <button
              type="button"
              aria-label="Next page"
              onClick={goNextMobilePage}
              disabled={safeSpreadIdx >= pin.spreads.length - 1 && mobileSide === 'right'}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[#FFFDF8] border border-[#D4BC96] text-xs font-bold text-[#382B22] shadow-xs disabled:opacity-35 cursor-pointer"
            >
              Flip Page
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        )}
      </main>

      {/* Selected Item Contextual Bar */}
      {selectedContext && (
        <div className="item-tools shrink-0 bg-[#FFF8EB] border-t border-[#D4BC96] px-2.5 sm:px-3 py-2 max-h-[38dvh] overflow-y-auto">
          <div className="max-w-4xl mx-auto flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#382B22]">
              <div className="inline-flex items-center rounded-lg border border-[#D4BC96] bg-white overflow-hidden">
                <button type="button" className="px-3 cursor-pointer" aria-label="Rotate left 5 degrees"
                  onClick={() => updateSelectedItem((it) => ({ ...it, rotation: Math.max(-40, it.rotation - 5) }))}>
                  <RotateCcw size={16}/>
                </button>
                <button type="button" title="Straighten" aria-label="Reset rotation" className="px-2 cursor-pointer underline"
                  onClick={() => updateSelectedItem((it) => ({ ...it, rotation: 0 }))}>
                  {Math.round(selectedContext.item.rotation)}°
                </button>
                <button type="button" className="px-3 cursor-pointer" aria-label="Rotate right 5 degrees"
                  onClick={() => updateSelectedItem((it) => ({ ...it, rotation: Math.min(40, it.rotation + 5) }))}>
                  <RotateCw size={16}/>
                </button>
              </div>
              <button type="button" className="px-3 cursor-pointer rounded-lg border border-[#D4BC96] bg-white"
                onClick={() => updateSelectedItem((it) => ({ ...it, x: (100 - it.width) / 2 }))}>Center</button>
              <button type="button" className="ml-auto px-3 rounded-lg bg-[#2F5233] text-white cursor-pointer"
                onClick={() => setSelectedItemId(null)}>Done</button>
            </div>
            {selectedContext.item.type === 'photo' && (
              <>
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5A473A] mr-0.5">
                    <Frame className="w-3.5 h-3.5 text-[#9B4228]" aria-hidden="true" />
                    Frame:
                  </span>
                  {FRAME_OPTIONS.map((fr) => {
                    const isActive =
                      selectedContext.item.type === 'photo' &&
                      selectedContext.item.frameStyle === fr.id;
                    return (
                      <button
                        key={fr.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() =>
                          updateSelectedItem((it) =>
                            it.type === 'photo' ? { ...it, frameStyle: fr.id } : it,
                          )
                        }
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          isActive
                            ? 'bg-[#A84D33] text-white border-[#A84D33]'
                            : 'bg-white text-[#382B22] border-[#D4BC96]'
                        }`}
                      >
                        {fr.label}
                      </button>
                    );
                  })}
                </div>

                {/* Aspect / Shape & Filter Row */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="text-[10px] font-bold text-[#5A473A]">Shape:</span>
                    {PHOTO_ASPECTS.map((ar) => {
                      const isActive =
                        selectedContext.item.type === 'photo' &&
                        (selectedContext.item.aspectRatio ?? '4/3') === ar.id;
                      return (
                        <button
                          key={ar.id}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() =>
                            updateSelectedItem((it) =>
                              it.type === 'photo' ? { ...it, aspectRatio: ar.id } : it,
                            )
                          }
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${
                            isActive
                              ? 'bg-[#2F5233] text-white border-[#2F5233]'
                              : 'bg-white text-[#382B22] border-[#D4BC96]'
                          }`}
                        >
                          {ar.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="text-[10px] font-bold text-[#5A473A]">Filter:</span>
                    {PHOTO_FILTERS.map((fl) => {
                      const isActive =
                        selectedContext.item.type === 'photo' &&
                        (selectedContext.item.photoFilter ?? 'none') === fl.id;
                      return (
                        <button
                          key={fl.id}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() =>
                            updateSelectedItem((it) =>
                              it.type === 'photo' ? { ...it, photoFilter: fl.id } : it,
                            )
                          }
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${
                            isActive
                              ? 'bg-[#382B22] text-white border-[#382B22]'
                              : 'bg-white text-[#382B22] border-[#D4BC96]'
                          }`}
                        >
                          {fl.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <input
                  type="text"
                  aria-label="Photo caption"
                  value={selectedContext.item.caption}
                  onChange={(e) =>
                    updateSelectedItem((it) =>
                      it.type === 'photo' ? { ...it, caption: e.target.value } : it,
                    )
                  }
                  placeholder="Write caption..."
                  className="w-full rounded-lg border border-[#D4BC96] bg-white px-2.5 py-1 text-base font-hand text-[#382B22]"
                />
              </>
            )}

            {selectedContext.item.type === 'note' && (
              <div className="flex flex-wrap items-center gap-2">
                <textarea
                  rows={2}
                  aria-label="Note text"
                  value={selectedContext.item.text}
                  onChange={(e) =>
                    updateSelectedItem((it) =>
                      it.type === 'note' ? { ...it, text: e.target.value } : it,
                    )
                  }
                  className="flex-1 min-w-[170px] rounded-lg border border-[#D4BC96] bg-white px-2.5 py-1 text-base font-hand text-[#382B22]"
                />
                <div className="flex items-center gap-1">
                  {NOTE_COLORS.map((c) => {
                    const isActive =
                      selectedContext.item.type === 'note' &&
                      selectedContext.item.paperColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-label={`Note color ${c.id}`}
                        aria-pressed={isActive}
                        onClick={() =>
                          updateSelectedItem((it) =>
                            it.type === 'note' ? { ...it, paperColor: c.id } : it,
                          )
                        }
                        style={{ backgroundColor: c.hex }}
                        className={`w-6 h-6 rounded-full border cursor-pointer ${
                          isActive
                            ? 'border-2 border-[#382B22] scale-110'
                            : 'border-[#8C735B]'
                        }`}
                        title={c.id}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {selectedContext.item.type === 'text' && (
              <div className="flex flex-col gap-1.5">
                <input
                  type="text"
                  aria-label="Lettering text"
                  value={selectedContext.item.text}
                  onChange={(e) =>
                    updateSelectedItem((it) =>
                      it.type === 'text' ? { ...it, text: e.target.value } : it,
                    )
                  }
                  placeholder="Write lettering..."
                  className="w-full rounded-lg border border-[#D4BC96] bg-white px-2.5 py-1 text-base font-hand text-[#382B22]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'hand', label: 'Hand' },
                        { id: 'display', label: 'Serif' },
                        { id: 'sans', label: 'Clean' },
                      ] as const
                    ).map((f) => {
                      const isActive =
                        selectedContext.item.type === 'text' &&
                        selectedContext.item.fontStyle === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() =>
                            updateSelectedItem((it) =>
                              it.type === 'text' ? { ...it, fontStyle: f.id } : it,
                            )
                          }
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                            isActive
                              ? 'bg-[#382B22] text-white border-[#382B22]'
                              : 'bg-white text-[#382B22] border-[#D4BC96]'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1">
                    {TEXT_INK_COLORS.map((hex) => {
                      const isActive =
                        selectedContext.item.type === 'text' && selectedContext.item.color === hex;
                      return (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Ink color ${hex}`}
                          aria-pressed={isActive}
                          onClick={() =>
                            updateSelectedItem((it) =>
                              it.type === 'text' ? { ...it, color: hex } : it,
                            )
                          }
                          style={{ backgroundColor: hex }}
                          className={`w-5 h-5 rounded-full border cursor-pointer ${
                            isActive
                              ? 'border-2 border-[#9B4228] ring-2 ring-[#F4D38B] scale-110'
                              : 'border-[#8C735B]'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 justify-between">
              <div className="inline-flex items-center rounded-lg border border-[#D4BC96] bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedItem((it) => ({
                      ...it,
                      width: Math.max(10, Math.round(it.width - 5)),
                    }))
                  }
                  title="Smaller"
                  aria-label="Decrease item size"
                  className="px-2 py-1 text-[#382B22] hover:bg-[#F6EFE2] cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 text-[10px] font-bold text-[#5A473A]">{Math.round(selectedContext.item.width)}%</span>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedItem((it) => ({
                      ...it,
                      width: Math.min(88, Math.round(it.width + 5)),
                    }))
                  }
                  title="Larger"
                  aria-label="Increase item size"
                  className="px-2 py-1 text-[#382B22] hover:bg-[#F6EFE2] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1 ml-auto flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedItem((it) => ({
                      ...it,
                      zIndex: minZ(selectedContext.page),
                    }))
                  }
                  title="Send to Back"
                  aria-label="Send item to back"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#D4BC96] text-[11px] font-semibold text-[#382B22] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedItem((it) => ({
                      ...it,
                      zIndex: maxZ(selectedContext.page),
                    }))
                  }
                  title="Bring to Front"
                  aria-label="Bring item to front"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#D4BC96] text-[11px] font-semibold text-[#382B22] cursor-pointer"
                >
                  <Layers className="w-3 h-3" aria-hidden="true" />
                  Front
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  title="Duplicate"
                  aria-label="Duplicate item"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#D4BC96] text-[11px] font-semibold text-[#382B22] cursor-pointer"
                >
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  {!isMobile && 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={deleteSelectedItem}
                  title="Delete"
                  aria-label="Delete item"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FCE8E6] text-[#8E2424] text-[11px] font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {!isMobile && 'Remove'}
                </button>
                <button
                  type="button"
                  aria-label="Close item toolbar"
                  onClick={() => setSelectedItemId(null)}
                  className="p-1 rounded-lg hover:bg-black/5 text-[#5A473A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Template Picker Drawer */}
      {showTemplateDrawer && (
        <div className="shrink-0 bg-[#FFFDF8] border-t border-[#D4BC96] px-3 py-3 shadow-lg">
          <div className="max-w-4xl mx-auto space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#382B22]">
                Quick Page Layouts (re-arranges photos &amp; notes on this page)
              </span>
              <div className="flex items-center gap-2">
                {lastPageBackup && (
                  <button
                    type="button"
                    onClick={handleUndoLayout}
                    className="px-2 py-0.5 rounded-full bg-[#EFE3CF] hover:bg-[#E2D1B5] text-[11px] font-bold text-[#382B22] cursor-pointer"
                  >
                    Undo layout
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close layout drawer"
                  onClick={() => {
                    setShowTemplateDrawer(false);
                    setPendingLayoutConfirm(null);
                  }}
                  className="p-1 rounded-full hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-4 h-4 text-[#5A473A]" />
                </button>
              </div>
            </div>
            {pendingLayoutConfirm && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FCE8E6] border border-[#E69E87] px-3 py-2 text-xs text-[#8E2424]"
              >
                <span className="font-semibold">
                  {pendingLayoutConfirm === 'blank'
                    ? 'I-clear lahat ng items at doodles sa page na ito?'
                    : 'Papalitan ng layout na ito ang ibang notes/stickers sa page.'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => executeApplyTemplate(pendingLayoutConfirm)}
                    className="px-2.5 py-1 rounded-lg bg-[#8E2424] text-white font-bold cursor-pointer"
                  >
                    Continue
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingLayoutConfirm(null)}
                    className="px-2.5 py-1 rounded-lg bg-white text-[#382B22] border border-[#D4BC96] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            <div className={`grid gap-2 ${isMobile ? 'grid-cols-2' : 'grid-cols-4'}`}>
              {(
                [
                  { id: 'polaroid-note', title: 'Polaroid + Note', desc: '1 big photo & sticky note' },
                  { id: 'two-photos', title: '2-Photo Collage', desc: 'Tilted duo + calligraphy' },
                  { id: 'film-ticket', title: 'Film & Stamps', desc: 'Film strip + ticket + date' },
                  { id: 'blank', title: 'Clear / Blank', desc: 'Start fresh on this page' },
                ] as Array<{ id: TemplateId; title: string; desc: string }>
              ).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplyTemplate(tpl.id)}
                  className="text-left p-2.5 rounded-xl bg-[#FBF6EB] hover:bg-[#EFE3CF] border border-[#E5D5BC] transition cursor-pointer"
                >
                  <div className="text-xs font-bold text-[#382B22]">{tpl.title}</div>
                  <div className="text-[10px] text-[#5A473A]">{tpl.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sticker Picker Drawer */}
      {showStickerDrawer && (
        <div className="shrink-0 bg-[#FFFDF8] border-t border-[#D4BC96] px-3 py-3 shadow-lg">
          <div className="max-w-4xl mx-auto space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Sticker categories"
                className={`${
                  isMobile ? 'grid grid-cols-4 gap-1 flex-1' : 'flex items-center gap-1.5 flex-wrap'
                }`}
              >
                {(
                  [
                    { id: 'adventure', label: 'Adventure' },
                    { id: 'cute', label: isMobile ? 'Cute' : 'Cute & Kilig' },
                    { id: 'washi', label: isMobile ? 'Washi' : 'Washi Tapes' },
                    { id: 'stamps', label: 'Stamps' },
                  ] as Array<{ id: StickerCategory; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={stickerTab === tab.id}
                    onClick={() => setStickerTab(tab.id)}
                    className={`px-2 py-1 rounded-full text-[11px] font-semibold cursor-pointer text-center ${
                      stickerTab === tab.id
                        ? 'bg-[#A84D33] text-white'
                        : 'bg-[#F6EFE2] text-[#5A473A] hover:bg-[#EAE0CC]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label="Close sticker drawer"
                onClick={() => setShowStickerDrawer(false)}
                className="p-1 rounded-full hover:bg-black/5 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 text-[#5A473A]" />
              </button>
            </div>

            <div
              className={`grid gap-2 max-h-40 overflow-y-auto pr-1 ${
                isMobile ? 'grid-cols-4' : 'grid-cols-6'
              }`}
            >
              {STICKERS.filter((s) => s.category === stickerTab).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleAddSticker(st.id, st.defaultWidth)}
                  className="flex flex-col items-center justify-center p-1.5 rounded-xl bg-[#FBF6EB] hover:bg-[#EFE3CF] border border-[#E5D5BC] transition cursor-pointer"
                >
                  <div className="w-10 h-9 flex items-center justify-center">
                    {st.render('max-w-full max-h-full')}
                  </div>
                  <span className="text-[10px] leading-tight font-semibold text-[#5A473A] mt-1 text-center break-words max-w-full">
                    {st.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Paper Style Picker Drawer */}
      {isMobile && showPaperDrawer && activePage && (
        <div className="shrink-0 bg-[#FFF8EB] border-t border-[#D4BC96] px-2.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center flex-wrap gap-1.5">
            <span className="text-[11px] font-bold text-[#5A473A] mr-0.5">Paper:</span>
            {PAPER_OPTIONS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={activePage.paperStyle === p.id}
                onClick={() => updateSpreadPage(activeSide, { ...activePage, paperStyle: p.id })}
                className={`px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer ${
                  activePage.paperStyle === p.id
                    ? 'bg-[#382B22] text-white'
                    : 'bg-white border border-[#D4BC96] text-[#5A473A]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Close paper drawer"
            onClick={() => setShowPaperDrawer(false)}
            className="p-1 rounded-full hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 text-[#5A473A]" />
          </button>
        </div>
      )}

      {/* Doodle Pen & Eraser Bar */}
      {doodleMode && (
        <div className="shrink-0 bg-[#FFF8EB] border-t border-[#D4BC96] px-2.5 py-2 flex flex-col items-center gap-1.5">
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {DOODLE_MODES.map((m) => {
              const isActive = !doodleEraser && doodlePenMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setDoodleEraser(false);
                    setDoodlePenMode(m.id);
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    isActive
                      ? 'bg-[#382B22] text-white border-[#382B22]'
                      : 'bg-white text-[#5A473A] border-[#D4BC96]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={doodleEraser}
              onClick={() => setDoodleEraser((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                doodleEraser
                  ? 'bg-[#A84D33] text-white border-[#A84D33]'
                  : 'bg-white text-[#382B22] border-[#D4BC96]'
              }`}
            >
              <Eraser className="w-3 h-3" aria-hidden="true" />
              Erase Tap
            </button>
          </div>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            {DOODLE_COLORS.map((hex) => {
              const isActive = !doodleEraser && doodleColor === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Doodle color ${hex}`}
                  aria-pressed={isActive}
                  onClick={() => {
                    setDoodleEraser(false);
                    setDoodleColor(hex);
                  }}
                  style={{ backgroundColor: hex }}
                  className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                    isActive ? 'border-[#382B22] scale-110' : 'border-white'
                  }`}
                />
              );
            })}
            <button
              type="button"
              onClick={handleUndoDoodle}
              className="px-2.5 py-1 rounded-lg bg-white border border-[#D4BC96] text-xs font-semibold text-[#382B22] cursor-pointer"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => {
                setDoodleMode(false);
                setDoodleEraser(false);
              }}
              className="px-3 py-1 rounded-lg bg-[#2F5233] text-white text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Bottom Creative Dock */}
      {isMobile ? (
        <footer className="shrink-0 bg-[#FFFDF8] border-t border-[#D4BC96] px-1.5 py-1.5">
          <div className="grid grid-cols-7 gap-1">
            <button
              type="button"
              disabled={!currentSpread}
              onClick={() => {
                setShowStickerDrawer(false);
                setShowPaperDrawer(false);
                setShowTemplateDrawer(false);
                setShowCamera(true);
              }}
              className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-[#A84D33] text-white text-[9.5px] font-bold shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>Photo</span>
            </button>

            <button
              type="button"
              disabled={!currentSpread}
              aria-pressed={showStickerDrawer}
              onClick={() => {
                setShowPaperDrawer(false);
                setShowTemplateDrawer(false);
                setDoodleMode(false);
                setDoodleEraser(false);
                setShowStickerDrawer((v) => !v);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[9.5px] font-bold border cursor-pointer disabled:opacity-50 ${
                showStickerDrawer
                  ? 'bg-[#F4D38B] border-[#C8A657] text-[#382B22]'
                  : 'bg-[#F6EFE2] border-[#D4BC96] text-[#382B22]'
              }`}
            >
              <Sparkles className="w-4 h-4 text-[#9B4228]" aria-hidden="true" />
              <span>Stick</span>
            </button>

            <button
              type="button"
              disabled={!currentSpread}
              onClick={() => {
                setShowStickerDrawer(false);
                setShowPaperDrawer(false);
                setShowTemplateDrawer(false);
                handleAddNote();
              }}
              className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-[#F6EFE2] border border-[#D4BC96] text-[#382B22] text-[9.5px] font-bold cursor-pointer disabled:opacity-50"
            >
              <StickyNote className="w-4 h-4 text-[#2F5233]" aria-hidden="true" />
              <span>Note</span>
            </button>

            <button
              type="button"
              disabled={!currentSpread}
              onClick={() => {
                setShowStickerDrawer(false);
                setShowPaperDrawer(false);
                setShowTemplateDrawer(false);
                handleAddPromptNote();
              }}
              title="Add memory prompt idea"
              className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-[#FCEEE8] border border-[#E8B2A1] text-[#8E3F29] text-[9.5px] font-bold cursor-pointer disabled:opacity-50"
            >
              <Lightbulb className="w-4 h-4 text-[#9B4228]" aria-hidden="true" />
              <span>Idea</span>
            </button>

            <button
              type="button"
              disabled={!currentSpread}
              onClick={() => {
                setShowStickerDrawer(false);
                setShowPaperDrawer(false);
                setShowTemplateDrawer(false);
                handleAddText();
              }}
              className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl bg-[#F6EFE2] border border-[#D4BC96] text-[#382B22] text-[9.5px] font-bold cursor-pointer disabled:opacity-50"
            >
              <Type className="w-4 h-4 text-[#9B4228]" aria-hidden="true" />
              <span>Text</span>
            </button>

            <button
              type="button"
              disabled={!currentSpread}
              aria-pressed={doodleMode}
              onClick={() => {
                setSelectedItemId(null);
                setShowStickerDrawer(false);
                setShowPaperDrawer(false);
                setShowTemplateDrawer(false);
                setDoodleEraser(false);
                setDoodleMode((v) => !v);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[9.5px] font-bold border cursor-pointer disabled:opacity-50 ${
                doodleMode
                  ? 'bg-[#2F5233] border-[#2F5233] text-white'
                  : 'bg-[#F6EFE2] border-[#D4BC96] text-[#382B22]'
              }`}
            >
              <PenTool className="w-4 h-4" aria-hidden="true" />
              <span>Draw</span>
            </button>

            <button
              type="button"
              disabled={!currentSpread}
              aria-pressed={showPaperDrawer}
              onClick={() => {
                setShowStickerDrawer(false);
                setShowTemplateDrawer(false);
                setDoodleMode(false);
                setDoodleEraser(false);
                setShowPaperDrawer((v) => !v);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[9.5px] font-bold border cursor-pointer disabled:opacity-50 ${
                showPaperDrawer
                  ? 'bg-[#382B22] border-[#382B22] text-white'
                  : 'bg-[#F6EFE2] border-[#D4BC96] text-[#382B22]'
              }`}
            >
              <Palette className="w-4 h-4" aria-hidden="true" />
              <span>Paper</span>
            </button>
          </div>
        </footer>
      ) : (
        <footer className="shrink-0 bg-[#FFFDF8] border-t border-[#D4BC96] px-4 py-2">
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!currentSpread}
                onClick={() => setShowCamera(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#A84D33] text-white text-sm font-semibold shadow-xs hover:brightness-105 cursor-pointer shrink-0 disabled:opacity-50"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Add Photo</span>
              </button>

              <button
                type="button"
                disabled={!currentSpread}
                aria-pressed={showStickerDrawer}
                onClick={() => {
                  setShowTemplateDrawer(false);
                  setShowStickerDrawer((v) => !v);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold border cursor-pointer shrink-0 disabled:opacity-50 ${
                  showStickerDrawer
                    ? 'bg-[#F4D38B] border-[#C8A657] text-[#382B22]'
                    : 'bg-[#F6EFE2] border-[#D4BC96] text-[#382B22] hover:bg-[#EFE3CF]'
                }`}
              >
                <Sparkles className="w-4 h-4 text-[#9B4228]" aria-hidden="true" />
                <span>Stickers</span>
              </button>

              <button
                type="button"
                disabled={!currentSpread}
                onClick={handleAddNote}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F6EFE2] border border-[#D4BC96] text-[#382B22] hover:bg-[#EFE3CF] text-sm font-semibold cursor-pointer shrink-0 disabled:opacity-50"
              >
                <StickyNote className="w-4 h-4 text-[#2F5233]" aria-hidden="true" />
                <span>Note</span>
              </button>

              <button
                type="button"
                disabled={!currentSpread}
                onClick={handleAddPromptNote}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FCEEE8] border border-[#E8B2A1] text-[#8E3F29] hover:bg-[#F8DFD6] text-sm font-semibold cursor-pointer shrink-0 disabled:opacity-50"
              >
                <Lightbulb className="w-4 h-4 text-[#9B4228]" aria-hidden="true" />
                <span>Prompt</span>
              </button>

              <button
                type="button"
                disabled={!currentSpread}
                onClick={handleAddText}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F6EFE2] border border-[#D4BC96] text-[#382B22] hover:bg-[#EFE3CF] text-sm font-semibold cursor-pointer shrink-0 disabled:opacity-50"
              >
                <Type className="w-4 h-4 text-[#9B4228]" aria-hidden="true" />
                <span>Text</span>
              </button>

              <button
                type="button"
                disabled={!currentSpread}
                aria-pressed={doodleMode}
                onClick={() => {
                  setSelectedItemId(null);
                  setDoodleEraser(false);
                  setDoodleMode((v) => !v);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold border cursor-pointer shrink-0 disabled:opacity-50 ${
                  doodleMode
                    ? 'bg-[#2F5233] border-[#2F5233] text-white'
                    : 'bg-[#F6EFE2] border-[#D4BC96] text-[#382B22] hover:bg-[#EFE3CF]'
                }`}
              >
                <PenTool className="w-4 h-4" aria-hidden="true" />
                <span>Doodle</span>
              </button>
            </div>

            {/* Paper style switcher for active page */}
            {activePage && (
              <div className="flex flex-wrap items-center gap-1 shrink-0 md:pl-2 md:border-l border-[#E5D5BC]">
                <span className="hidden lg:inline text-[11px] font-semibold text-[#5A473A] mr-1">
                  Paper:
                </span>
                {PAPER_OPTIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={activePage.paperStyle === p.id}
                    onClick={() => updateSpreadPage(activeSide, { ...activePage, paperStyle: p.id })}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      activePage.paperStyle === p.id
                        ? 'bg-[#382B22] text-white'
                        : 'bg-[#F6EFE2] text-[#5A473A] hover:bg-[#EAE0CC]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </footer>
      )}

      {showCamera && (
        <CameraModal
          title="Mag-add ng Photo sa Scrapbook"
          onCapture={handleAddPhoto}
          onClose={() => setShowCamera(false)}
        />
      )}
    </div>
  );
};
