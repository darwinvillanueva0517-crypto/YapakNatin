import { useId, useRef, useState, type ChangeEvent } from 'react';
import {
  CalendarHeart, Camera, Check, ChevronRight, Cloud, Heart, MapPin,
  MessageCircle, Pencil, Send, Trash2, UserRound, X,
} from 'lucide-react';
import { milestones, type CoupleState } from '../services/couple';
import type { JournalSettings, MemoryPin } from '../types/scrapbook';
import { compressImageToDataUrl, formatNiceDate } from '../utils/imageUtils';

interface UsProps {
  couple: CoupleState;
  pins: MemoryPin[];
  settings: JournalSettings;
  onOpenPin: (id: string) => void;
  onOpenCloud: () => void;
  onOpenSettings: () => void;
}

function displayTime(value: string | number) {
  const time = new Date(value);
  if (!Number.isFinite(time.getTime())) return '';
  return time.toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    year: time.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

function Portrait({ name, photo, tilt }: { name?: string; photo?: string; tilt: boolean }) {
  return (
    <div className={'relative mx-auto mb-3 grid place-items-center rounded-md border border-black/10 bg-white p-1 shadow-md w-20 h-20 sm:w-24 sm:h-24 ' +
      (tilt ? 'rotate-3' : '-rotate-3')}>
      <span aria-hidden className="absolute -top-1.5 h-3 w-10 bg-[#e3c285]/80 -rotate-6"/>
      {photo ? <img src={photo} alt="" className="w-full h-full min-h-0 object-cover rounded-sm"/> :
        <span aria-hidden className="grid place-items-center w-full h-full bg-[#efe3cf] text-[#6e5a4b] font-display font-bold text-3xl">
          {name ? Array.from(name)[0].toUpperCase() : <UserRound size={28}/>}
        </span>}
    </div>
  );
}

function ProfileForm({ couple, close }: { couple: CoupleState; close: () => void }) {
  const [name, setName] = useState(couple.me?.name ?? '');
  const [photo, setPhoto] = useState(couple.me?.photo ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const selectPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const compressed = await compressImageToDataUrl(file, 240, 0.82);
      if (compressed.length > 150_000) throw new Error('Photo too large.');
      setPhoto(compressed);
    } catch {
      setError('Hindi mabasa ang photo. Pumili ng ibang image.');
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (busy || !name.trim()) return;
      setBusy(true);
      try {
        await couple.saveProfile(name, photo);
        close();
      } catch {
        setError('Hindi na-save ang profile. Tingnan ang storage ng device.');
        setBusy(false);
      }
    }}>
      <fieldset className="space-y-3 min-w-0" disabled={busy}>
        <label className="journal-field">Your name
          <input autoComplete="nickname" value={name} maxLength={40} required onChange={(event) => setName(event.target.value)}/>
        </label>
        <div className="flex items-center flex-wrap gap-2">
          {photo && <img src={photo} alt="Profile preview" className="w-12 h-12 object-cover rounded-full"/>}
          <button type="button" className="journal-btn" onClick={() => input.current?.click()}>
            <Camera size={16}/>{photo ? 'Change photo' : 'Add photo'}
          </button>
          <input type="file" accept="image/*" hidden ref={input} onChange={selectPhoto}/>
          {photo && <button type="button" className="journal-btn" onClick={() => setPhoto('')} aria-label="Remove profile photo">
            <Trash2 size={16}/>
          </button>}
        </div>
        <p className="journal-muted text-xs">{couple.shared
          ? 'Makikita ng partner mo ang profile, huling activity at oras ng sync mo.'
          : 'Sa device na ito lang ang profile.'}</p>
        {error && <p className="text-sm" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="journal-btn primary flex-1" disabled={!name.trim()}><Check size={16}/>Save profile</button>
          <button type="button" className="journal-btn" onClick={close}><X size={16}/>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}

function Profiles({ couple, onOpenCloud }: Pick<UsProps, 'couple' | 'onOpenCloud'>) {
  const [editing, setEditing] = useState(false);
  const { partner, partnerId, me, them, shared } = couple;
  const connection = !shared ? 'Device only'
    : partner.connection === 'checking' ? 'Checking…'
    : partner.connection === 'offline' ? 'You’re offline'
    : partner.connection === 'unknown' ? 'Status unavailable'
    : !partnerId ? 'Waiting for partner'
    : partner.online ? 'Online recently' : partner.seenAt ? 'Offline' : 'Connected';
  return (
    <section aria-label="Our profiles" className="journal-card min-w-0 space-y-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 pt-3 text-center">
        <div className="min-w-0">
          <Portrait name={me?.name} photo={me?.photo} tilt={false}/>
          <p className="font-display text-lg font-bold wrap-anywhere">{me?.name || 'You'}</p>
          <p className="journal-muted text-xs mt-1">{shared ? 'Your profile' : 'This device'}</p>
        </div>
        <Heart className="journal-accent mt-8" size={21} fill="currentColor" aria-hidden/>
        <div className="min-w-0">
          <Portrait name={them?.name} photo={them?.photo} tilt/>
          <p className="font-display text-lg font-bold wrap-anywhere">{them?.name || 'Partner'}</p>
          <p className="journal-muted text-xs mt-1" role="status">
            {partner.online && <span aria-hidden className="inline-block w-2 h-2 rounded-full bg-green-600 mr-1"/>}
            {connection}
          </p>
        </div>
      </div>
      {partnerId && <div className="text-center text-xs journal-muted leading-relaxed">
        {!partner.online && partner.seenAt ? <p>Last seen · {displayTime(partner.seenAt)}</p> : null}
        {partner.syncedAt ? <p>Partner’s last memory sync · {displayTime(partner.syncedAt)}</p> : null}
      </div>}
      {!partnerId && (!shared || partner.connection === 'connected') && <p className="journal-muted leading-relaxed text-sm">
        {shared ? 'Ibigay ang invite code sa partner mo para makasali sa scrapbook ninyo.'
          : 'Mag-connect sa iisang scrapbook para makita ang mga puso at mensahe ng isa’t isa.'}
      </p>}
      {editing ? <ProfileForm couple={couple} close={() => setEditing(false)}/> :
        <div className="flex flex-wrap gap-2">
          <button type="button" className="journal-btn flex-1" disabled={!couple.ready} onClick={() => setEditing(true)}>
            <Pencil size={15}/>{me ? 'Edit profile' : 'Set profile'}
          </button>
          {!partnerId && <button type="button" data-cloud-trigger className="journal-btn primary flex-1" onClick={onOpenCloud}>
            <Cloud size={16}/>{shared ? 'Invite' : 'Connect'}
          </button>}
        </div>}
      {couple.error && <p role="alert" className="text-sm">
        {couple.error} <button type="button" onClick={couple.retry} className="journal-link">Retry</button>
      </p>}
    </section>
  );
}

function Anniversary({ settings, onOpenSettings }: Pick<UsProps, 'settings' | 'onOpenSettings'>) {
  const info = milestones(settings.anniversaryDate);
  return (
    <section className="journal-card min-w-0 flex flex-col justify-center items-start gap-3">
      <h2 className="font-display text-xl font-bold flex gap-2 items-center">
        <CalendarHeart size={21} className="journal-accent"/>Together since
      </h2>
      {info ? <>
        <p className="journal-muted text-sm">{formatNiceDate(settings.anniversaryDate!)}</p>
        <p className="font-display font-bold text-3xl journal-accent">
          {info.days === 0 ? 'Day one' : info.days.toLocaleString() + (info.days === 1 ? ' day' : ' days')}
        </p>
        <p className="font-semibold text-sm">{info.anniversaryDays === 0 ? 'Happy anniversary!' :
          info.anniversaryDays.toLocaleString() + (info.anniversaryDays === 1 ? ' day' : ' days') + ' until your anniversary'}</p>
        <p className="text-sm journal-muted">
          {info.nextCount.toLocaleString()} days together · {info.days === info.nextCount ? 'Today!' : formatNiceDate(info.milestoneDate)}
        </p>
      </> : <p className="journal-muted text-sm leading-relaxed">
        Kailan nagsimula ang kuwento ninyo? Ilagay ang petsa para mabilang ang mga araw at makita ang susunod na anniversary.
      </p>}
      <button type="button" className="journal-link text-sm min-h-11" onClick={onOpenSettings}>
        {info ? 'Edit date in Settings' : 'Set a date in Settings'}
      </button>
    </section>
  );
}

function Activity({ pins, couple, onOpenPin }: Pick<UsProps, 'pins' | 'couple' | 'onOpenPin'>) {
  const [limit, setLimit] = useState(4);
  const events = pins.flatMap((pin) => {
    const author = couple.author(pin.id);
    const events = [{ at: pin.createdAt, id: pin.id, icon: MapPin,
      label: author ? author + ' added a memory' : 'Memory added', title: pin.title }];
    const conversation = couple.conversations.get(pin.id);
    for (const heart of conversation?.hearts ?? []) {
      events.push({ at: heart.updatedAt, id: pin.id, icon: Heart,
        label: couple.displayName(heart.actor) + ' sent a heart', title: pin.title });
    }
    for (const comment of conversation?.comments ?? []) {
      events.push({ at: comment.updatedAt, id: pin.id, icon: MessageCircle,
        label: couple.displayName(comment.actor) + ' commented on ' + pin.title, title: comment.text });
    }
    return events;
  }).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <section className="journal-card min-w-0">
      <h2 className="font-display text-xl font-bold mb-2">Recent activity</h2>
      {!events.length && <p className="journal-muted text-sm leading-relaxed">Dito lalabas ang bagong memories, hearts at comments ninyo.</p>}
      <ol className="grid sm:grid-cols-2 gap-x-5">
        {events.slice(0, limit).map(({ at, id, icon: Icon, label, title }, index) => (
          <li key={index} className="min-w-0">
            <button type="button" className="w-full flex gap-3 items-center text-left py-3 cursor-pointer" onClick={() => onOpenPin(id)}>
              <Icon size={18} className="journal-accent shrink-0"/>
              <span className="flex-1 min-w-0">
                <span className="text-xs journal-muted block truncate">{label}</span>
                <span className="font-semibold text-sm block truncate my-0.5">{title}</span>
                <time className="text-xs journal-muted block" dateTime={at}>{displayTime(at)}</time>
              </span>
              <ChevronRight size={16} className="shrink-0"/>
            </button>
          </li>
        ))}
      </ol>
      {events.length > 4 && <button type="button" className="journal-link text-sm min-h-11"
        onClick={() => setLimit(limit >= events.length ? 4 : limit + 6)}>
        {limit >= events.length ? 'Show less' : 'See more activity'}
      </button>}
    </section>
  );
}

export function UsView(props: UsProps) {
  return (
    <>
      <h1 className="journal-title">Us</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <Profiles couple={props.couple} onOpenCloud={props.onOpenCloud}/>
        <Anniversary settings={props.settings} onOpenSettings={props.onOpenSettings}/>
      </div>
      <Activity pins={props.pins} couple={props.couple} onOpenPin={props.onOpenPin}/>
    </>
  );
}

export function MemorySocial({ couple, pinId }: { couple: CoupleState; pinId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const threadId = useId();
  const conversation = couple.conversations.get(pinId);
  const comments = conversation?.comments ?? [];
  const hearts = conversation?.hearts ?? [];
  const author = couple.author(pinId);
  const liked = hearts.some((heart) => heart.actor === couple.actor);
  const change = async (save: () => Promise<void>) => {
    if (busy || !couple.ready) return;
    setBusy(true);
    setFailed(false);
    try { await save(); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  };
  return (
    <div className="mt-2">
      <div className="flex items-center gap-2 flex-wrap">
        {author && <span className="journal-muted text-xs flex-auto truncate max-w-full">Added by {author}</span>}
        <div className="flex ml-auto gap-2">
          <button type="button" disabled={busy || !couple.ready} className="min-w-11 min-h-11 flex items-center justify-center gap-1.5 journal-accent text-sm cursor-pointer"
            aria-pressed={liked} aria-label={'Heart this memory · ' + hearts.length + (hearts.length === 1 ? ' heart' : ' hearts')}
            title={hearts.map((heart) => couple.displayName(heart.actor)).join(', ') || 'Heart this memory'}
            onClick={() => void change(() => couple.toggleHeart(pinId))}>
            <Heart size={19} fill={liked ? 'currentColor' : 'none'}/>{hearts.length}
          </button>
          <button type="button" aria-expanded={expanded} aria-controls={threadId} onClick={() => setExpanded(!expanded)}
            className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 text-sm journal-muted cursor-pointer">
            <MessageCircle size={17}/>{comments.length ? comments.length + (comments.length === 1 ? ' comment' : ' comments') : 'Comment'}
          </button>
        </div>
      </div>
      {failed && <p role="alert" className="text-sm">Hindi na-save sa device. Subukan ulit.</p>}
      <div id={threadId} hidden={!expanded}>
        {hearts.length > 0 && <p className="journal-muted text-xs mb-2 wrap-anywhere">
          Loved by {hearts.map((heart) => couple.displayName(heart.actor)).join(' & ')}
        </p>}
        <ol className="space-y-3 max-h-60 overflow-y-auto">
          {comments.map((comment) => (
            <li className="flex gap-2 items-center" key={comment.id}>
              <div className="min-w-0 flex-1 text-sm wrap-anywhere">
                <p className="font-semibold">{couple.displayName(comment.actor)}</p>
                <p className="whitespace-pre-wrap">{comment.text}</p>
                <time dateTime={comment.updatedAt} className="text-xs journal-muted">{displayTime(comment.updatedAt)}</time>
              </div>
              {comment.actor === couple.actor && <button type="button" disabled={busy} className="shrink-0 grid place-items-center w-11 h-11 journal-muted cursor-pointer"
                aria-label="Delete your comment" onClick={() => {
                  if (window.confirm('Burahin ang comment na ito?')) void change(() => couple.removeComment(comment));
                }}><Trash2 size={16}/></button>}
            </li>
          ))}
        </ol>
        <form className="mt-3 flex items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) return;
          void change(async () => {
            await couple.comment(pinId, text);
            setText('');
          });
        }}>
          <label className="journal-field min-w-0 flex-1">
            <input type="text" aria-label="Write a comment" placeholder="Mag-iwan ng mensahe…" maxLength={500}
              value={text} onChange={(event) => setText(event.target.value)} disabled={busy || !couple.ready}/>
          </label>
          <button type="submit" aria-label="Send comment" className="journal-btn primary" disabled={busy || !text.trim() || !couple.ready}><Send size={17}/></button>
        </form>
      </div>
    </div>
  );
}
