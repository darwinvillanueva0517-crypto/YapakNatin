import phGeoRaw from '../data/phProvinces.json';
import type { MemoryPin } from '../types/scrapbook';

interface ProvinceBounds {
  name: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}

function extractProvinceName(props: Record<string, unknown> | null | undefined): string {
  return (
    (props?.name as string | undefined) ||
    (props?.adm2_en as string | undefined) ||
    (props?.adm1_en as string | undefined) ||
    'Philippines'
  );
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonCoords(lng: number, lat: number, rings: number[][][]): boolean {
  if (!rings.length || !pointInRing(lng, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lng, lat, rings[i])) return false;
  }
  return true;
}

function pointInGeometry(
  lng: number,
  lat: number,
  geom: GeoJSON.Polygon | GeoJSON.MultiPolygon,
): boolean {
  if (geom.type === 'Polygon') {
    return pointInPolygonCoords(lng, lat, geom.coordinates);
  }
  return geom.coordinates.some((poly) => pointInPolygonCoords(lng, lat, poly));
}

const PROVINCE_BOUNDS: ProvinceBounds[] = (() => {
  const fc = phGeoRaw as unknown as {
    features?: Array<{
      properties?: Record<string, unknown>;
      geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon;
    }>;
  };
  const out: ProvinceBounds[] = [];
  for (const feat of fc.features ?? []) {
    if (!feat.geometry) continue;
    let minLat = 90;
    let maxLat = -90;
    let minLng = 180;
    let maxLng = -180;
    const walk = (coords: unknown) => {
      if (!Array.isArray(coords)) return;
      if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
        const lng = coords[0];
        const lat = coords[1];
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        return;
      }
      coords.forEach(walk);
    };
    walk(feat.geometry.coordinates);
    out.push({
      name: extractProvinceName(feat.properties),
      minLat,
      maxLat,
      minLng,
      maxLng,
      geometry: feat.geometry,
    });
  }
  return out;
})();

export const ALL_PH_PROVINCE_NAMES: string[] = Array.from(
  new Set(PROVINCE_BOUNDS.map((p) => p.name)),
).sort((a, b) => a.localeCompare(b));

const PROVINCE_NAMES_BY_LENGTH = [...ALL_PH_PROVINCE_NAMES].sort(
  (a, b) => b.length - a.length || a.localeCompare(b),
);

const METRO_MANILA_PROVINCE =
  ALL_PH_PROVINCE_NAMES.find((name) =>
    /^(metro(?:politan)?\s+manila|ncr|national\s+capital\s+region)$/i.test(name.trim()),
  ) ??
  ALL_PH_PROVINCE_NAMES.find((name) => /\b(metro\s+manila|ncr)\b/i.test(name)) ??
  null;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Validates and normalizes strict `YYYY-MM-DD` calendar dates so empty or malformed
 * `dateVisited` values cannot corrupt chronological `latestDate` comparisons.
 */
export function parseStrictIsoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
}

export function findProvinceForPin(pin: MemoryPin): string | null {
  if (!pin || !isValidLatLng(pin.lat, pin.lng)) return null;

  for (const prov of PROVINCE_BOUNDS) {
    if (
      pin.lat >= prov.minLat &&
      pin.lat <= prov.maxLat &&
      pin.lng >= prov.minLng &&
      pin.lng <= prov.maxLng &&
      pointInGeometry(pin.lng, pin.lat, prov.geometry)
    ) {
      return prov.name;
    }
  }

  const isInsidePhilippinesBox =
    pin.lat >= 4.2 && pin.lat <= 21.8 && pin.lng >= 116.0 && pin.lng <= 127.6;
  if (!isInsidePhilippinesBox) return null;

  const rawLoc = typeof pin.locationName === 'string' ? pin.locationName.trim() : '';
  if (!rawLoc) return null;

  // Prefer exact word-boundary matches (longest names first) before any substring fallback
  const wordBoundaryMatch = PROVINCE_NAMES_BY_LENGTH.find((name) =>
    new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i').test(rawLoc),
  );
  if (wordBoundaryMatch) return wordBoundaryMatch;

  // Map Manila / NCR references to the canonical Metro Manila / NCR province entry
  if (
    METRO_MANILA_PROVINCE &&
    /\b(metro\s+manila|manila|ncr|national\s+capital\s+region)\b/i.test(rawLoc)
  ) {
    return METRO_MANILA_PROVINCE;
  }

  // Broader substring fallback only for longer province names so short names don't collide inside words
  const locLower = rawLoc.toLowerCase();
  const bySubstring = PROVINCE_NAMES_BY_LENGTH.find(
    (name) => name.length >= 6 && locLower.includes(name.toLowerCase()),
  );
  return bySubstring ?? null;
}

export interface VisitedProvinceSummary {
  visitedMap: Map<string, { count: number; latestDate: string }>;
  visitedCount: number;
  totalCount: number;
}

export function computeVisitedProvinces(pins: MemoryPin[]): VisitedProvinceSummary {
  const visitedMap = new Map<string, { count: number; latestDate: string }>();
  if (!Array.isArray(pins)) {
    return {
      visitedMap,
      visitedCount: 0,
      totalCount: ALL_PH_PROVINCE_NAMES.length,
    };
  }

  for (const pin of pins) {
    if (!pin || pin.status === 'wishlist') continue;
    const prov = findProvinceForPin(pin);
    if (!prov) continue;

    const validDate = parseStrictIsoDate(pin.dateVisited) ?? '';
    const prev = visitedMap.get(prov);
    if (!prev) {
      visitedMap.set(prov, { count: 1, latestDate: validDate });
    } else {
      const latestDate =
        validDate && (!prev.latestDate || validDate > prev.latestDate)
          ? validDate
          : prev.latestDate;
      visitedMap.set(prov, {
        count: prev.count + 1,
        latestDate,
      });
    }
  }
  return {
    visitedMap,
    visitedCount: visitedMap.size,
    totalCount: ALL_PH_PROVINCE_NAMES.length,
  };
}
