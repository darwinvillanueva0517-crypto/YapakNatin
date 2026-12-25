import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUpRight, BookOpen, CalendarHeart, Check, ChevronDown, Circle, CircleCheck, Disc3,
  Heart, ListChecks, LockKeyhole, Mail, MapPin, Music2, Plus, Stamp, Trash2, type LucideIcon,
} from 'lucide-react';
import type { KeepsakesState } from '../services/keepsakes';
import type { MemoryPin } from '../types/scrapbook';
import { formatNiceDate, getLocalTodayIso } from '../utils/imageUtils';
import { ALL_PH_PROVINCE_NAMES } from '../utils/phProvincesTracker';
import { highlightsFor, spotifyTrack, travelStats } from '../utils/keepsakeStats';
import './Keepsakes.css';

interface PinActions {
  pins: MemoryPin[];
  onOpenPin: (id: string) => void;
}

interface KeepsakesProps extends PinActions {
  keepsakes: KeepsakesState;
  onOpenMap: () => void;
  onUpdatePin: (pin: MemoryPin) => void | Promise<unknown>;
}

function useLocalDay() {
  const [today, setToday] = useState(getLocalTodayIso);
  useEffect(() => {
    const refresh = () => setToday(getLocalTodayIso());
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}

function thumbnail(pin: MemoryPin) {
  for (const spread of pin.spreads) {
    for (const page of [spread.leftPage, spread.rightPage]) {
      const photo = page.items.find((item) => item.type === 'photo' && !item.imageUrl.startsWith('sb-photo://'));
      if (photo?.type === 'photo') return photo.imageUrl;
    }
  }
}

function HighlightPhoto({ pin }: { pin: MemoryPin }) {
  const [unavailable, setUnavailable] = useState<string>();
  const photo = thumbnail(pin);
  return (
    <span className="ks-photo">
      {photo && photo !== unavailable
        ? <img src={photo} alt="" loading="lazy" decoding="async" onError={() => setUnavailable(photo)} />
        : <MapPin size={22} />}
    </span>
  );
}

export function MemoryHighlights({ pins, onOpenPin }: PinActions) {
  const today = useLocalDay();
  const { memories, onThisDay } = useMemo(() => highlightsFor(pins, today), [pins, today]);
  if (!memories.length) return null;
  return (
    <section className="keepsake-paper ks-highlights" aria-label="Scrapbook highlights">
      <h2 className="ks-label">
        <CalendarHeart size={17} />
        {onThisDay ? 'On This Day' : 'Last adventure'}
      </h2>
      {memories.map((pin) => {
        const years = Number(today.slice(0, 4)) - Number(pin.dateVisited.slice(0, 4));
        return (
          <button type="button" key={pin.id} className="ks-memory" onClick={() => onOpenPin(pin.id)}>
            <HighlightPhoto pin={pin} />
            <span className="min-w-0 flex-1">
              {onThisDay && <small>{years} {years === 1 ? 'year' : 'years'} ago</small>}
              <strong className="font-display block truncate text-lg">{pin.title}</strong>
              <small className="block truncate">{pin.locationName} · {formatNiceDate(pin.dateVisited)}</small>
            </span>
            <BookOpen size={18} />
          </button>
        );
      })}
    </section>
  );
}

function Chapter({ icon: Icon, title, summary, children }: {
  icon: LucideIcon; title: string; summary: string; children: ReactNode;
}) {
  return (
    <details className="ks-chapter">
      <summary>
        <Icon size={21} />
        <span className="flex-1">
          <strong className="font-display block text-lg">{title}</strong>
          <small>{summary}</small>
        </span>
        <ChevronDown size={18} className="ks-chevron" />
      </summary>
      <div className="ks-content">{children}</div>
    </details>
  );
}

function useSave() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function run(task: () => Promise<unknown> | void, done?: () => void) {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await task();
      if (result !== false) done?.();
    } catch {
      setError('Hindi na-save. Check your device storage and try again.');
    } finally {
      setSaving(false);
    }
  }
  return { saving, run, error };
}

function RemoveButton({ label, onRemove, disabled }: {
  label: string; onRemove: () => void; disabled: boolean;
}) {
  const [asking, setAsking] = useState(false);
  return asking ? (
    <div className="ks-actions">
      <button type="button" className="ks-action" disabled={disabled} onClick={() => setAsking(false)}>Cancel</button>
      <button type="button" className="ks-action ks-danger" disabled={disabled} onClick={onRemove}>
        Remove from book
      </button>
    </div>
  ) : (
    <button type="button" className="ks-icon" aria-label={'Remove ' + label} disabled={disabled} onClick={() => setAsking(true)}>
      <Trash2 size={16} />
    </button>
  );
}

function BucketList({ keepsakes, pins, onOpenPin, onUpdatePin, onOpenMap, today }: KeepsakesProps & { today: string }) {
  const [wish, setWish] = useState('');
  const [visiting, setVisiting] = useState<string>();
  const { saving, run, error } = useSave();
  const wishes = [...keepsakes.wishes].sort((a, b) =>
    Number(!!a.completedOn) - Number(!!b.completedOn) || b.updatedAt.localeCompare(a.updatedAt),
  );
  const destinations = pins.filter((pin) => pin.status === 'wishlist')
    .sort((a, b) => a.dateVisited.localeCompare(b.dateVisited));
  const completed = wishes.filter((item) => item.completedOn).length;
  const remaining = destinations.length + wishes.length - completed;
  return (
    <Chapter icon={ListChecks} title="Our Bucket List" summary={
      remaining || completed ? remaining + ' planned · ' + completed + ' wishes done' : 'Date ideas and places to visit'
    }>
      <form className="flex items-center gap-2" onSubmit={(e) => {
        e.preventDefault();
        if (wish.trim()) void run(() => keepsakes.addWish(wish), () => setWish(''));
      }}>
        <input
          aria-label="New wish" placeholder="Picnic sa tabi ng dagat…"
          value={wish} onChange={(e) => setWish(e.target.value)}
          maxLength={150} required disabled={saving || !keepsakes.ready}
        />
        <button type="submit" className="ks-action ks-primary" disabled={saving || !wish.trim() || !keepsakes.ready}>
          <Plus size={15} /> Add
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {wishes.map((item) => (
        <div className="ks-row" key={item.id}>
          <button type="button" className="ks-text" aria-pressed={!!item.completedOn}
            disabled={saving} onClick={() => void run(() => keepsakes.toggleWish(item))}>
            {item.completedOn ? <CircleCheck size={20} /> : <Circle size={20} />}
            <span>
              <span className={item.completedOn ? 'line-through' : ''}>{item.title}</span>
              {item.completedOn && <small className="block">Done · {formatNiceDate(item.completedOn)}</small>}
            </span>
          </button>
          <RemoveButton label={item.title} disabled={saving} onRemove={() => void run(() => keepsakes.remove(item.id))} />
        </div>
      ))}
      <h3 className="ks-label mt-2"><MapPin size={16} /> Places to visit</h3>
      {destinations.map((pin) => (
        <div key={pin.id}>
          <div className="ks-row">
            <button type="button" className="ks-text" onClick={() => onOpenPin(pin.id)}>
              <span>{pin.title}<small className="block">{pin.locationName} · {formatNiceDate(pin.dateVisited)}</small></span>
            </button>
            <button type="button" className="ks-action" disabled={saving} aria-expanded={visiting === pin.id}
              onClick={() => setVisiting(visiting === pin.id ? undefined : pin.id)}>
              <Check size={16} /> Natuloy na
            </button>
          </div>
          {visiting === pin.id && (
            <form className="ks-form" onSubmit={(e) => {
              e.preventDefault();
              const dateVisited = String(new FormData(e.currentTarget).get('visited'));
              void run(() => onUpdatePin({
                ...pin, status: 'visited', dateVisited, updatedAt: new Date().toISOString(),
                summary: pin.summary === 'Bucket list trip natin! Pindutin ang Natuloy Na pag napuntahan.'
                  ? 'Natuloy na ang pangarap na biyahe!' : pin.summary,
              }), () => setVisiting(undefined));
            }}>
              <label>Date visited<input name="visited" type="date" defaultValue={today} required max={today} /></label>
              <div className="ks-actions">
                <button type="button" className="ks-action" onClick={() => setVisiting(undefined)}>Cancel</button>
                <button type="submit" className="ks-action ks-primary" disabled={saving}>Mark as visited</button>
              </div>
            </form>
          )}
        </div>
      ))}
      <p>Drop a pin on the map and choose <strong>Soon / Bucket List</strong> to plan a trip.</p>
      <button type="button" className="ks-action justify-self-start" onClick={onOpenMap}>Open map <ArrowUpRight size={15} /></button>
    </Chapter>
  );
}

const emptyDraft = { subject: '', body: '', signature: '', capsule: false, date: '' };
type LetterDraft = typeof emptyDraft;

function readDraft(key: string): LetterDraft {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (draft && typeof draft.subject === 'string' && typeof draft.body === 'string' &&
        typeof draft.signature === 'string' && typeof draft.date === 'string' && typeof draft.capsule === 'boolean') {
      return draft;
    }
  } catch { /* Storage can be unavailable in privacy mode. */ }
  return emptyDraft;
}

function Letters({ keepsakes, today }: { keepsakes: KeepsakesState; today: string }) {
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState(() => readDraft(keepsakes.draftKey));
  const [cached, setCached] = useState(true);
  const { capsule, date, body, subject, signature } = draft;
  const hasDraft = Boolean(capsule || body || subject || signature || date);
  const changeDraft = (change: Partial<LetterDraft>) => {
    const next = { ...draft, ...change };
    setDraft(next);
    try {
      sessionStorage.setItem(keepsakes.draftKey, JSON.stringify(next));
      setCached(true);
    } catch { setCached(false); }
  };
  const clearDraft = () => {
    try { sessionStorage.removeItem(keepsakes.draftKey); } catch { /* Nothing persisted. */ }
    setDraft(emptyDraft);
    setComposing(false);
  };
  const { saving, run, error } = useSave();
  const letters = [...keepsakes.letters].sort((a, b) => b.createdOn.localeCompare(a.createdOn) || b.id.localeCompare(a.id));
  const sealed = letters.filter((item) => item.openOn && item.openOn > today).length;
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  return (
    <Chapter icon={Mail} title="Love Letters & Time Capsules" summary={
      letters.length ? (letters.length - sealed) + ' ready to read · ' + sealed + ' sealed' : 'Write a letter or seal a time capsule'
    }>
      <button type="button" className="ks-action justify-self-start" aria-expanded={composing}
        onClick={() => setComposing(!composing)}>
        <Heart size={16} /> {composing ? 'Hide draft' : hasDraft ? 'Continue draft' : 'Write a letter'}
      </button>
      {composing && <form className="ks-form" onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        void run(() => keepsakes.addLetter(subject.trim() || 'Para sa iyo', body, signature, capsule ? date : null), clearDraft);
      }}>
        <label>Envelope title<input disabled={saving} value={subject} onChange={(e) => changeDraft({ subject: e.target.value })}
          placeholder="Para sa iyo" maxLength={100} /></label>
        <label>Message<textarea disabled={saving} value={body} onChange={(e) => changeDraft({ body: e.target.value })}
          rows={5} maxLength={5000} required placeholder="Mahal, naaalala mo pa ba…" /></label>
        <label>Signed by<input disabled={saving} value={signature} onChange={(e) => changeDraft({ signature: e.target.value })}
          autoComplete="off" placeholder="Your name (optional)" maxLength={60} /></label>
        <label className="ks-check">
          <input disabled={saving} type="checkbox" checked={capsule} onChange={(e) => changeDraft({ capsule: e.target.checked })} />
          Save as a time capsule
        </label>
        {capsule && (
          <>
            <label>Open on<input type="date" disabled={saving} value={date} onChange={(e) => changeDraft({ date: e.target.value })}
              required min={tomorrow} /></label>
            <p>The app hides the message until this date on each phone. The title stays visible. Backups contain the full letter.</p>
          </>
        )}
        <p>{cached ? 'Drafts stay in this tab. ' : 'Draft storage unavailable. Save before leaving. '}
          {keepsakes.shared ? 'Saved letters go in your shared book.' : 'Saved letters stay on this device.'}</p>
        <div className="ks-actions">
          <button type="submit" className="ks-action ks-primary" disabled={saving || !keepsakes.ready || !body.trim()}>
            {capsule ? 'Seal time capsule' : 'Save letter'}
          </button>
          {hasDraft && <button type="button" className="ks-action" disabled={saving} onClick={() => {
            if (window.confirm('Discard this unsent letter?')) clearDraft();
          }}>Discard draft</button>}
        </div>
      </form>}
      {error && <p role="alert">{error}</p>}
      {letters.map((letter) => {
        const locked = !!letter.openOn && letter.openOn > today;
        const heading = (
          <span className="flex gap-3 items-center">
            {locked ? <LockKeyhole size={18} /> : <Mail size={18} />}
            <span className="flex-1">
              <strong>{letter.subject}</strong>
              <small className="block">
                {letter.signature && letter.signature + ' · '}
                {locked && letter.openOn ? 'Opens ' + formatNiceDate(letter.openOn) : formatNiceDate(letter.createdOn)}
              </small>
            </span>
          </span>
        );
        return (
          <div className="ks-envelope" key={letter.id}>
            {locked ? heading : (
              <details>
                <summary>{heading}<ChevronDown size={16} className="ks-chevron" /></summary>
                <div className="ks-letter">{letter.body}</div>
              </details>
            )}
            <RemoveButton label={letter.subject} disabled={saving} onRemove={() => void run(() => keepsakes.remove(letter.id))} />
          </div>
        );
      })}
    </Chapter>
  );
}

function Passport({ stats, onOpenPin }: { stats: ReturnType<typeof travelStats>; onOpenPin: PinActions['onOpenPin'] }) {
  const [selected, setSelected] = useState<string>();
  const active = stats.stamps.find((stamp) => stamp.name === selected);
  const visitsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected) visitsRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  return (
    <Chapter icon={Stamp} title="Digital Passport" summary={
      stats.stamps.length + ' of ' + ALL_PH_PROVINCE_NAMES.length + ' Philippine stamps'
    }>
      <p>Earn a stamp on your first visit to a province. Tap a stamp to revisit your memories there.</p>
      <div className="ks-stamps">
        {stats.stamps.map(({ name, visits }) => (
          <button type="button" key={name} className="ks-stamp" aria-pressed={name === selected}
            onClick={() => setSelected(selected === name ? undefined : name)}>
            <Stamp size={19} />
            <strong className="font-display">{name}</strong>
            <span>{formatNiceDate(visits[0].dateVisited)}</span>
          </button>
        ))}
      </div>
      {active && (
        <div className="ks-form" ref={visitsRef}>
          <h3 className="ks-label">{active.name}</h3>
          {active.visits.map((pin) => (
            <button type="button" key={pin.id} className="ks-text" onClick={() => onOpenPin(pin.id)}>
              <BookOpen size={16} /><span>{pin.title}<small className="block">{formatNiceDate(pin.dateVisited)}</small></span>
            </button>
          ))}
        </div>
      )}
    </Chapter>
  );
}

function spotifySearch(title: string) {
  try { return 'https://open.spotify.com/search/' + encodeURIComponent(title); }
  catch { return 'https://open.spotify.com/search'; } // Malformed Unicode in an imported title
}

function Songs({ pins, onOpenPin, onUpdatePin }: Pick<KeepsakesProps, 'pins' | 'onOpenPin' | 'onUpdatePin'>) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [id, setId] = useState('');
  const { saving, run, error } = useSave();
  const track = spotifyTrack(url);
  const invalid = url.trim() && !track;
  const saved = pins.filter((pin) => pin.songTitle || pin.songUrl).sort((a, b) => b.dateVisited.localeCompare(a.dateVisited));
  const available = pins.filter((pin) => !pin.songTitle && !pin.songUrl);
  const selected = available.find((pin) => pin.id === id);
  return (
    <Chapter icon={Disc3} title="Spotify Memories" summary={
      saved.length ? saved.length + (saved.length === 1 ? ' song' : ' songs') + ' in your book' : 'Pair a song with a memory'
    }>
      {!pins.length && <p>Save your first pin to add its soundtrack.</p>}
      {available.length > 0 && (
        <form className="ks-form" onSubmit={(e) => {
          e.preventDefault();
          if (!selected || invalid || !title.trim()) return;
          void run(() => onUpdatePin({
            ...selected, songTitle: title.trim(), songUrl: track ?? undefined, updatedAt: new Date().toISOString(),
          }), () => { setTitle(''); setId(''); setUrl(''); });
        }}>
          <label>Memory
            <select value={selected?.id ?? ''} onChange={(e) => setId(e.target.value)} required>
              <option value="">Choose a pin</option>
              {available.map((pin) => <option key={pin.id} value={pin.id}>{pin.title} · {formatNiceDate(pin.dateVisited)}</option>)}
            </select>
          </label>
          <label>Song and artist
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Song title — Artist" required maxLength={180} />
          </label>
          <label>Spotify track link (optional)
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://open.spotify.com/track/…"
              maxLength={1024} aria-invalid={!!invalid} />
          </label>
          {invalid ? <p role="alert">Copy a track link from Spotify’s Share menu.</p>
            : !track && <p>Without a link, the title opens a Spotify search.</p>}
          <button type="submit" className="ks-action ks-primary justify-self-start"
            disabled={saving || !!invalid || !title.trim() || !selected}>
            <Music2 size={16} /> Save song
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {saved.length > 0 && <p>Tap a memory to edit the song in its details.</p>}
      {saved.map((pin) => {
        const link = spotifyTrack(pin.songUrl);
        return (
          <div className="ks-row" key={pin.id}>
            <button type="button" className="ks-text" onClick={() => onOpenPin(pin.id)}>
              <Disc3 size={22} />
              <span>{pin.songTitle || 'Song'}<small className="block">{pin.title}</small></span>
            </button>
            {(link || pin.songTitle) && (
              <a className="ks-action" target="_blank" rel="noopener noreferrer"
                href={link || spotifySearch(pin.songTitle ?? '')}>
                {link ? 'Spotify' : 'Search'} <ArrowUpRight size={15} />
              </a>
            )}
          </div>
        );
      })}
    </Chapter>
  );
}

export function Keepsakes(props: KeepsakesProps) {
  const today = useLocalDay();
  const { keepsakes, pins, onOpenPin } = props;
  const stats = useMemo(() => travelStats(pins), [pins]);
  return (
    <section className="keepsake-paper" aria-label="Keepsakes">
      <dl className="ks-stats">
        <div><dt>Provinces</dt><dd>{stats.stamps.length}</dd></div>
        <div><dt>Trips</dt><dd>{stats.trips}</dd></div>
        <div><dt>Photos</dt><dd>{stats.photos}</dd></div>
      </dl>
      {(keepsakes.pending > 0 || keepsakes.error) && (
        <div className="ks-row px-4" role="status">
          <p>{keepsakes.error || keepsakes.pending + ' keepsake changes waiting to sync'}</p>
          <button type="button" className="ks-action" onClick={keepsakes.retry}>Retry</button>
        </div>
      )}
      <BucketList {...props} today={today} />
      <Letters key={keepsakes.draftKey} keepsakes={keepsakes} today={today} />
      <Passport stats={stats} onOpenPin={onOpenPin} />
      <Songs pins={pins} onOpenPin={onOpenPin} onUpdatePin={props.onUpdatePin} />
    </section>
  );
}
