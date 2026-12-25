import type { ScrapbookPage, ScrapbookSpread } from '../types/scrapbook';

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Local YYYY-MM-DD date string (avoids UTC midnight off-by-one in PH UTC+8). */
export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createBlankPage(
  paperStyle: ScrapbookPage['paperStyle'] = 'dotted',
  title = '',
): ScrapbookPage {
  return {
    id: uid('page'),
    title,
    paperStyle,
    items: [],
    doodles: [],
  };
}

export function createBlankSpread(label = 'New Memory Page'): ScrapbookSpread {
  return {
    id: uid('spread'),
    label,
    leftPage: createBlankPage('kraft'),
    rightPage: createBlankPage('dotted'),
  };
}

/**
 * Compresses an image File or Blob into a crisp JPEG data URL
 * (max 1200px wide/tall) so IndexedDB & cloud storage remain snappy.
 */
export async function compressImageToDataUrl(
  fileOrBlob: Blob,
  maxDimension = 1200,
  quality = 0.85,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(fileOrBlob);
    const img = new Image();
    const cleanup = () => URL.revokeObjectURL(objectUrl);

    img.onerror = () => {
      cleanup();
      reject(new Error('Unsupported or corrupt image file'));
    };
    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (!width || !height) {
          cleanup();
          reject(new Error('Image has zero dimensions'));
          return;
        }
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup();
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        // Fill white background before drawing so transparent PNGs don't turn black in JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const output = canvas.toDataURL('image/jpeg', quality);
        cleanup();
        if (!output || output === 'data:,') {
          reject(new Error('Could not encode compressed image'));
          return;
        }
        resolve(output);
      } catch (err) {
        cleanup();
        reject(err instanceof Error ? err : new Error('Failed to process image'));
      }
    };
    img.src = objectUrl;
  });
}

export function parseStrictIsoDate(isoDate?: string): { y: number; m: number; d: number } | null {
  if (!isoDate || typeof isoDate !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(y, m - 1, d);
  check.setFullYear(y);
  if (check.getFullYear() !== y || check.getMonth() !== m - 1 || check.getDate() !== d) {
    return null;
  }
  return { y, m, d };
}

export function formatNiceDate(isoDate: string): string {
  const parsed = parseStrictIsoDate(isoDate);
  if (!parsed) return isoDate || '';
  const dt = new Date(parsed.y, parsed.m - 1, parsed.d);
  dt.setFullYear(parsed.y);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
