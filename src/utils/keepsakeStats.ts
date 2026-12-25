import type { MemoryPin } from '../types/scrapbook';
import { findProvinceForPin, parseStrictIsoDate } from './phProvincesTracker';

export function travelStats(pins: MemoryPin[]) {
  const stamps = new Map<string, MemoryPin[]>();
  let trips = 0;
  let photos = 0;
  for (const pin of pins) {
    if (pin.status === 'wishlist') continue;
    trips++;
    for (const spread of pin.spreads) {
      for (const page of [spread.leftPage, spread.rightPage]) {
        for (const item of page.items) if (item.type === 'photo') photos++;
      }
    }
    const name = findProvinceForPin(pin);
    if (!name) continue;
    const visits = stamps.get(name) ?? [];
    visits.push(pin);
    stamps.set(name, visits);
  }
  return {
    trips, photos,
    stamps: [...stamps].map(([name, visits]) => ({
      name, visits: visits.sort((a, b) => a.dateVisited.localeCompare(b.dateVisited)),
    })).sort((a, b) => b.visits[0].dateVisited.localeCompare(a.visits[0].dateVisited)),
  };
}

export function highlightsFor(pins: MemoryPin[], today: string) {
  const visited = pins
    .filter((pin) => pin.status !== 'wishlist' && parseStrictIsoDate(pin.dateVisited) && pin.dateVisited <= today)
    .sort((a, b) => b.dateVisited.localeCompare(a.dateVisited));
  const anniversaries = visited.filter((pin) =>
    pin.dateVisited < today && pin.dateVisited.slice(5) === today.slice(5),
  );
  return anniversaries.length
    ? { onThisDay: true, memories: anniversaries }
    : { onThisDay: false, memories: visited.slice(0, 1) };
}

/** Only deep-link to actual Spotify tracks. Strip referral and tracking parameters. */
export function spotifyTrack(value?: string): string | null {
  if (!value) return null;
  const match = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([a-zA-Z0-9]{22})\/?(?:[?#].*)?$/i
    .exec(value.trim());
  return match ? 'https://open.spotify.com/track/' + match[1] : null;
}
