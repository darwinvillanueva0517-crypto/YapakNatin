export type FrameStyle = 'polaroid' | 'washi' | 'torn' | 'stamp' | 'film';

export type PhotoFilter = 'none' | 'warm' | 'vintage' | 'bw' | 'pastel';

export type PhotoAspect = '4/3' | '1/1' | '3/4' | 'arch';

export type PaperStyle = 'kraft' | 'dotted' | 'lined' | 'grid' | 'parchment';

export type CoverTheme = 'leather' | 'forest' | 'terracotta' | 'kraft';

export type MoodTag = 'Kilig' | 'Chill' | 'Adventure' | 'Food Trip' | 'Road Trip' | 'Beach';

export type DoodleMode = 'pen' | 'marker' | 'highlighter' | 'dashed';

export interface BaseCanvasItem {
  id: string;
  x: number; // percentage 0..100 from left of page
  y: number; // percentage 0..100 from top of page
  width: number; // percentage 10..88 of page width
  rotation: number; // degrees -40..40
  zIndex: number;
}

export interface PhotoCanvasItem extends BaseCanvasItem {
  type: 'photo';
  imageUrl: string;
  caption: string;
  frameStyle: FrameStyle;
  tapeColor?: string;
  photoFilter?: PhotoFilter;
  aspectRatio?: PhotoAspect;
}

export interface StickerCanvasItem extends BaseCanvasItem {
  type: 'sticker';
  stickerId: string;
  label?: string;
}

export interface NoteCanvasItem extends BaseCanvasItem {
  type: 'note';
  text: string;
  paperColor: 'butter' | 'blush' | 'sage' | 'kraft' | 'sky';
}

export interface TextCanvasItem extends BaseCanvasItem {
  type: 'text';
  text: string;
  fontStyle: 'hand' | 'display' | 'sans';
  color: string;
  align?: 'left' | 'center' | 'right';
}

export type CanvasItem = PhotoCanvasItem | StickerCanvasItem | NoteCanvasItem | TextCanvasItem;

export interface DoodleStroke {
  id: string;
  points: Array<{ x: number; y: number }>; // normalized 0..100
  color: string;
  width: number;
  mode?: DoodleMode;
}

export interface ScrapbookPage {
  id: string;
  title?: string;
  paperStyle: PaperStyle;
  items: CanvasItem[];
  doodles: DoodleStroke[];
}

export interface ScrapbookSpread {
  id: string;
  label: string;
  leftPage: ScrapbookPage;
  rightPage: ScrapbookPage;
}

export interface MemoryPin {
  id: string;
  title: string;
  locationName: string;
  lat: number;
  lng: number;
  dateVisited: string; // YYYY-MM-DD
  mood: MoodTag;
  summary: string;
  status?: 'visited' | 'wishlist';
  songTitle?: string;
  songUrl?: string;
  spreads: ScrapbookSpread[];
  createdAt: string;
  updatedAt: string;
}

export interface JournalSettings {
  bookTitle: string;
  coupleNames: string;
  tagline: string;
  coverTheme: CoverTheme;
  coverPhotoUrl?: string;
  anniversaryDate?: string;
  soundEnabled?: boolean;
}

export interface PHPlacePreset {
  name: string;
  region: string;
  lat: number;
  lng: number;
}
