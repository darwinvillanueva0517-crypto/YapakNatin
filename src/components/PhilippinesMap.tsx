import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Award,
  BookOpen,
  Building2,
  CalendarHeart,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Compass,
  Globe2,
  Heart,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  MapPinPlus,
  Mountain,
  Search,

  Sparkles,
  Umbrella,
  X,
} from 'lucide-react';
import { PH_PLACE_PRESETS } from '../data/phPlaces';
import { PH_PROVINCE_CITIES } from '../data/phProvinceCities';
import phGeoRaw from '../data/phProvinces.json';
import { useIsMobile } from '../hooks/useIsMobile';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { JournalSettings, MemoryPin, MoodTag } from '../types/scrapbook';
import { createBlankSpread, formatNiceDate, getLocalTodayIso, uid } from '../utils/imageUtils';
import { ALL_PH_PROVINCE_NAMES, computeVisitedProvinces } from '../utils/phProvincesTracker';
import { CameraModal } from './CameraModal';

interface PhilippinesMapProps {
  pins: MemoryPin[];
  settings: JournalSettings;
  onSelectPin: (pin: MemoryPin) => void;
  onCreatePin: (pin: MemoryPin) => Promise<boolean>;
  scope: string;
  onUpdatePin?: (pin: MemoryPin) => void;
  onOpenCover: () => void;
  onOpenRecap: () => void;
  quickCameraOpen: boolean;
  onSetQuickCameraOpen: (open: boolean) => void;
  forceMobile?: boolean;
  isCovered?: boolean;

}

const MOODS: MoodTag[] = ['Kilig', 'Adventure', 'Chill', 'Beach', 'Food Trip', 'Road Trip'];

interface WorldSearchResult {
  name: string;
  region: string;
  category?: string;
  lat: number;
  lng: number;
  zoomHint?: number;
  isPhilippines?: boolean;
}

const PH_BBOX = '116.5,4.4,127.0,21.3';

function escapeHtml(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeImageSrc(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (/^blob:/i.test(trimmed)) return true;
  if (/^data:image\/(png|jpe?g|webp|gif|avif|bmp)(?:;[a-z0-9=+-]+)*;base64,/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isWithinPhilippines(lat: number, lng: number, countryOrRegion?: string): boolean {
  if (countryOrRegion && /\bphilippines\b/i.test(countryOrRegion)) return true;
  return lat >= 4.4 && lat <= 21.3 && lng >= 116.5 && lng <= 127.0;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const rawA =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const a = Math.min(1, Math.max(0, rawA));
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistanceLabel(km: number): string {
  if (!Number.isFinite(km)) return '';
  if (km < 1) return `${Math.max(50, Math.round(km * 1000))} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

function scoreSearchPlace(
  place: WorldSearchResult,
  queryRaw: string,
  refLat: number,
  refLng: number,
): { score: number; distKm: number } {
  const q = queryRaw.trim().toLowerCase();
  const nameLower = place.name.toLowerCase();
  const shortName = nameLower.split(',')[0].trim();
  const fullLower = `${nameLower} ${place.region.toLowerCase()} ${(place.category ?? '').toLowerCase()}`;
  const tokens = q.split(/\s+/).filter(Boolean);

  let textScore = 0;
  if (shortName === q || nameLower === q) {
    textScore = 1000;
  } else if (shortName.startsWith(q) || nameLower.startsWith(q)) {
    textScore = 720;
  } else if (nameLower.includes(q)) {
    textScore = 560;
  } else if (tokens.length > 0 && tokens.every((t) => nameLower.includes(t))) {
    textScore = 440;
  } else if (tokens.length > 0 && tokens.every((t) => fullLower.includes(t))) {
    textScore = 300;
  } else if (tokens.length > 0) {
    const matched = tokens.filter((t) => fullLower.includes(t)).length;
    textScore = (matched / tokens.length) * 160;
  }

  const isPh = place.isPhilippines ?? isWithinPhilippines(place.lat, place.lng, place.region);
  const distKm = haversineKm(refLat, refLng, place.lat, place.lng);
  const proximityBoost = 240 / (1 + distKm / 16);
  const phTieBreak = isPh ? 95 : 0;

  return { score: textScore + phTieBreak + proximityBoost, distKm };
}

const RECENT_SEARCHES_KEY = 'yapak-natin-recent-searches';

const QUICK_CATEGORIES = [
  { id: 'cafes', label: 'Cafés', query: 'cafe coffee', icon: 'coffee' },
  { id: 'beaches', label: 'Beaches', query: 'beach resort', icon: 'beach' },
  { id: 'mountains', label: 'Mountains', query: 'mountain peak viewpoint', icon: 'mountain' },
  { id: 'parks', label: 'Attractions', query: 'park tourist attraction', icon: 'sparkles' },
] as const;

function formatCategoryLabel(rawValue?: string, rawKey?: string): string {
  const genericValues = new Set(['yes', 'no', 'true', 'designated', 'permissive']);
  const raw = !rawValue || genericValues.has(rawValue.toLowerCase()) ? rawKey : rawValue;
  if (!raw) return 'Place';
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function zoomForPlaceType(osmValue?: string, osmKey?: string): number {
  if (osmValue === 'country') return 6;
  if (osmValue === 'state' || osmValue === 'province' || osmValue === 'region') return 9;
  if (osmValue === 'city' || osmValue === 'town' || osmValue === 'municipality') return 12;
  if (osmKey === 'place') return 13;
  return 15;
}

interface MuniCityFeature {
  type: 'Feature';
  properties: {
    name: string;
    prov: string;
    kind: 'city' | 'town';
  };
  geometry: GeoJSON.Geometry;
}

interface MuniCityItem {
  name: string;
  prov: string;
  kind: 'city' | 'town';
  lat: number;
  lng: number;
  feature?: MuniCityFeature;
}

function getGeometryCenter(geom: GeoJSON.Geometry): { lat: number; lng: number } {
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;

  const visit = (coords: unknown) => {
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
    coords.forEach(visit);
  };

  if (geom && 'coordinates' in geom) {
    visit(geom.coordinates);
  }
  if (minLat > maxLat || minLng > maxLng) {
    return { lat: 12.8797, lng: 121.774 };
  }
  return { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 };
}

export const PhilippinesMap: React.FC<PhilippinesMapProps> = ({
  pins,
  settings,
  onSelectPin,
  onCreatePin,
  onUpdatePin,
  onOpenCover,
  onOpenRecap,
  quickCameraOpen,
  onSetQuickCameraOpen,
  forceMobile = false,
  isCovered = false,
  scope,
}) => {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const atlasTileRef = useRef<L.TileLayer | null>(null);
  const atlasDetailTileRef = useRef<L.TileLayer | null>(null);
  const streetTileRef = useRef<L.TileLayer | null>(null);
  const geoLayerRef = useRef<L.GeoJSON | null>(null);
  const selectedCitiesLayerRef = useRef<L.LayerGroup | null>(null);
  const searchMarkerLayerRef = useRef<L.LayerGroup | null>(null);
  const locationMarkerLayerRef = useRef<L.LayerGroup | null>(null);
  const pinsLayerRef = useRef<L.LayerGroup | null>(null);
  const searchSeqRef = useRef(0);
  const activeSearchAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const skipNextDebounceRef = useRef(false);
  const reverseGeoSeqRef = useRef(0);
  const reverseGeoAbortRef = useRef<AbortController | null>(null);

  const [mapStyle, setMapStyle] = useState<'atlas' | 'street'>('atlas');
  const [dropMode, setDropMode] = useState(false);
  const dropModeRef = useRef(false);
  const isMobile = useIsMobile(forceMobile);
  const isMobileRef = useRef(isMobile);

  useEffect(() => {
    dropModeRef.current = dropMode;
  }, [dropMode]);

  useEffect(() => {
    isMobileRef.current = isMobile;
  }, [isMobile]);

  const [tappedProvince, setTappedProvince] = useState<{
    name: string;
    lat: number;
    lng: number;
  } | null>(null);
  const [searchedPlace, setSearchedPlace] = useState<WorldSearchResult | null>(null);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
    label?: string;
    source: 'gps' | 'ip';
  } | null>(null);
  const userLocationRef = useRef<{
    lat: number;
    lng: number;
    accuracy?: number;
    label?: string;
    source: 'gps' | 'ip';
  } | null>(null);

  useEffect(() => {
    userLocationRef.current = userLocation;
  }, [userLocation]);
  const [cityFilter, setCityFilter] = useState('');
  const [showAllCities, setShowAllCities] = useState(false);
  const [muniCities, setMuniCities] = useState<MuniCityItem[]>([]);
  const [worldResults, setWorldResults] = useState<WorldSearchResult[]>([]);
  const [searchingWorld, setSearchingWorld] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locatingMe, setLocatingMe] = useState(false);
  const [provinceTrackerOpen, setProvinceTrackerOpen] = useState(false);
  const [trackerTab, setTrackerTab] = useState<'all' | 'visited' | 'todo'>('all');
  const [trackerQuery, setTrackerQuery] = useState('');
  const visitedProvincesRef = useRef<Set<string>>(new Set());
  const recentKey = RECENT_SEARCHES_KEY + ':' + scope;
  const [locateError, setLocateError] = useState('');
  const [recentSearches, setRecentSearches] = useState<WorldSearchResult[]>(() => {
    try {
      const raw = localStorage.getItem(recentKey);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is WorldSearchResult =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as WorldSearchResult).name === 'string' &&
          typeof (item as WorldSearchResult).lat === 'number' &&
          Number.isFinite((item as WorldSearchResult).lat) &&
          typeof (item as WorldSearchResult).lng === 'number' &&
          Number.isFinite((item as WorldSearchResult).lng),
      );
    } catch {
      return [];
    }
  });

  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [previewPinId, setPreviewPinId] = useState<string | null>(null);

  const previewPin = useMemo(
    () => (previewPinId ? pins.find((p) => p.id === previewPinId) ?? null : null),
    [pins, previewPinId],
  );

  // New pin modal state
  const [pendingCoords, setPendingCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [savingPin, setSavingPin] = useState(false);
  const pinDialog = useDialogFocus(Boolean(pendingCoords) && !isCovered && !quickCameraOpen);
  const trackerDialog = useDialogFocus(provinceTrackerOpen && !pendingCoords && !isCovered && !quickCameraOpen);
  const [newTitle, setNewTitle] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newDate, setNewDate] = useState(() => getLocalTodayIso());
  const [newMood, setNewMood] = useState<MoodTag>('Kilig');
  const [newStatus, setNewStatus] = useState<'visited' | 'wishlist'>('visited');
  const [pendingPhotoUrl, setPendingPhotoUrl] = useState<string | null>(null);
  const [isResolvingLocation, setIsResolvingLocation] = useState(false);

  const cancelActiveSearch = () => {
    searchSeqRef.current += 1;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    activeSearchAbortRef.current?.abort();
    activeSearchAbortRef.current = null;
  };

  const cancelReverseGeocode = () => {
    reverseGeoSeqRef.current += 1;
    reverseGeoAbortRef.current?.abort();
    reverseGeoAbortRef.current = null;
  };

  const openNewPinModal = (
    coords: { lat: number; lng: number },
    locationName: string,
    options?: { preservePhoto?: boolean; resolving?: boolean },
  ) => {
    setPendingCoords(coords);
    setNewLocation(locationName);
    setNewTitle('');
    setNewDate(getLocalTodayIso());
    setNewMood('Kilig');
    setNewStatus('visited');
    setIsResolvingLocation(Boolean(options?.resolving));
    if (!options?.preservePhoto) {
      setPendingPhotoUrl(null);
    }
  };

  const closeNewPinModal = () => {
    cancelReverseGeocode();
    setPendingCoords(null);
    setNewTitle('');
    setNewLocation('');
    setNewDate(getLocalTodayIso());
    setNewMood('Kilig');
    setNewStatus('visited');
    setPendingPhotoUrl(null);
    setIsResolvingLocation(false);
  };

  useEffect(() => {
    return () => {
      cancelActiveSearch();
      cancelReverseGeocode();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || quickCameraOpen || isCovered || savingPin) return;
      if (pendingCoords) {
        closeNewPinModal();
      } else if (provinceTrackerOpen) {
        setProvinceTrackerOpen(false);
      } else if (searchOpen) {
        cancelActiveSearch();
        setSearchingWorld(false);
        setSearchOpen(false);
      } else if (previewPinId) {
        setPreviewPinId(null);
      } else if (tappedProvince) {
        setTappedProvince(null);
      } else if (searchedPlace) {
        setSearchedPlace(null);
      } else if (dropMode) {
        setDropMode(false);
        setPendingPhotoUrl(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    pendingCoords,
    provinceTrackerOpen,
    searchOpen,
    previewPinId,
    tappedProvince,
    searchedPlace,
    dropMode,
    quickCameraOpen,
    isCovered,
    savingPin,
  ]);

  const availableYears = useMemo(() => {
    const years = Array.from(
      new Set(
        pins
          .map((p) => (typeof p.dateVisited === 'string' ? p.dateVisited.slice(0, 4) : ''))
          .filter(Boolean),
      ),
    );
    return years.sort().reverse();
  }, [pins]);

  const effectiveYearFilter =
    yearFilter === 'ALL' || availableYears.includes(yearFilter) ? yearFilter : 'ALL';

  const filteredPins = useMemo(() => {
    const list =
      effectiveYearFilter === 'ALL'
        ? pins
        : pins.filter(
            (p) => typeof p.dateVisited === 'string' && p.dateVisited.startsWith(effectiveYearFilter),
          );
    return [...list].sort((a, b) =>
      String(a.dateVisited ?? '').localeCompare(String(b.dateVisited ?? '')),
    );
  }, [pins, effectiveYearFilter]);

  const visitedProvincesSummary = useMemo(() => computeVisitedProvinces(pins), [pins]);

  const filteredTrackerProvinces = useMemo(() => {
    const q = trackerQuery.trim().toLowerCase();
    return ALL_PH_PROVINCE_NAMES.filter((name) => {
      const isVisited = visitedProvincesSummary.visitedMap.has(name);
      if (trackerTab === 'visited' && !isVisited) return false;
      if (trackerTab === 'todo' && isVisited) return false;
      if (q) {
        return name.toLowerCase().includes(q);
      }
      return true;
    });
  }, [visitedProvincesSummary, trackerTab, trackerQuery]);

  useEffect(() => {
    visitedProvincesRef.current = new Set(visitedProvincesSummary.visitedMap.keys());
    geoLayerRef.current?.eachLayer((layer) => {
      geoLayerRef.current?.resetStyle(layer as L.Path);
    });
  }, [visitedProvincesSummary]);

  const focusProvinceByName = (provinceName: string) => {
    const map = mapRef.current;
    const geo = geoLayerRef.current;
    if (!map || !geo) return;
    setProvinceTrackerOpen(false);
    setSearchOpen(false);
    setPreviewPinId(null);
    setSearchedPlace(null);
    setCityFilter('');
    setShowAllCities(false);

    geo.eachLayer((subLayer) => {
      const feat = (subLayer as L.Layer & {
        feature?: { properties?: { name?: string; adm2_en?: string; adm1_en?: string } };
      }).feature;
      const p = feat?.properties;
      const name = p?.name || p?.adm2_en || p?.adm1_en;
      if (name === provinceName && 'getBounds' in subLayer && typeof subLayer.getBounds === 'function') {
        const bounds = (subLayer as L.Polygon).getBounds();
        const c = bounds.getCenter();
        setTappedProvince({ name: provinceName, lat: c.lat, lng: c.lng });
        const mobileNow = isMobileRef.current;
        map.fitBounds(bounds, {
          paddingTopLeft: [6, mobileNow ? 58 : 88],
          paddingBottomRight: [6, mobileNow ? 98 : 320],
          maxZoom: 13.5,
          animate: true,
        });
      }
    });
  };

  // Recalculate Leaflet container dimensions when toggling Mobile View
  useEffect(() => {
    const timer = window.setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [forceMobile]);

  // Preload Philippine cities & municipalities GeoJSON for instant province tap drill-down
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    fetch('/data/phMuniCities.json', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((fc: { features?: MuniCityFeature[] } | null) => {
        if (cancelled || !fc?.features) return;
        const parsed: MuniCityItem[] = fc.features
          .filter((feat) => feat.geometry && 'coordinates' in feat.geometry)
          .map((feat) => {
            const center = getGeometryCenter(feat.geometry);
            return {
              name: feat.properties.name,
              prov: feat.properties.prov,
              kind: feat.properties.kind,
              lat: center.lat,
              lng: center.lng,
              feature: feat,
            };
          });
        setMuniCities(parsed);
      })
      .catch(() => {
        // Fallback to PH_PROVINCE_CITIES if offline
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  // Initialize full-world interactive map (opens focused on the Philippines, free to explore all countries)
  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return;

    const initialMobile = isMobileRef.current;
    const map = L.map(mapDivRef.current, {
      center: initialMobile ? [12.5, 121.8] : [13.0, 121.8],
      zoom: initialMobile ? 5.5 : 6,
      zoomSnap: 0,
      zoomDelta: 0.5,
      minZoom: 2,
      maxZoom: 18,
      worldCopyJump: true,
      zoomControl: false,
      attributionControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const atlasLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}',
      {
        className: 'yapak-map-tiles',
        attribution: 'Tiles &copy; Esri',
        minZoom: 2,
        maxNativeZoom: 12,
        maxZoom: 13.5,
        zIndex: 1,
      },
    ).addTo(map);

    // Seamless crisp topographic detail tiles overlapping [12.5..13.5] so fractional zooms never show a blank gap
    const atlasDetailLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        className: 'yapak-map-tiles',
        attribution: 'Tiles &copy; Esri',
        minZoom: 12.5,
        maxZoom: 19,
        zIndex: 2,
      },
    ).addTo(map);

    const streetLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        className: 'yapak-map-tiles',
        attribution: 'Tiles &copy; Esri',
        maxZoom: 19,
        zIndex: 1,
      },
    );

    // Subtle interactive Philippine provinces layer (transparent fill so the real world atlas shines through)
    const geoJsonData = phGeoRaw as unknown as GeoJSON.GeoJsonObject;

    const geoLayer = L.geoJSON(geoJsonData, {
      style: (feature) => {
        const p = feature?.properties as
          | { name?: string; adm2_en?: string; adm1_en?: string }
          | undefined;
        const name = p?.name || p?.adm2_en || p?.adm1_en || '';
        const visited = visitedProvincesRef.current.has(name);
        return {
          color: visited ? '#C86D51' : '#8C6D46',
          weight: visited ? 1.25 : 0.75,
          opacity: visited ? 0.6 : 0.28,
          fillColor: '#F4D38B',
          fillOpacity: visited ? 0.22 : 0,
          smoothFactor: 0,
        } as L.PolylineOptions;
      },
      onEachFeature: (feature, layer) => {
        const props = feature.properties as
          | { name?: string; adm2_en?: string; adm1_en?: string }
          | undefined;
        const name = props?.name || props?.adm2_en || props?.adm1_en || 'Philippines';

        layer.bindTooltip(escapeHtml(name), {
          sticky: true,
          direction: 'top',
          offset: [0, -6],
          className: 'yapak-region-tooltip',
        });

        layer.on({
          mouseover: (e) => {
            const target = e.target as L.Path;
            target.setStyle({
              fillColor: '#F4D38B',
              fillOpacity: 0.16,
              weight: 1.8,
              color: '#C86D51',
              opacity: 0.85,
            });
          },
          mouseout: (e) => {
            geoLayer.resetStyle(e.target);
          },
          click: (e) => {
            L.DomEvent.stopPropagation(e);
            const wrapped = e.latlng.wrap();
            if (dropModeRef.current) {
              cancelReverseGeocode();
              openNewPinModal({ lat: wrapped.lat, lng: wrapped.lng }, name, {
                preservePhoto: true,
              });
              setDropMode(false);
              setTappedProvince(null);
            } else {
              setPreviewPinId(null);
              setSearchedPlace(null);
              setCityFilter('');
              setShowAllCities(false);
              setTappedProvince({ name, lat: wrapped.lat, lng: wrapped.lng });
              if ('getBounds' in layer && typeof layer.getBounds === 'function') {
                const mobileNow = isMobileRef.current;
                map.fitBounds(layer.getBounds(), {
                  paddingTopLeft: [6, mobileNow ? 58 : 88],
                  paddingBottomRight: [6, mobileNow ? 98 : 320],
                  maxZoom: 13.5,
                  animate: true,
                });
              }
            }
          },
        });
      },
    }).addTo(map);

    const selectedCitiesGroup = L.layerGroup().addTo(map);
    const searchMarkerGroup = L.layerGroup().addTo(map);
    const locationMarkerGroup = L.layerGroup().addTo(map);
    const pinsGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    atlasTileRef.current = atlasLayer;
    atlasDetailTileRef.current = atlasDetailLayer;
    streetTileRef.current = streetLayer;
    geoLayerRef.current = geoLayer;
    selectedCitiesLayerRef.current = selectedCitiesGroup;
    searchMarkerLayerRef.current = searchMarkerGroup;
    locationMarkerLayerRef.current = locationMarkerGroup;
    pinsLayerRef.current = pinsGroup;

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (!dropModeRef.current) {
        setTappedProvince(null);
        setSearchedPlace(null);
        return;
      }
      const { lat, lng } = ev.latlng.wrap();
      cancelReverseGeocode();
      const seq = ++reverseGeoSeqRef.current;
      const controller = new AbortController();
      reverseGeoAbortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 8000);

      openNewPinModal({ lat, lng }, 'Loading place...', {
        preservePhoto: true,
        resolving: true,
      });
      setDropMode(false);

      // Best-effort reverse geocode for anywhere in the world
      fetch(
        `https://photon.komoot.io/reverse?lang=en&lat=${lat}&lon=${lng}&limit=1`,
        { signal: controller.signal },
      )
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (info: {
            features?: Array<{ properties: {
              city?: string;
              town?: string;
              village?: string;
              state?: string;
              country?: string;
              name?: string;
            } }>;
          } | null) => {
            if (seq !== reverseGeoSeqRef.current) return;
            const a = info?.features?.[0]?.properties;
            const locality = a?.city || a?.town || a?.village || a?.name;
            const countryOrState = a?.country || a?.state;
            const label =
              locality && countryOrState && locality.toLowerCase() !== countryOrState.toLowerCase()
                ? `${locality}, ${countryOrState}`
                : countryOrState || locality || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
            setNewLocation((prev) => (prev === 'Loading place...' ? label : prev));
          },
        )
        .catch(() => {
          if (seq !== reverseGeoSeqRef.current) return;
          setNewLocation((prev) =>
            prev === 'Loading place...' ? `${lat.toFixed(4)}, ${lng.toFixed(4)}` : prev,
          );
        })
        .finally(() => {
          window.clearTimeout(timeoutId);
          if (reverseGeoAbortRef.current === controller) {
            reverseGeoAbortRef.current = null;
          }
          if (seq === reverseGeoSeqRef.current) {
            setIsResolvingLocation(false);
          }
        });
    });

    return () => {
      cancelReverseGeocode();
      map.remove();
      mapRef.current = null;
      atlasTileRef.current = null;
      atlasDetailTileRef.current = null;
      streetTileRef.current = null;
      geoLayerRef.current = null;
      selectedCitiesLayerRef.current = null;
      searchMarkerLayerRef.current = null;
      locationMarkerLayerRef.current = null;
      pinsLayerRef.current = null;
    };
  }, []);

  // Toggle between NatGeo/Topo Explorer Atlas & Street Map
  useEffect(() => {
    const map = mapRef.current;
    const atlas = atlasTileRef.current;
    const atlasDetail = atlasDetailTileRef.current;
    const street = streetTileRef.current;
    if (!map || !atlas || !atlasDetail || !street) return;

    if (mapStyle === 'street') {
      if (map.hasLayer(atlas)) map.removeLayer(atlas);
      if (map.hasLayer(atlasDetail)) map.removeLayer(atlasDetail);
      if (!map.hasLayer(street)) street.addTo(map);
      street.bringToBack();
    } else {
      if (map.hasLayer(street)) map.removeLayer(street);
      if (!map.hasLayer(atlas)) atlas.addTo(map);
      if (!map.hasLayer(atlasDetail)) atlasDetail.addTo(map);
      atlasDetail.bringToBack();
      atlas.bringToBack();
    }
  }, [mapStyle]);

  useEffect(() => {
    mapDivRef.current?.classList.toggle('cursor-crosshair', dropMode);
  }, [dropMode]);

  // Render Yapak pins (Visited + Wishlist) & chronological trail for visited adventures
  useEffect(() => {
    const map = mapRef.current;
    const group = pinsLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const visitedTrailPins = filteredPins.filter((p) => p.status !== 'wishlist');
    if (visitedTrailPins.length > 1) {
      const coords = visitedTrailPins.map((p) => [p.lat, p.lng] as [number, number]);
      L.polyline(coords, {
        color: '#C86D51',
        weight: 2.5,
        dashArray: '6, 6',
        opacity: 0.85,
      }).addTo(group);
    }

    filteredPins.forEach((pin) => {
      if (!Number.isFinite(pin.lat) || !Number.isFinite(pin.lng)) return;
      const isWishlist = pin.status === 'wishlist';
      const firstPhoto = pin.spreads
        .flatMap((s) => [...s.leftPage.items, ...s.rightPage.items])
        .find((it) => it.type === 'photo');

      const thumbHtml = isWishlist
        ? `<span style="font-size:15px;line-height:1;">💗</span>`
        : firstPhoto && firstPhoto.type === 'photo' && isSafeImageSrc(firstPhoto.imageUrl)
          ? `<img src="${escapeHtml(firstPhoto.imageUrl)}" style="width:30px;height:30px;object-fit:cover;border-radius:999px;" />`
          : `<span style="font-size:15px;line-height:1;">👣</span>`;

      const shortPlace = (pin.locationName || 'Philippines').split(',')[0];
      const borderColor = isWishlist ? '#D96B84' : '#C86D51';
      const badgeBg = isWishlist ? '#FFF5F7' : '#FFFDF8';
      const labelText = isWishlist ? `Soon • ${shortPlace}` : shortPlace;

      const icon = L.divIcon({
        className: 'yapak-custom-pin',
        iconSize: [96, 60],
        iconAnchor: [48, 42],
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;">
            <div style="position:relative;width:38px;height:38px;border-radius:999px;background:${badgeBg};border:2.5px ${isWishlist ? 'dashed' : 'solid'} ${borderColor};padding:2px;box-shadow:0 6px 14px rgba(45,30,15,0.28);display:flex;align-items:center;justify-content:center;">
              ${thumbHtml}
              <div style="position:absolute;bottom:-6px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid ${borderColor};"></div>
            </div>
            <div style="margin-top:5px;background:${badgeBg};border:1.5px solid ${isWishlist ? '#F0B6C4' : '#D4BC96'};border-radius:999px;padding:1px 7px;box-shadow:0 2px 6px rgba(45,30,15,0.16);font-family:'Fraunces',serif;font-weight:700;font-size:10px;color:${isWishlist ? '#9C3752' : '#382B22'};white-space:nowrap;max-width:118px;overflow:hidden;text-overflow:ellipsis;">
              ${escapeHtml(labelText)}
            </div>
          </div>
        `,
      });

      const marker = L.marker([pin.lat, pin.lng], { icon, zIndexOffset: 600 }).addTo(group);
      marker.on('click', () => {
        setTappedProvince(null);
        setSearchedPlace(null);
        setPreviewPinId(pin.id);
        map.panTo([pin.lat, pin.lng], { animate: true });
      });
    });
  }, [filteredPins]);

  const tappedProvinceCities = useMemo(() => {
    if (!tappedProvince) return [];
    const fromGeo = muniCities.filter((c) => c.prov === tappedProvince.name);
    const list: MuniCityItem[] =
      fromGeo.length > 0
        ? fromGeo
        : (PH_PROVINCE_CITIES[tappedProvince.name] ?? []).map((c) => ({
            name: c.name,
            prov: tappedProvince.name,
            kind: c.kind ?? 'town',
            lat: c.lat,
            lng: c.lng,
          }));
    return [...list].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'city' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [tappedProvince, muniCities]);

  const filteredProvinceCities = useMemo(() => {
    const q = cityFilter.trim().toLowerCase();
    if (!q) return tappedProvinceCities;
    return tappedProvinceCities.filter((c) => c.name.toLowerCase().includes(q));
  }, [tappedProvinceCities, cityFilter]);

  // Render cities & municipalities + highlighted outer province border
  useEffect(() => {
    const map = mapRef.current;
    const citiesGroup = selectedCitiesLayerRef.current;
    if (!map || !citiesGroup) return;

    citiesGroup.clearLayers();
    if (!tappedProvince || previewPin || dropMode) return;

    const phFeatures = (
      phGeoRaw as unknown as {
        features?: Array<GeoJSON.Feature & { properties?: { name?: string; adm2_en?: string; adm1_en?: string } }>;
      }
    ).features;
    const selectedFeature = phFeatures?.find((feat) => {
      const p = feat.properties;
      const featName = p?.name || p?.adm2_en || p?.adm1_en;
      return featName === tappedProvince.name;
    });

    if (selectedFeature) {
      // Soft golden tint + white halo so the province silhouette pops over any map tile
      L.geoJSON(selectedFeature as unknown as GeoJSON.GeoJsonObject, {
        interactive: false,
        style: {
          color: '#FFFDF8',
          weight: 7,
          opacity: 0.92,
          fillColor: '#F4D38B',
          fillOpacity: 0.14,
          smoothFactor: 0,
        } as L.PolylineOptions,
      }).addTo(citiesGroup);
    }

    tappedProvinceCities.forEach((city) => {
      if (city.feature) {
        const poly = L.geoJSON(city.feature as unknown as GeoJSON.GeoJsonObject, {
          style: {
            color: city.kind === 'city' ? '#C86D51' : '#7E654B',
            weight: city.kind === 'city' ? 1.8 : 0.9,
            opacity: 0.8,
            fillColor: city.kind === 'city' ? '#F4D38B' : '#FFFDF8',
            fillOpacity: city.kind === 'city' ? 0.2 : 0.08,
            smoothFactor: 0,
          } as L.PolylineOptions,
        }).addTo(citiesGroup);

        poly.on('click', (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          cancelReverseGeocode();
          openNewPinModal({ lat: city.lat, lng: city.lng }, `${city.name}, ${city.prov}`);
          setTappedProvince(null);
        });
      }
    });

    if (selectedFeature) {
      // Crisp terracotta outer border drawn above internal town lines so the whole province boundary is unmistakable
      L.geoJSON(selectedFeature as unknown as GeoJSON.GeoJsonObject, {
        interactive: false,
        style: {
          color: '#C86D51',
          weight: 3.2,
          opacity: 1,
          fill: false,
          smoothFactor: 0,
        } as L.PolylineOptions,
      }).addTo(citiesGroup);
    }

    // De-collide city/town text labels so dense provinces (like Cebu) stay legible
    const placedLabels: Array<{ lat: number; lng: number }> = [];
    const minLatGap = tappedProvinceCities.length > 25 ? 0.14 : 0.08;
    const minLngGap = tappedProvinceCities.length > 25 ? 0.22 : 0.14;

    tappedProvinceCities.forEach((city) => {
      const collides = placedLabels.some(
        (p) => Math.abs(p.lat - city.lat) < minLatGap && Math.abs(p.lng - city.lng) < minLngGap,
      );
      if (collides) return;
      placedLabels.push({ lat: city.lat, lng: city.lng });

      const safeCityName = escapeHtml(city.name);
      const dotHtml =
        city.kind === 'city'
          ? `<div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;">
               <div style="width:9px;height:9px;border-radius:999px;background:#C86D51;border:2px solid #FFFDF8;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></div>
               <span style="margin-top:1px;background:rgba(255,253,248,0.94);border:1px solid #D4BC96;border-radius:999px;padding:0 5px;font-family:'Plus Jakarta Sans',sans-serif;font-weight:700;font-size:9px;color:#382B22;white-space:nowrap;">${safeCityName}</span>
             </div>`
          : `<div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;">
               <div style="width:6px;height:6px;border-radius:999px;background:#2F5233;border:1.5px solid #FFFDF8;box-shadow:0 1px 3px rgba(0,0,0,0.3);"></div>
               <span style="margin-top:1px;font-family:'Plus Jakarta Sans',sans-serif;font-weight:600;font-size:8.5px;color:#2E2118;text-shadow:0 1px 2px #FFFDF8, 0 0 3px #FFFDF8;white-space:nowrap;">${safeCityName}</span>
             </div>`;

      const cityMarker = L.marker([city.lat, city.lng], {
        icon: L.divIcon({
          className: 'yapak-sea-label',
          html: dotHtml,
          iconSize: [90, 22],
          iconAnchor: [45, 5],
        }),
      }).addTo(citiesGroup);

      cityMarker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        cancelReverseGeocode();
        openNewPinModal({ lat: city.lat, lng: city.lng }, `${city.name}, ${city.prov}`);
        setTappedProvince(null);
      });
    });
  }, [tappedProvince, tappedProvinceCities, previewPin, dropMode]);

  // Render Google Maps-style temporary search marker
  useEffect(() => {
    const group = searchMarkerLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!searchedPlace) return;

    const icon = L.divIcon({
      className: 'yapak-custom-pin',
      iconSize: [140, 62],
      iconAnchor: [70, 44],
      html: `
        <div style="display:flex;flex-direction:column;align-items:center;">
          <div style="position:relative;width:34px;height:34px;border-radius:999px;background:#D94E34;border:3px solid #FFFDF8;box-shadow:0 8px 18px rgba(0,0,0,0.34);display:flex;align-items:center;justify-content:center;">
            <div style="width:10px;height:10px;border-radius:999px;background:#FFFDF8;"></div>
            <div style="position:absolute;bottom:-9px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:9px solid #D94E34;"></div>
          </div>
          <div style="margin-top:8px;background:#382B22;color:#FFFDF8;border-radius:999px;padding:2px 9px;font-family:'Plus Jakarta Sans',sans-serif;font-weight:700;font-size:10px;box-shadow:0 3px 10px rgba(0,0,0,0.25);white-space:nowrap;max-width:150px;overflow:hidden;text-overflow:ellipsis;">
            ${escapeHtml(searchedPlace.name)}
          </div>
        </div>
      `,
    });

    L.marker([searchedPlace.lat, searchedPlace.lng], { icon, zIndexOffset: 500 }).addTo(group);
  }, [searchedPlace]);

  // Request location only after a user action. Never fall back to an IP lookup.
  useEffect(() => {
    if (isCovered) return;
    const frame = requestAnimationFrame(() => mapRef.current?.invalidateSize());
    return () => cancelAnimationFrame(frame);
  }, [isCovered]);

  // Render live Google Maps-style pulsing blue dot for current location
  useEffect(() => {
    const group = locationMarkerLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!userLocation || !Number.isFinite(userLocation.lat) || !Number.isFinite(userLocation.lng)) {
      return;
    }

    const acc = userLocation.accuracy;
    if (typeof acc === 'number' && Number.isFinite(acc) && acc > 0) {
      const radius = Math.min(Math.max(acc, 60), 2500);
      L.circle([userLocation.lat, userLocation.lng], {
        radius,
        color: '#2563EB',
        weight: 1,
        opacity: 0.35,
        fillColor: '#3B82F6',
        fillOpacity: 0.14,
        interactive: false,
      }).addTo(group);
    }

    const blueDotIcon = L.divIcon({
      className: 'yapak-custom-pin',
      iconSize: [44, 42],
      iconAnchor: [22, 14],
      html: `
        <div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;">
          <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
            <div class="yapak-live-pulse" style="position:absolute;inset:0;border-radius:999px;background:rgba(37,99,235,0.35);"></div>
            <div style="position:relative;width:15px;height:15px;border-radius:999px;background:#2563EB;border:3px solid #FFFDF8;box-shadow:0 2px 8px rgba(37,99,235,0.55);"></div>
          </div>
          <div style="margin-top:2px;background:rgba(37,99,235,0.94);color:#FFFDF8;border:1.5px solid #FFFDF8;border-radius:999px;padding:1px 7px;font-family:'Plus Jakarta Sans',sans-serif;font-weight:700;font-size:9px;box-shadow:0 2px 6px rgba(0,0,0,0.22);white-space:nowrap;">
            Ikaw
          </div>
        </div>
      `,
    });

    const marker = L.marker([userLocation.lat, userLocation.lng], {
      icon: blueDotIcon,
      zIndexOffset: 250,
    }).addTo(group);

    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      setTappedProvince(null);
      setPreviewPinId(null);
      setSearchedPlace({
        name: 'My Current Location',
        region: userLocation.label || (userLocation.source === 'gps' ? 'Exact GPS' : 'Approximate Area'),
        category: userLocation.source === 'gps' ? 'GPS Live' : 'Your Area',
        lat: userLocation.lat,
        lng: userLocation.lng,
        zoomHint: userLocation.source === 'gps' ? 15 : 13,
        isPhilippines: isWithinPhilippines(userLocation.lat, userLocation.lng, userLocation.label),
      });
      mapRef.current?.flyTo(
        [userLocation.lat, userLocation.lng],
        userLocation.source === 'gps' ? 15 : 13,
        { duration: 0.9 },
      );
    });
  }, [userLocation]);

  const matchingSavedPins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return pins
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.locationName.toLowerCase().includes(q) ||
          p.mood.toLowerCase().includes(q),
      )
      .slice(0, 4);
  }, [searchQuery, pins]);

  const matchingPresets = useMemo<WorldSearchResult[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return PH_PLACE_PRESETS.slice(0, 6).map((p) => ({
        name: p.name,
        region: p.region,
        category: 'Philippines',
        lat: p.lat,
        lng: p.lng,
        zoomHint: 11,
        isPhilippines: true,
      }));
    }
    const presetMatches: WorldSearchResult[] = PH_PLACE_PRESETS.filter(
      (p) => p.name.toLowerCase().includes(q) || p.region.toLowerCase().includes(q),
    ).map((p) => ({
      name: p.name,
      region: p.region,
      category: 'Philippines',
      lat: p.lat,
      lng: p.lng,
      zoomHint: 11,
      isPhilippines: true,
    }));
    const cityMatches: WorldSearchResult[] = muniCities
      .filter((c) => c.name.toLowerCase().includes(q) || c.prov.toLowerCase().includes(q))
      .map((c) => ({
        name: `${c.name}, ${c.prov}`,
        region: `${c.kind === 'city' ? 'City' : 'Municipality'} • ${c.prov}`,
        category: c.kind === 'city' ? 'City' : 'Municipality',
        lat: c.lat,
        lng: c.lng,
        zoomHint: c.kind === 'city' ? 12 : 13,
        isPhilippines: true,
      }));
    const refLat = userLocation?.lat ?? 14.5995;
    const refLng = userLocation?.lng ?? 120.9842;
    const seen = new Set(presetMatches.map((p) => p.name.toLowerCase()));
    const combined = [...presetMatches, ...cityMatches.filter((c) => !seen.has(c.name.toLowerCase()))];
    combined.sort(
      (a, b) =>
        scoreSearchPlace(b, q, refLat, refLng).score - scoreSearchPlace(a, q, refLat, refLng).score,
    );
    return combined.slice(0, 8);
  }, [searchQuery, muniCities, userLocation]);

  const rankedSearchResults = useMemo<Array<WorldSearchResult & { distKm: number }>>(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    const refLat = userLocation?.lat ?? 14.5995;
    const refLng = userLocation?.lng ?? 120.9842;

    const scored = [...worldResults, ...matchingPresets].map((item) => {
      const { score, distKm } = scoreSearchPlace(item, q, refLat, refLng);
      return { ...item, score, distKm };
    });
    scored.sort((a, b) => b.score - a.score);

    const deduped: Array<WorldSearchResult & { distKm: number }> = [];
    for (const item of scored) {
      const base = item.name.toLowerCase().split(',')[0].trim();
      const duplicate = deduped.some(
        (existing) =>
          existing.name.toLowerCase().split(',')[0].trim() === base &&
          haversineKm(existing.lat, existing.lng, item.lat, item.lng) < 8,
      );
      if (!duplicate) {
        deduped.push({
          name: item.name,
          region: item.region,
          category: item.category,
          lat: item.lat,
          lng: item.lng,
          zoomHint: item.zoomHint,
          isPhilippines: item.isPhilippines,
          distKm: item.distKm,
        });
      }
    }
    return deduped.slice(0, 12);
  }, [searchQuery, worldResults, matchingPresets, userLocation]);

  const runLivePlaceSearch = async (queryText: string, externalSignal?: AbortSignal) => {
    const q = queryText.trim();
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    activeSearchAbortRef.current?.abort();
    const seq = ++searchSeqRef.current;

    if (q.length < 2) {
      setWorldResults([]);
      setSearchError(null);
      setSearchingWorld(false);
      return;
    }

    if (externalSignal?.aborted) {
      return;
    }

    const controller = new AbortController();
    activeSearchAbortRef.current = controller;
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 8000);

    setSearchingWorld(true);
    setSearchError(null);

    try {
      const liveLoc = userLocationRef.current;
      const biasLat =
        liveLoc && isWithinPhilippines(liveLoc.lat, liveLoc.lng, liveLoc.label)
          ? liveLoc.lat
          : 14.5995;
      const biasLng =
        liveLoc && isWithinPhilippines(liveLoc.lat, liveLoc.lng, liveLoc.label)
          ? liveLoc.lng
          : 120.9842;

      type PhotonFeature = {
        properties: {
          name?: string;
          street?: string;
          city?: string;
          locality?: string;
          state?: string;
          country?: string;
          countrycode?: string;
          osm_value?: string;
          osm_key?: string;
        };
        geometry: { coordinates: [number, number] };
      };

      type PhotonFetchResult =
        | { ok: true; data: { features?: PhotonFeature[] } }
        | { ok: false; status?: number };

      const fetchPhoton = async (url: string): Promise<PhotonFetchResult> => {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) return { ok: false, status: res.status };
        const data = (await res.json()) as { features?: PhotonFeature[] };
        return { ok: true, data };
      };

      const parsePhoton = (features?: PhotonFeature[]): WorldSearchResult[] => {
        const out: WorldSearchResult[] = [];
        for (const f of features ?? []) {
          const p = f.properties;
          const [lng, lat] = f.geometry.coordinates;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          const primary = p.name || p.street || p.city || p.state || p.country;
          if (!primary) continue;
          const locParts = [p.locality, p.city, p.state, p.country].filter(
            (v, idx, arr) => v && v !== primary && arr.indexOf(v) === idx,
          );
          const region = locParts.slice(0, 3).join(', ') || 'Worldwide';
          const isPh =
            p.countrycode?.toUpperCase() === 'PH' ||
            isWithinPhilippines(lat, lng, p.country || region);
          out.push({
            name: primary,
            region,
            category: formatCategoryLabel(p.osm_value, p.osm_key),
            lat,
            lng,
            zoomHint: zoomForPlaceType(p.osm_value, p.osm_key),
            isPhilippines: isPh,
          });
        }
        return out;
      };

      // Query Philippines bbox + global in parallel so PH results ALWAYS rank first
      const [phAttempt, worldAttempt] = await Promise.allSettled([
        fetchPhoton(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=en&limit=6&bbox=${PH_BBOX}&lat=${biasLat.toFixed(4)}&lon=${biasLng.toFixed(4)}`,
        ),
        fetchPhoton(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=en&limit=6&lat=${biasLat.toFixed(4)}&lon=${biasLng.toFixed(4)}`,
        ),
      ]);

      if (seq !== searchSeqRef.current) return;

      const phItems =
        phAttempt.status === 'fulfilled' && phAttempt.value.ok
          ? parsePhoton(phAttempt.value.data.features)
          : [];
      const worldItems =
        worldAttempt.status === 'fulfilled' && worldAttempt.value.ok
          ? parsePhoton(worldAttempt.value.data.features)
          : [];

      const seen = new Set<string>();
      const merged: WorldSearchResult[] = [];
      const pushUnique = (item: WorldSearchResult) => {
        const key = `${item.name.toLowerCase()}|${item.lat.toFixed(2)}|${item.lng.toFixed(2)}`;
        if (seen.has(key)) return;
        seen.add(key);
        merged.push(item);
      };

      // Strictly put all Philippines results before non-Philippines results
      [...phItems, ...worldItems].filter((i) => i.isPhilippines).forEach(pushUnique);
      worldItems.filter((i) => !i.isPhilippines).forEach(pushUnique);

      if (merged.length > 0) {
        if (seq !== searchSeqRef.current) return;
        setWorldResults(merged.slice(0, 10));
        setSearchError(null);
        return;
      }

      if (controller.signal.aborted) throw new DOMException('Search cancelled', 'AbortError');
      const available = [phAttempt, worldAttempt].some(
        (result) => result.status === 'fulfilled' && result.value.ok,
      );
      setWorldResults([]);
      setSearchError(available ? null : 'Hindi ma-reach ang search service. Subukan ulit mamaya.');
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (timedOut) {
          setWorldResults([]);
          setSearchError('Nag-time out ang paghahanap. I-check ang connection at subukan ulit.');
        }
        return;
      }
      setWorldResults([]);
      setSearchError(
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'Offline ka ngayon — local PH spots at saved memories lang ang puwedeng i-search.'
          : 'Hindi ma-reach ang search service. I-check ang internet at subukan ulit.',
      );
    } finally {
      window.clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
      if (activeSearchAbortRef.current === controller) {
        activeSearchAbortRef.current = null;
      }
      if (seq === searchSeqRef.current) {
        setSearchingWorld(false);
      }
    }
  };

  // Google Maps-style debounced live autocomplete as user types
  useEffect(() => {
    const q = searchQuery.trim();
    if (!searchOpen || q.length < 2) {
      return;
    }
    if (skipNextDebounceRef.current) {
      skipNextDebounceRef.current = false;
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      debounceTimerRef.current = null;
      runLivePlaceSearch(q, controller.signal);
    }, 260);
    debounceTimerRef.current = timer;
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      if (debounceTimerRef.current === timer) {
        debounceTimerRef.current = null;
      }
    };
  }, [searchQuery, searchOpen]);

  const saveRecentSearch = (place: WorldSearchResult) => {
    setRecentSearches((prev) => {
      const next = [
        place,
        ...prev.filter((p) => p.name.toLowerCase() !== place.name.toLowerCase()),
      ].slice(0, 5);
      try {
        localStorage.setItem(recentKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  };

  const handleSelectSearchPlace = (place: WorldSearchResult) => {
    setSearchOpen(false);
    setTappedProvince(null);
    setPreviewPinId(null);
    setSearchedPlace(place);
    saveRecentSearch(place);
    mapRef.current?.flyTo([place.lat, place.lng], place.zoomHint ?? 14, { duration: 1.0 });
  };

  const handleLocateMe = () => {
    if (locatingMe) return;
    if (userLocation) {
      setSearchOpen(false);
      setTappedProvince(null);
      setPreviewPinId(null);
      mapRef.current?.flyTo(
        [userLocation.lat, userLocation.lng],
        userLocation.source === 'gps' ? 15 : 13,
        { duration: 0.9 },
      );
    }
    setLocateError('');
    if (!('geolocation' in navigator)) {
      setLocateError('Hindi available ang GPS. Puwede kang pumili sa mapa.');
      return;
    }
    setLocatingMe(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingMe(false);
        if (!Number.isFinite(pos.coords.latitude) || !Number.isFinite(pos.coords.longitude)) {
          return;
        }
        const nextLoc = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          label: 'GPS Location',
          source: 'gps' as const,
        };
        setUserLocation(nextLoc);
        setSearchOpen(false);
        setTappedProvince(null);
        setPreviewPinId(null);
        mapRef.current?.flyTo([nextLoc.lat, nextLoc.lng], 15, { duration: 0.9 });
      },
      () => {
        setLocateError('Hindi makuha ang GPS. Puwede kang pumili sa mapa.');
        setLocatingMe(false);
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handleQuickCategory = (query: string) => {
    skipNextDebounceRef.current = true;
    setSearchQuery(query);
    setSearchOpen(true);
    runLivePlaceSearch(query);
  };

  const handleSaveNewPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingCoords || isResolvingLocation || savingPin) return;
    const trimmedLocation = newLocation.trim();
    if (!trimmedLocation || trimmedLocation === 'Loading place...') return;

    const spread = createBlankSpread('Day 1');
    if (pendingPhotoUrl) {
      spread.leftPage.items.push({
        id: uid('photo'),
        type: 'photo',
        x: 14,
        y: 14,
        width: 68,
        rotation: -3,
        zIndex: 2,
        imageUrl: pendingPhotoUrl,
        caption: newTitle.trim() || trimmedLocation || 'Bagong yapak!',
        frameStyle: 'polaroid',
      });
      spread.leftPage.items.push({
        id: uid('sticker'),
        type: 'sticker',
        x: 68,
        y: 70,
        width: 22,
        rotation: 8,
        zIndex: 4,
        stickerId: 'yapak-prints',
      });
    }

    const created: MemoryPin = {
      id: uid('pin'),
      title:
        newTitle.trim() ||
        (newStatus === 'wishlist'
          ? `Soon sa ${trimmedLocation || 'Pilipinas'}`
          : `Adventure sa ${trimmedLocation || 'Pilipinas'}`),
      locationName: trimmedLocation || 'Philippines',
      lat: pendingCoords.lat,
      lng: pendingCoords.lng,
      dateVisited: newDate,
      mood: newMood,
      status: newStatus,
      summary:
        newStatus === 'wishlist'
          ? 'Bucket list trip natin! Pindutin ang Natuloy Na pag napuntahan.'
          : 'Bagong memory sa ating Yapak Natin map.',
      spreads: [spread],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const selectedStatus = newStatus;
    setSavingPin(true);
    try {
      if (!(await onCreatePin(created))) return;
    } finally {
      setSavingPin(false);
    }
    closeNewPinModal();
    if (selectedStatus === 'wishlist') {
      setPreviewPinId(created.id);
    } else {
      onSelectPin(created);
    }
  };

  const handleQuickCaptured = (dataUrl: string) => {
    onSetQuickCameraOpen(false);
    setPendingPhotoUrl(dataUrl);
    if ('geolocation' in navigator && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
            openNewPinModal({ lat: latitude, lng: longitude }, 'Current Spot (GPS)', {
              preservePhoto: true,
            });
            mapRef.current?.flyTo([latitude, longitude], 10);
          } else {
            setDropMode(true);
          }
        },
        () => {
          setDropMode(true);
        },
        { timeout: 3500 },
      );
    } else {
      setDropMode(true);
    }
  };

  return (
    <div className="relative isolate z-0 w-full h-full flex flex-col bg-[#F6EFE2] overflow-hidden">
      {/* Top Floating Header */}
      <header
        className={`shrink-0 z-20 bg-[#FFFDF8]/95 backdrop-blur border-b border-[#D4BC96] flex items-center justify-between gap-2 ${
          isMobile ? 'px-2.5 py-2' : 'px-4 py-2.5'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onOpenCover}
            title="Book Cover"
            aria-label="Open Book Cover"
            className="w-9 h-9 rounded-xl bg-[#5A3E2B] text-[#F7DFBE] flex items-center justify-center shadow-xs hover:brightness-110 cursor-pointer shrink-0"
          >
            <BookOpen className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1
              className={`font-display font-bold leading-tight truncate text-[#382B22] ${
                isMobile ? 'text-sm' : 'text-xl'
              }`}
            >
              {settings.bookTitle}
            </h1>
            <p className={`text-[#6E5A4B] truncate ${isMobile ? 'text-[10px]' : 'text-[11px]'}`}>
              {settings.coupleNames} • {filteredPins.length} {filteredPins.length === 1 ? 'pin' : 'pins'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">


          <select
            value={effectiveYearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter pins by year"
            className="rounded-xl border border-[#D4BC96] bg-[#F6EFE2] px-2 py-1.5 text-xs font-semibold text-[#382B22] outline-none cursor-pointer"
          >
            <option value="ALL">All</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <button
            onClick={onOpenRecap}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#2F5233] text-white text-xs font-semibold shadow-xs hover:brightness-110 cursor-pointer"
          >
            <CalendarHeart className="w-3.5 h-3.5 text-[#F7CE68]" />
            <span>{isMobile ? 'Recap' : 'Timeline'}</span>
          </button>
        </div>
      </header>

      {/* Map Canvas Container */}
      <div
        className={`relative isolate z-0 flex-1 w-full ${
          isMobile && (tappedProvince || searchedPlace || previewPin) ? 'yapak-hide-zoom' : ''
        }`}
      >
        <div ref={mapDivRef} className="w-full h-full z-0" />

        {/* Decorative Vintage Compass Rose Watermark (positioned clear of zoom & locate controls) */}
        {mapStyle === 'atlas' && !(isMobile && (tappedProvince || searchedPlace || previewPin)) && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute z-[350] opacity-25 ${
              isMobile ? 'bottom-32 right-2.5' : 'bottom-4 right-14'
            }`}
          >
            <Compass
              className={`${isMobile ? 'w-12 h-12' : 'w-24 h-24'} text-[#382B22]`}
              strokeWidth={1.2}
            />
          </div>
        )}

        {/* Esri Tile Attribution */}
        {!(isMobile && (tappedProvince || searchedPlace || previewPin)) && (
          <div className="pointer-events-auto absolute bottom-1 right-12 z-[350] rounded bg-[#FFFDF8]/80 px-1.5 py-0.5 text-[9px] text-[#5A473A] shadow-xs">
            Tiles &copy;{' '}
            <a
              href="https://www.esri.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#382B22]"
            >
              Esri
            </a>
            {' · '}Search &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">OpenStreetMap contributors</a>
          </div>
        )}

        {/* Top Search, Category Chips, Style Switcher & Drop Mode Banner */}
        <div
          className={`absolute top-2.5 left-2.5 z-[450] flex flex-col gap-1.5 pointer-events-none ${
            isMobile ? 'right-2.5' : 'max-w-[calc(100vw-11rem)]'
          }`}
        >
          <div
            className={`flex gap-1.5 pointer-events-auto ${
              isMobile ? 'w-full' : 'w-[400px] max-w-full'
            }`}
          >
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#6E5A4B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                aria-label="Search places, cafés, cities, countries"
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  setSearchError(null);
                  if (val.trim().length < 2) {
                    cancelActiveSearch();
                    setWorldResults([]);
                    setSearchingWorld(false);
                  } else {
                    setSearchingWorld(true);
                  }
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (rankedSearchResults[0]) {
                      handleSelectSearchPlace(rankedSearchResults[0]);
                    } else if (matchingPresets[0]) {
                      handleSelectSearchPlace(matchingPresets[0]);
                    } else if (searchQuery.trim().length >= 2) {
                      runLivePlaceSearch(searchQuery);
                    }
                  }
                }}
                placeholder="Search places, cafés, cities, countries..."
                className="w-full pl-8 pr-14 py-2 rounded-full bg-[#FFFDF8] border border-[#D4BC96] shadow-md text-sm text-[#382B22] outline-none focus:border-[#C86D51]"
              />
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {searchingWorld && <Loader2 className="w-3.5 h-3.5 text-[#C86D51] animate-spin" />}
                {(searchOpen || searchQuery) && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      cancelActiveSearch();
                      setSearchOpen(false);
                      setSearchQuery('');
                      setWorldResults([]);
                      setSearchError(null);
                      setSearchingWorld(false);
                    }}
                    className="p-1 text-[#6E5A4B] hover:text-[#382B22] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Google Maps-style Quick Category Pills */}
          {!searchOpen && !dropMode && !(isMobile && tappedProvince) && (
            <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                onClick={handleLocateMe}
                disabled={locatingMe}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFFDF8] border border-[#93C5FD] shadow-sm text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF] cursor-pointer shrink-0"
              >
                <LocateFixed className={`w-3 h-3 ${locatingMe ? 'animate-spin' : ''}`} />
                <span>Nasan Ako</span>
              </button>
              <button
                onClick={() => {
                  setTrackerQuery('');
                  setProvinceTrackerOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFFDF8] border border-[#E5B869] shadow-sm text-[11px] font-bold text-[#8B5A1B] hover:bg-[#FEF6E4] cursor-pointer shrink-0"
              >
                <Award className="w-3 h-3 text-[#C86D51]" />
                <span>
                  {visitedProvincesSummary.visitedCount}/{visitedProvincesSummary.totalCount} PH
                </span>
              </button>
              {QUICK_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => handleQuickCategory(cat.query)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFFDF8] border border-[#D4BC96] shadow-sm text-[11px] font-semibold text-[#382B22] hover:bg-[#F6EFE2] cursor-pointer shrink-0"
                >
                  {cat.icon === 'coffee' && <Coffee className="w-3 h-3 text-[#8C5A3C]" />}
                  {cat.icon === 'beach' && <Umbrella className="w-3 h-3 text-[#2E7D8B]" />}
                  {cat.icon === 'mountain' && <Mountain className="w-3 h-3 text-[#2F5233]" />}
                  {cat.icon === 'sparkles' && <Sparkles className="w-3 h-3 text-[#C86D51]" />}
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>
          )}

          {searchOpen && (
            <div
              className={`pointer-events-auto rounded-2xl bg-[#FFFDF8] border border-[#D4BC96] shadow-2xl max-h-64 overflow-y-auto divide-y divide-[#EFE3CF] ${
                isMobile ? 'w-full' : 'w-[400px] max-w-full'
              }`}
            >
              {/* Saved Memories matching query */}
              {matchingSavedPins.length > 0 && (
                <div className="py-1">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#2F5233]">
                    Your Saved Memories
                  </div>
                  {matchingSavedPins.map((pin) => (
                    <button
                      key={pin.id}
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchedPlace(null);
                        setTappedProvince(null);
                        setPreviewPinId(pin.id);
                        mapRef.current?.flyTo([pin.lat, pin.lng], 12, { duration: 0.9 });
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-[#F6EFE2] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-[#C86D51] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#382B22] truncate">{pin.title}</div>
                          <div className="text-[10px] text-[#6E5A4B] truncate">
                            {pin.locationName} • {formatNiceDate(pin.dateVisited)}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-[#2F5233] shrink-0">View</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Unified Smart Results: Most Accurate & Nearest at the very top */}
              {searchQuery.trim() && rankedSearchResults.length > 0 && (
                <div className="py-1">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#C86D51]">
                    Pinakamalapit &amp; Exact Matches
                  </div>
                  {rankedSearchResults.map((place, idx) => (
                    <button
                      key={`ranked-${place.name}-${place.lat}-${idx}`}
                      onClick={() => handleSelectSearchPlace(place)}
                      className="w-full text-left px-3 py-2 hover:bg-[#F6EFE2] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                            place.isPhilippines !== false ? 'bg-[#FCEEE8]' : 'bg-[#F6EFE2]'
                          }`}
                        >
                          {place.isPhilippines !== false ? (
                            <MapPin className="w-3.5 h-3.5 text-[#D94E34]" />
                          ) : (
                            <Globe2 className="w-3.5 h-3.5 text-[#6E5A4B]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#382B22] truncate">{place.name}</div>
                          <div className="text-[10px] text-[#6E5A4B] truncate">
                            {place.category ? `${place.category} • ` : ''}
                            {place.region}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {userLocation && (
                          <span className="text-[10px] font-semibold text-[#6E5A4B] bg-[#F6EFE2] px-1.5 py-0.5 rounded-full">
                            {formatDistanceLabel(place.distKm)}
                          </span>
                        )}
                        <span className="text-[10px] font-semibold text-[#2F5233]">Go</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Recent Searches & Popular PH Spots when input is empty */}
              {!searchQuery.trim() && recentSearches.length > 0 && (
                <div className="py-1">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6E5A4B]">
                    Recent Searches
                    <button type="button" onClick={() => {
                      setRecentSearches([]);
                      try { localStorage.removeItem(recentKey); } catch { /* Storage unavailable. */ }
                    }} className="ml-3 underline text-xs min-h-9 cursor-pointer">Clear</button>
                  </div>
                  {recentSearches.map((place) => (
                    <button
                      key={`recent-${place.name}-${place.lat}`}
                      onClick={() => handleSelectSearchPlace(place)}
                      className="w-full text-left px-3 py-2 hover:bg-[#F6EFE2] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Clock className="w-3.5 h-3.5 text-[#6E5A4B] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#382B22] truncate">{place.name}</div>
                          <div className="text-[10px] text-[#6E5A4B] truncate">{place.region}</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold text-[#C86D51] shrink-0">Go</span>
                    </button>
                  ))}
                </div>
              )}

              {!searchQuery.trim() && matchingPresets.length > 0 && (
                <div className="py-1">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6E5A4B]">
                    Popular PH Spots
                  </div>
                  {matchingPresets.map((place) => (
                    <button
                      key={`${place.name}-${place.lat}`}
                      onClick={() => handleSelectSearchPlace(place)}
                      className="w-full text-left px-3 py-2 hover:bg-[#F6EFE2] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Globe2 className="w-3.5 h-3.5 text-[#C86D51] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#382B22] truncate">{place.name}</div>
                          <div className="text-[10px] text-[#6E5A4B] truncate">{place.region}</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold text-[#C86D51] shrink-0">Go</span>
                    </button>
                  ))}
                </div>
              )}

              {searchQuery.trim().length === 1 && (
                <div className="p-3 text-xs text-[#6E5A4B]">
                  Mag-type ng 2+ letters para maghanap kahit saan sa mundo.
                </div>
              )}

              {searchQuery.trim().length >= 2 && !searchingWorld && searchError && (
                <div className="p-3 text-xs text-[#9C3752] bg-[#FFF5F7]">
                  {searchError}
                </div>
              )}

              {searchQuery.trim().length >= 2 &&
                !searchingWorld &&
                !searchError &&
                rankedSearchResults.length === 0 &&
                matchingSavedPins.length === 0 && (
                  <div className="p-3 text-xs text-[#6E5A4B]">
                    Walang nahanap para sa “{searchQuery}”. Subukan ibang spelling o gamitin ang{' '}
                    <strong>Drop Pin</strong>!
                  </div>
                )}
            </div>
          )}

          {dropMode && (
            <div className="pointer-events-auto rounded-xl bg-[#C86D51] text-white px-3 py-2 shadow-lg flex items-center justify-between gap-2 animate-pop-in">
              <div className="text-xs font-semibold">
                {pendingPhotoUrl
                  ? 'Photo ready! Tap anywhere on the map to drop your pin.'
                  : 'Tap anywhere in the Philippines or the world to drop a pin!'}
              </div>
              <button
                onClick={() => {
                  setDropMode(false);
                  setPendingPhotoUrl(null);
                }}
                className="px-2.5 py-1 rounded-md bg-white/20 text-[11px] font-bold cursor-pointer shrink-0"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Mobile Map Style Switcher stays cleanly in-flow so it never overlaps search/banners */}
          {isMobile && !searchOpen && !tappedProvince && (
            <div className="self-end pointer-events-auto flex items-center gap-1 rounded-full bg-[#FFFDF8]/95 border border-[#D4BC96] p-1 shadow-md">
              <button
                onClick={() => setMapStyle('atlas')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                  mapStyle === 'atlas'
                    ? 'bg-[#2F5233] text-white'
                    : 'text-[#6E5A4B] hover:bg-[#F6EFE2]'
                }`}
              >
                <Compass className="w-3 h-3" />
                <span>Atlas</span>
              </button>
              <button
                onClick={() => setMapStyle('street')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                  mapStyle === 'street'
                    ? 'bg-[#2F5233] text-white'
                    : 'text-[#6E5A4B] hover:bg-[#F6EFE2]'
                }`}
              >
                <MapIcon className="w-3 h-3" />
                <span>Street</span>
              </button>
            </div>
          )}
        </div>

        {/* Desktop Top-Right Map Style Switcher */}
        {!isMobile && (
          <div className="absolute top-2.5 right-2.5 z-[450] flex items-center gap-1 rounded-full bg-[#FFFDF8]/95 border border-[#D4BC96] p-1 shadow-md">
            <button
              onClick={() => setMapStyle('atlas')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                mapStyle === 'atlas'
                  ? 'bg-[#2F5233] text-white'
                  : 'text-[#6E5A4B] hover:bg-[#F6EFE2]'
              }`}
            >
              <Compass className="w-3 h-3" />
              <span>Atlas</span>
            </button>
            <button
              onClick={() => setMapStyle('street')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                mapStyle === 'street'
                  ? 'bg-[#2F5233] text-white'
                  : 'text-[#6E5A4B] hover:bg-[#F6EFE2]'
              }`}
            >
              <MapIcon className="w-3 h-3" />
              <span>Street</span>
            </button>
          </div>
        )}

        {/* Google Maps-style Searched Place Preview Card */}
        {searchedPlace && !tappedProvince && !previewPin && !dropMode && (
          <div
            className={`absolute z-[650] rounded-2xl bg-[#FFFDF8] border-2 border-[#D4BC96] shadow-2xl p-3.5 animate-pop-in ${
              isMobile
                ? 'bottom-3 left-2.5 right-2.5'
                : 'bottom-6 right-16 w-88 max-w-[92%]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#FCEEE8] flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin className="w-4 h-4 text-[#D94E34]" />
                </div>
                <div className="min-w-0">
                  {searchedPlace.category && (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-[#F4D38B]/45 text-[#6E4E24] text-[10px] font-bold mb-1">
                      {searchedPlace.category}
                    </span>
                  )}
                  <h3 className="font-display font-bold text-base text-[#382B22] leading-snug break-words">
                    {searchedPlace.name}
                  </h3>
                  <p className="text-xs text-[#6E5A4B] break-words">{searchedPlace.region}</p>
                </div>
              </div>
              <button
                onClick={() => setSearchedPlace(null)}
                aria-label="Close place preview"
                className="p-1 rounded-full hover:bg-black/5 text-[#6E5A4B] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={() => {
                  cancelReverseGeocode();
                  openNewPinModal(
                    { lat: searchedPlace.lat, lng: searchedPlace.lng },
                    searchedPlace.region && searchedPlace.region !== 'Worldwide'
                      ? `${searchedPlace.name}, ${searchedPlace.region.split(',')[0]}`
                      : searchedPlace.name,
                  );
                  setSearchedPlace(null);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C86D51] text-white text-xs font-bold shadow hover:brightness-105 cursor-pointer"
              >
                <MapPinPlus className="w-4 h-4" />
                <span>+ Pin &amp; Create Scrapbook</span>
              </button>

              <button
                onClick={() => setMapStyle((s) => (s === 'atlas' ? 'street' : 'atlas'))}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#F6EFE2] border border-[#D4BC96] text-xs font-bold text-[#382B22] hover:bg-[#EFE3CF] cursor-pointer shrink-0"
              >
                <MapIcon className="w-3.5 h-3.5 text-[#2F5233]" />
                <span>{mapStyle === 'atlas' ? 'Street' : 'Atlas'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Tapped Province & Cities Sheet */}
        {tappedProvince && !previewPin && !dropMode && (
          <div
            className={`absolute z-[650] rounded-2xl bg-[#FFFDF8] border-2 border-[#D4BC96] shadow-2xl animate-pop-in ${
              isMobile
                ? 'bottom-2 left-2 right-2 p-2'
                : 'bottom-20 left-1/2 -translate-x-1/2 w-[420px] max-w-[92%] p-3'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`${
                    isMobile ? 'w-7 h-7' : 'w-8 h-8'
                  } rounded-full bg-[#F4D38B] flex items-center justify-center shrink-0`}
                >
                  <MapPin className="w-3.5 h-3.5 text-[#C86D51]" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#6E5A4B] truncate">
                    Province • {tappedProvinceCities.length} cities
                  </div>
                  <div className="font-display font-bold text-sm text-[#382B22] truncate leading-tight">
                    {tappedProvince.name}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isMobile && (
                  <button
                    onClick={() => setMapStyle((s) => (s === 'atlas' ? 'street' : 'atlas'))}
                    title={mapStyle === 'atlas' ? 'Switch to Street' : 'Switch to Atlas'}
                    aria-label={mapStyle === 'atlas' ? 'Switch to Street map' : 'Switch to Atlas map'}
                    className="p-1.5 rounded-xl bg-[#F6EFE2] border border-[#D4BC96] text-[#2F5233] cursor-pointer"
                  >
                    {mapStyle === 'atlas' ? (
                      <MapIcon className="w-3.5 h-3.5" />
                    ) : (
                      <Compass className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
                <button
                  onClick={() => {
                    cancelReverseGeocode();
                    openNewPinModal(
                      { lat: tappedProvince.lat, lng: tappedProvince.lng },
                      tappedProvince.name,
                    );
                    setTappedProvince(null);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-[#C86D51] text-white text-xs font-bold shadow-xs hover:brightness-105 cursor-pointer"
                >
                  + Pin Dito
                </button>
                {isMobile && tappedProvinceCities.length > 0 && (
                  <button
                    onClick={() => setShowAllCities((v) => !v)}
                    title={showAllCities ? 'Collapse cities' : 'Show all cities'}
                    className="inline-flex items-center gap-0.5 px-2 py-1 rounded-xl bg-[#F6EFE2] border border-[#D4BC96] text-[11px] font-bold text-[#382B22] cursor-pointer"
                  >
                    <span>{showAllCities ? 'Less' : 'All'}</span>
                    {showAllCities ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronUp className="w-3 h-3" />
                    )}
                  </button>
                )}
                <button
                  onClick={() => setTappedProvince(null)}
                  aria-label="Close province details"
                  className="p-1 rounded-full hover:bg-black/5 text-[#6E5A4B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {tappedProvinceCities.length > 0 && (
              <div
                className={`${
                  isMobile ? 'mt-1.5 pt-1.5 space-y-1.5' : 'mt-2 pt-2 space-y-2'
                } border-t border-[#EFE3CF]`}
              >
                {(!isMobile || showAllCities) && tappedProvinceCities.length > 8 && (
                  <div className="relative">
                    <Search className="w-3 h-3 text-[#6E5A4B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={cityFilter}
                      onChange={(e) => setCityFilter(e.target.value)}
                      aria-label={`Filter cities in ${tappedProvince.name}`}
                      placeholder={`Filter cities in ${tappedProvince.name}...`}
                      className="w-full pl-7 pr-3 py-1 rounded-lg bg-[#F6EFE2] border border-[#D4BC96] text-base sm:text-xs text-[#382B22] outline-none"
                    />
                  </div>
                )}

                <div
                  className={
                    isMobile && !showAllCities
                      ? 'flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar'
                      : 'flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-0.5'
                  }
                >
                  {filteredProvinceCities.map((city) => (
                    <button
                      key={`${city.prov}-${city.name}`}
                      onClick={() => {
                        cancelReverseGeocode();
                        openNewPinModal(
                          { lat: city.lat, lng: city.lng },
                          `${city.name}, ${city.prov}`,
                        );
                        setTappedProvince(null);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                        city.kind === 'city'
                          ? 'bg-[#FCEEE8] border-[#E8B2A1] text-[#8E3F29] hover:bg-[#F8DFD6]'
                          : 'bg-[#F6EFE2] border-[#D4BC96] text-[#382B22] hover:bg-[#EFE3CF]'
                      }`}
                    >
                      {city.kind === 'city' && <Building2 className="w-3 h-3 text-[#C86D51]" />}
                      <span>{city.name}</span>
                    </button>
                  ))}
                  {filteredProvinceCities.length === 0 && (
                    <span className="text-[11px] text-[#6E5A4B]">Walang match na city/town.</span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Bottom-Left Floating Action Buttons: Drop Pin + Snap & Pin */}
        {!(isMobile && (tappedProvince || searchedPlace || previewPin)) && (
          <div className="absolute bottom-3.5 left-2.5 z-[450] flex items-center gap-2">
            <button
              onClick={() => {
                setTappedProvince(null);
                setDropMode((v) => {
                  const next = !v;
                  if (!next) setPendingPhotoUrl(null);
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 rounded-full font-bold shadow-lg border transition cursor-pointer ${
                isMobile ? 'px-3.5 py-2.5 text-xs' : 'px-4 py-2.5 text-sm'
              } ${
                dropMode
                  ? 'bg-[#382B22] text-white border-[#382B22]'
                  : 'bg-[#FFFDF8] text-[#382B22] border-[#A84D33] hover:bg-[#FCEEE8]'
              }`}
            >
              <MapPinPlus className="w-4 h-4 text-[#A84D33]" />
              <span>{dropMode ? 'Tap Province...' : 'Drop Pin'}</span>
            </button>

            <button
              onClick={() => onSetQuickCameraOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full bg-[#A84D33] text-white font-bold shadow-lg hover:brightness-105 cursor-pointer ${
                isMobile ? 'px-3.5 py-2.5 text-xs' : 'px-4 py-2.5 text-sm'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>Snap &amp; Pin</span>
            </button>
          </div>
        )}

        {locateError && <button type="button" onClick={() => setLocateError('')} className="absolute bottom-32 left-4 right-4 z-[660] mx-auto max-w-sm py-3 px-4 text-sm bg-[#382B22] text-white rounded-xl">{locateError} ✕</button>}
        {/* Quick My-Location Crosshair Button right above Zoom controls */}
        {!(isMobile && (tappedProvince || searchedPlace || previewPin)) && (
          <button
            onClick={handleLocateMe}
            disabled={locatingMe}
            title="Center on my current location"
            aria-label="Center on my current location"
            className="absolute bottom-[78px] right-2.5 z-[450] w-11 h-11 rounded-md bg-white border-2 border-black/20 shadow-sm flex items-center justify-center text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
          >
            <LocateFixed className={`w-4 h-4 ${locatingMe ? 'animate-spin' : ''}`} />
          </button>
        )}

        {/* Pin Preview Card when clicking a marker */}
        {previewPin && (
          <div
            className={`absolute z-[650] rounded-2xl bg-[#FFFDF8] border-2 ${
              previewPin.status === 'wishlist' ? 'border-[#E8A4B4]' : 'border-[#D4BC96]'
            } shadow-2xl p-4 animate-pop-in ${
              isMobile ? 'bottom-3 left-2.5 right-2.5' : 'bottom-6 right-16 w-80'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    previewPin.status === 'wishlist'
                      ? 'bg-[#FCE4EA] text-[#9C3752]'
                      : 'bg-[#F4D38B]/45 text-[#6E4E24]'
                  }`}
                >
                  {previewPin.status === 'wishlist' ? (
                    <Heart className="w-3 h-3 fill-current" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  {previewPin.status === 'wishlist'
                    ? `Soon • ${previewPin.mood}`
                    : `${previewPin.mood} • ${formatNiceDate(previewPin.dateVisited)}`}
                </span>
                <h3 className="font-display font-bold text-lg text-[#382B22] mt-1 break-words line-clamp-2">
                  {previewPin.title}
                </h3>
                <p className="text-xs font-semibold text-[#C86D51] break-words line-clamp-2">
                  {previewPin.locationName}
                </p>
              </div>
              <button
                onClick={() => setPreviewPinId(null)}
                aria-label="Close pin preview"
                className="p-1.5 rounded-full hover:bg-black/5 text-[#6E5A4B] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="font-hand text-base text-[#5A473A] mt-2 line-clamp-2 break-words">
              {previewPin.summary}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#6E5A4B]">
                {previewPin.spreads.length * 2} scrapbook pages
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {previewPin.status === 'wishlist' && onUpdatePin && (
                  <button
                    onClick={() => {
                      const converted: MemoryPin = {
                        ...previewPin,
                        status: 'visited',
                        dateVisited: getLocalTodayIso(),
                        summary: 'Natuloy na ang pangarap na biyahe!',
                        updatedAt: new Date().toISOString(),
                      };
                      onUpdatePin(converted);
                    }}
                    className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#C86D51] text-white font-bold shadow hover:brightness-105 cursor-pointer ${
                      isMobile ? 'text-xs' : 'text-xs'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Natuloy Na!
                  </button>
                )}
                <button
                  onClick={() => {
                    const target = previewPin;
                    setPreviewPinId(null);
                    onSelectPin(target);
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F5233] text-white font-bold shadow hover:brightness-110 cursor-pointer ${
                    isMobile ? 'text-xs' : 'text-sm'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  Open Scrapbook
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create New Pin Modal */}
      {pendingCoords && (
        <div
          role="dialog"
          aria-modal="true"
          ref={pinDialog}
          aria-labelledby="new-pin-modal-title"
          className="absolute inset-0 z-[1000] bg-black/55 backdrop-blur-xs flex items-center justify-center p-3"
        >
          <form
            onSubmit={handleSaveNewPin}
            className="w-full max-w-md max-h-[92%] overflow-y-auto rounded-2xl bg-[#FFFDF8] border-2 border-[#D4BC96] shadow-2xl animate-pop-in"
          >
            <div className="px-4 py-3 bg-[#EFE3CF] border-b border-[#D4BC96] flex items-center justify-between">
              <h3 id="new-pin-modal-title" className="font-display font-bold text-base text-[#382B22]">
                New Yapak Adventure Pin
              </h3>
              <button
                type="button"
                disabled={savingPin}
                aria-label="Close new pin modal"
                onClick={closeNewPinModal}
                className="p-1 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4 text-[#382B22]" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {/* Visited vs Wishlist / Bucket List Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F6EFE2] border border-[#D4BC96]">
                <button
                  type="button"
                  onClick={() => setNewStatus('visited')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    newStatus === 'visited'
                      ? 'bg-[#2F5233] text-white shadow-xs'
                      : 'text-[#6E5A4B] hover:text-[#382B22]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Visited</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewStatus('wishlist')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    newStatus === 'wishlist'
                      ? 'bg-[#C95D72] text-white shadow-xs'
                      : 'text-[#6E5A4B] hover:text-[#382B22]'
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" />
                  <span>Soon / Bucket List</span>
                </button>
              </div>

              {pendingPhotoUrl && (
                <div className="rounded-xl overflow-hidden border border-[#D4BC96] bg-[#F6EFE2] p-1.5 flex items-center gap-3">
                  <img
                    src={pendingPhotoUrl}
                    alt="Snapped"
                    className="w-16 h-16 object-cover rounded-lg"
                  />
                  <div className="text-xs text-[#382B22]">
                    <div className="font-bold">Photo ready!</div>
                    <div className="text-[#6E5A4B]">
                      Ilalagay agad ito sa Page 1 bilang Polaroid.
                    </div>
                  </div>
                </div>
              )}

              <label className="block text-xs font-bold text-[#6E5A4B]">
                Province / Place Name
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={newLocation}
                  onChange={(e) => {
                    if (isResolvingLocation) {
                      cancelReverseGeocode();
                      setIsResolvingLocation(false);
                    }
                    setNewLocation(e.target.value);
                  }}
                  placeholder="e.g. Benguet / Baguio"
                  className="mt-1 w-full rounded-xl border border-[#D4BC96] bg-white px-3 py-2 text-base text-[#382B22]"
                />
              </label>

              <label className="block text-xs font-bold text-[#6E5A4B]">
                Scrapbook Chapter Title
                <input
                  type="text"
                  maxLength={100}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={
                    newStatus === 'wishlist' ? 'e.g. Dream Batanes Trip' : 'e.g. Bulalo & Foggy Views'
                  }
                  className="mt-1 w-full rounded-xl border border-[#D4BC96] bg-white px-3 py-2 text-base text-[#382B22]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-xs font-bold text-[#6E5A4B]">
                  {newStatus === 'wishlist' ? 'Target Date' : 'Date Visited'}
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#D4BC96] bg-white px-2.5 py-2 text-base text-[#382B22]"
                  />
                </label>

                <label className="block text-xs font-bold text-[#6E5A4B]">
                  Trip Vibe
                  <select
                    value={newMood}
                    onChange={(e) => setNewMood(e.target.value as MoodTag)}
                    className="mt-1 w-full rounded-xl border border-[#D4BC96] bg-white px-2.5 py-2 text-base text-[#382B22]"
                  >
                    {MOODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="submit"
                disabled={
                  savingPin || isResolvingLocation ||
                  !newLocation.trim() ||
                  newLocation.trim() === 'Loading place...'
                }
                className={`w-full mt-2 py-2.5 rounded-xl text-white font-bold text-sm shadow transition ${
                  isResolvingLocation ||
                  !newLocation.trim() ||
                  newLocation.trim() === 'Loading place...'
                    ? 'opacity-60 cursor-not-allowed'
                    : 'hover:brightness-105 cursor-pointer'
                } ${newStatus === 'wishlist' ? 'bg-[#C95D72]' : 'bg-[#C86D51]'}`}
              >
                {savingPin ? 'Saving…' : isResolvingLocation || newLocation.trim() === 'Loading place...'
                  ? 'Detecting place...'
                  : newStatus === 'wishlist'
                    ? 'Save Bucket List Pin'
                    : 'Create Pin & Open Scrapbook'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Philippines 82 Provinces Visited Tracker Modal */}
      {provinceTrackerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          ref={trackerDialog}
          aria-labelledby="province-tracker-title"
          className="absolute inset-0 z-[850] bg-black/45 flex items-center justify-center p-3"
        >
          <div className="w-full max-w-md max-h-[84%] rounded-2xl bg-[#FFFDF8] border-2 border-[#D4BC96] shadow-2xl flex flex-col overflow-hidden animate-pop-in">
            <div className="p-4 pb-3 border-b border-[#EFE3CF] bg-[#FBF6EB]">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-[#F4D38B] flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5 text-[#C86D51]" />
                  </div>
                  <div>
                    <h3
                      id="province-tracker-title"
                      className="font-display font-bold text-base text-[#382B22]"
                    >
                      Philippines Bucket Map
                    </h3>
                    <p className="text-xs text-[#6E5A4B]">
                      <strong>{visitedProvincesSummary.visitedCount}</strong> of{' '}
                      <strong>{visitedProvincesSummary.totalCount}</strong> provinces visited (
                      {Math.round(
                        (visitedProvincesSummary.visitedCount /
                          Math.max(visitedProvincesSummary.totalCount, 1)) *
                          100,
                      )}
                      %)
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setProvinceTrackerOpen(false)}
                  aria-label="Close provinces tracker"
                  className="p-1.5 rounded-full hover:bg-black/5 text-[#6E5A4B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-2.5 h-2 w-full rounded-full bg-[#EADDC7] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#C86D51] to-[#2F5233] transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      (visitedProvincesSummary.visitedCount /
                        Math.max(visitedProvincesSummary.totalCount, 1)) *
                        100,
                    )}%`,
                  }}
                />
              </div>

              <div className="mt-3 flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${visitedProvincesSummary.totalCount})` },
                    { id: 'visited', label: `Visited (${visitedProvincesSummary.visitedCount})` },
                    {
                      id: 'todo',
                      label: `To Visit (${visitedProvincesSummary.totalCount - visitedProvincesSummary.visitedCount})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setTrackerTab(tab.id)}
                    className={`flex-1 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                      trackerTab === tab.id
                        ? 'bg-[#382B22] text-white'
                        : 'bg-white border border-[#D4BC96] text-[#6E5A4B] hover:bg-[#F6EFE2]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative mt-2.5">
                <Search className="w-3.5 h-3.5 text-[#6E5A4B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={trackerQuery}
                  onChange={(e) => setTrackerQuery(e.target.value)}
                  aria-label="Search Philippine provinces"
                  placeholder="Hanapin ang province (hal. Cebu, Batanes)..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-[#D4BC96] text-base sm:text-xs text-[#382B22] outline-none focus:border-[#C86D51]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 gap-1.5 content-start">
              {filteredTrackerProvinces.length === 0 ? (
                <div className="col-span-2 py-8 px-4 text-center text-xs text-[#6E5A4B]">
                  {trackerQuery.trim()
                    ? `Walang province na tugma sa “${trackerQuery.trim()}”.`
                    : trackerTab === 'visited'
                      ? 'Wala pang visited province — i-tap ang mapa at mag-drop ng unang pin!'
                      : trackerTab === 'todo'
                        ? 'Wala nang natitirang to-visit province — napuntahan ninyo na lahat!'
                        : 'Walang available na province sa listahan.'}
                </div>
              ) : (
                filteredTrackerProvinces.map((name) => {
                  const info = visitedProvincesSummary.visitedMap.get(name);
                  return (
                    <button
                      key={name}
                      onClick={() => focusProvinceByName(name)}
                      className={`text-left px-2.5 py-2 rounded-xl border transition cursor-pointer flex items-center justify-between gap-1.5 ${
                        info
                          ? 'bg-[#FEF6E4] border-[#E5B869] text-[#382B22] hover:bg-[#FBEAC6]'
                          : 'bg-white border-[#E5D7C3] text-[#6E5A4B] hover:bg-[#F6EFE2]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{name}</div>
                        <div className="text-[10px] opacity-80 truncate">
                          {info ? `${info.count} pin${info.count > 1 ? 's' : ''}` : 'Tap to explore'}
                        </div>
                      </div>
                      {info && <CheckCircle2 className="w-4 h-4 text-[#2F5233] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {quickCameraOpen && (
        <CameraModal
          title="Snap & Pin Memory"
          onCapture={handleQuickCaptured}
          onClose={() => onSetQuickCameraOpen(false)}
        />
      )}
    </div>
  );
};
