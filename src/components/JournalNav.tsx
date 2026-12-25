import { useMemo, useState } from 'react';
import { BookHeart, BookOpen, ChevronRight, Heart, House, Map, MapPin, Plus, Search, Settings } from 'lucide-react';
import type { MemoryPin } from '../types/scrapbook';
import type { useCouple } from '../services/couple';
import { formatNiceDate } from '../utils/imageUtils';
import { MemorySocial } from './UsView';

const sections = [
  ['home', 'Home', House], ['map', 'Map', Map], ['memories', 'Memories', BookOpen],
  ['us', 'Us', Heart], ['settings', 'Settings', Settings],
] as const;

export type Section = typeof sections[number][0];

export function JournalNav({ view, navigate, pending }: { view: Section; navigate: (page: Section) => void; pending: boolean }) {
  return (
    <nav className="journal-nav" aria-label="Scrapbook">
      <div>
        {sections.map(([key, text, Icon]) => (
          <button type="button" key={key} aria-current={view === key ? 'page' : undefined} onClick={() => navigate(key)}>
            <Icon aria-hidden size={20} strokeWidth={view === key ? 2.4 : 1.8}/>
            {text}
            {pending && key === 'settings' && <span className="sync-dot" aria-label="Sync pending"/>}
          </button>
        ))}
      </div>
    </nav>
  );
}

function Thumbnail({ pin }: { pin: MemoryPin }) {
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  for (const spread of pin.spreads) {
    for (const page of [spread.leftPage, spread.rightPage]) {
      const item = page.items.find((it) => it.type === 'photo' && !broken.has(it.imageUrl) && !it.imageUrl.startsWith('sb-photo://'));
      if (item?.type === 'photo') return <img loading="lazy" decoding="async" src={item.imageUrl}
        onError={() => setBroken((prev) => new Set(prev).add(item.imageUrl))} alt=""/>;
    }
  }
  return <BookHeart size={30} strokeWidth={1.5} aria-hidden/>;
}

export function Memories({ pins, couple, onOpenPin, onAdd }: {
  pins: MemoryPin[];
  couple: ReturnType<typeof useCouple>;
  onOpenPin: (id: string) => void;
  onAdd: () => void;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [limit, setLimit] = useState(24);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return pins.filter((pin) =>
      (filter === 'All' || (filter === 'Wishlist') === (pin.status === 'wishlist')) &&
      (!query || [pin.title, pin.locationName, pin.mood, pin.dateVisited, pin.songTitle, pin.summary]
        .some((v) => v?.toLowerCase().includes(query))),
    ).reverse();
  }, [search, filter, pins]);
  return (
    <div className="journal-width">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h1 className="journal-title">Memories</h1>
        <button className="journal-btn primary" onClick={onAdd}><Plus size={17}/>Add on map</button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <label className="journal-field flex-auto relative">
          <Search size={17} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 journal-muted"/>
          <input type="search" aria-label="Search memories" style={{ paddingLeft: '2.25rem' }} placeholder="Lugar, mood, kanta, o taon" value={search}
            onChange={(e) => { setSearch(e.target.value); setLimit(24); }}/>
        </label>
        <div className="flex gap-2">
          {['All', 'Visited', 'Wishlist'].map((key) => (
            <button className="journal-btn" key={key} aria-pressed={key === filter}
              onClick={() => { setFilter(key); setLimit(24); }}>{key}</button>
          ))}
        </div>
      </div>
      {!filtered.length ? (
        <div className="journal-card text-center py-12">
          <MapPin className="mx-auto journal-accent" size={32}/>
          <p className="font-display text-xl my-4">{pins.length ? 'Walang tugma sa hinahanap mo.' : 'Saan nagsimula ang kuwento ninyo?'}</p>
          {pins.length ? <button className="journal-btn" onClick={() => { setSearch(''); setFilter('All'); }}>Clear filters</button>
            : <button className="journal-btn" onClick={onAdd}>Maglagay ng unang pin</button>}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 items-start">
          {filtered.slice(0, limit).map((pin) => (
            <article className="journal-card min-w-0" key={pin.id}>
              <button className="memory-entry" onClick={() => onOpenPin(pin.id)}>
                <span className="memory-thumb"><Thumbnail pin={pin}/></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs journal-accent font-bold">{pin.status === 'wishlist' ? 'Wishlist' : pin.mood} · {formatNiceDate(pin.dateVisited)}</span>
                  <span className="block font-display font-bold text-xl leading-tight my-1 line-clamp-2">{pin.title}</span>
                  <span className="block journal-muted truncate text-sm">{pin.locationName}</span>
                </span>
                <ChevronRight size={18} className="shrink-0"/>
              </button>
              <MemorySocial couple={couple} pinId={pin.id}/>
            </article>
          ))}
        </div>
      )}
      {filtered.length > limit && <button className="journal-btn mt-5 mx-auto" onClick={() => setLimit((n) => n + 24)}>See more memories</button>}
    </div>
  );
}
