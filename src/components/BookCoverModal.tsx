import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  ArrowUpRight, BookOpen, CalendarHeart, Camera, Check, Cloud, Compass, Download,
  Heart, ImagePlus, MapPin, Moon, Pencil, RefreshCw, Sun, Trash2, Upload, Volume2,
} from 'lucide-react';
import { BACKUP_LIMIT, type ScrapbookStorage } from '../services/storage';
import type { CoverTheme, JournalSettings, MemoryPin } from '../types/scrapbook';
import { compressImageToDataUrl, getLocalTodayIso } from '../utils/imageUtils';
import { MemoryHighlights } from './Keepsakes';
import { validateKeepsakes, type useKeepsakes } from '../services/keepsakes';
import type { useCouple } from '../services/couple';

const themes: Record<CoverTheme, string> = {
  leather: 'Warm leather', forest: 'Pine forest', terracotta: 'Sunset clay', kraft: 'Cozy kraft',
};

function Cover({ settings, onClick }: { settings: JournalSettings; onClick?: () => void }) {
  const [broken, setBroken] = useState<string>();
  const url = settings.coverPhotoUrl;
  const photo = url && url !== broken && !url.startsWith('sb-photo://');
  return (
    <div className={'journal-cover cover-' + settings.coverTheme}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[10px] tracking-[0.18em] uppercase font-bold"><BookOpen size={16}/> Our travel journal</span>
        {onClick && <button type="button" onClick={onClick} className="cover-edit" aria-label="Edit cover in Settings"><Pencil size={16}/></button>}
      </div>
      <div className="flex items-center gap-4 my-7 sm:my-10">
        <div className="min-w-0 flex-1">
          <p className="font-hand text-2xl sm:text-3xl">{settings.coupleNames || 'Ikaw & Ako'}</p>
          <h2 className="font-display text-[clamp(2.2rem,6vw,4.6rem)] leading-[1.05] font-bold tracking-tight my-2">{settings.bookTitle || 'Yapak Natin'}</h2>
          <p className="max-w-sm text-sm leading-relaxed opacity-90">{settings.tagline}</p>
        </div>
        {photo ? (
          <div className="cover-print"><img src={url} alt={settings.coupleNames} onError={() => setBroken(url)}/><Heart size={14} fill="currentColor"/></div>
        ) : <Compass aria-hidden className="cover-compass" strokeWidth={0.8}/>}
      </div>
      <div className="flex items-center gap-3 text-[11px] font-semibold tracking-widest uppercase">
        <Heart size={13} fill="currentColor"/><span className="h-px flex-1 bg-current opacity-30"/>
        {settings.anniversaryDate ? 'Together since ' + settings.anniversaryDate.slice(0, 4) : 'Ikaw at ako'}
      </div>
    </div>
  );
}

interface HomeProps {
  settings: JournalSettings;
  pins: MemoryPin[];
  syncStatus: string;
  onCloud: () => void;
  onSettings: () => void;
  onMap: () => void;
  onRecap: () => void;
  onQuickSnap: () => void;
  onOpenPin: (id: string) => void;
}

export function Home({ settings, pins, syncStatus, onCloud, onSettings, onMap, onRecap, onQuickSnap, onOpenPin }: HomeProps) {
  return (
    <div className="journal-width">
      <div className="flex items-center justify-between gap-3 mb-5">
        <span className="flex items-center gap-2 font-display text-xl font-bold"><MapPin size={21} className="journal-accent"/>Yapak Natin</span>
        <button data-cloud-trigger className="journal-btn text-xs" onClick={onCloud}><Cloud size={17}/>{syncStatus}</button>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr] items-center">
        <Cover settings={settings} onClick={onSettings}/>
        <div className="space-y-3 min-w-0">
          <h2 className="journal-title">{pins.length ? 'Saan tayo susunod?' : 'Ang unang yapak natin'}</h2>
          <p className="journal-muted text-sm leading-relaxed">
            {pins.length ? 'Magdagdag ng bagong kuwento o balikan ang mga pinuntahan natin.' : 'Pumili ng lugar sa mapa, lagyan ng pin, at simulan ang unang pahina ng scrapbook ninyo.'}
          </p>
          <button onClick={onMap} className="journal-btn primary w-full"><MapPin size={18}/>Buksan ang mapa<ArrowUpRight className="ml-auto" size={18}/></button>
          <div className="grid grid-cols-2 gap-2">
            <button className="journal-btn" onClick={onQuickSnap}><Camera size={17}/>Quick snap</button>
            <button className="journal-btn" onClick={onRecap}><CalendarHeart size={17}/>Year recap</button>
          </div>
        </div>
      </div>
      <div className="mt-6"><MemoryHighlights pins={pins} onOpenPin={onOpenPin}/></div>
    </div>
  );
}

interface SettingsProps {
  settings: JournalSettings;
  storage: ScrapbookStorage;
  couple: ReturnType<typeof useCouple>;
  keepsakes: ReturnType<typeof useKeepsakes>;
  connected: boolean;
  syncStatus: string;
  lastSync: number | null;
  dark: boolean;
  onToggleDark: () => void;
  onCloud: () => void;
  onSync: () => void;
  onSave: (settings: JournalSettings) => Promise<boolean>;
  onRestoreStart: () => void;
  onRestore: (pins: MemoryPin[], settings: JournalSettings) => void;
  onBusy: (busy: boolean) => void;
  onEditing: (dirty: boolean) => void;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="journal-card space-y-4"><h2 className="font-display text-xl font-bold">{title}</h2>{children}</section>;
}

export function SettingsView({
  settings, storage, couple, keepsakes, connected, syncStatus, lastSync, dark, onToggleDark, onCloud,
  onSync, onSave, onRestoreStart, onRestore, onBusy, onEditing,
}: SettingsProps) {
  const [changes, setChanges] = useState<JournalSettings | null>(null);
  const draft = changes ?? settings;
  const [busy, setWorking] = useState(false);
  const [notice, setNotice] = useState('');
  const [backupNotice, setBackupNotice] = useState('');
  const [canRecover, setCanRecover] = useState(false);
  const coverInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const update = (patch: Partial<JournalSettings>) => {
    setNotice('');
    onEditing(true);
    setChanges((prev) => ({ ...(prev ?? settings), ...patch }));
  };
  const working = (v: boolean) => { setWorking(v); onBusy(v); };
  const save = async () => {
    working(true);
    try {
      const next = {
        ...draft, bookTitle: draft.bookTitle.trim() || 'Yapak Natin',
        coupleNames: draft.coupleNames.trim() || 'Ikaw & Ako',
        tagline: draft.tagline.trim() || 'Bawat lugar, may kuwento tayo.',
      };
      if (await onSave(next)) {
        setChanges(null);
        onEditing(false);
        if (canRecover) {
          setCanRecover(false);
          await storage.clearRecoveredSettings().catch(() => {});
        }
        setNotice('Na-save sa device ang settings.');
      } else setNotice('Hindi na-save. Tingnan kung may space pa ang device.');
    } finally { working(false); }
  };
  const pickCover = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    working(true);
    try { update({ coverPhotoUrl: await compressImageToDataUrl(file, 900, 0.86) }); }
    catch { setNotice('Hindi mabasa ang photo. Subukan ang ibang image.'); }
    finally { working(false); }
  };
  const backup = async () => {
    working(true);
    try {
      const json = await storage.exportBackupData({
        couple: await couple.exportData(), keepsakes: await keepsakes.exportData(),
      });
      const link = document.createElement('a');
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      link.href = url;
      link.download = 'yapak-natin-' + getLocalTodayIso() + '.json';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setBackupNotice('Handa na ang backup. Tingnan sa Downloads at itago sa pribadong lugar.');
    } catch (error) {
      setBackupNotice(error instanceof Error ? error.message : 'Hindi magawa ang backup.');
    } finally { working(false); }
  };
  const restore = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    if (file.size > BACKUP_LIMIT) return setBackupNotice('Hanggang 128 MB ang puwedeng i-restore.');
    working(true);
    try {
      const json = await file.text();
      const archive = JSON.parse(json);
      if (!archive || !Array.isArray(archive.pins)) throw new Error('Pumili ng Yapak Natin JSON backup.');
      if (archive.keepsakes !== undefined) validateKeepsakes(archive.keepsakes);
      let withSocial = archive.couple !== undefined;
      if (withSocial) {
        try { couple.validateData(archive.couple); }
        catch {
          if (!window.confirm('Hindi tugma ang profile o comments sa scrapbook na ito. Ituloy nang wala ang profile, hearts at comments?')) return;
          withSocial = false;
        }
      }
      const sharing = connected ? ' Makikita rin ito ng partner mo, kasama ang mga sulat.' : '';
      if (!window.confirm('I-restore ang ' + archive.pins.length + ' memories? Papalitan ang cover at mga memory na pareho ang ID.' + sharing)) return;
      onRestoreStart();
      const restored = await storage.importBackupData(json);
      setChanges(null);
      onEditing(false);
      setCanRecover(false);
      setNotice('');
      onRestore(restored.pins, restored.settings);
      const results = await Promise.allSettled([
        withSocial ? couple.importData(archive.couple) : undefined,
        archive.keepsakes !== undefined ? keepsakes.importData(archive.keepsakes) : undefined,
      ]);
      const missed = ['profile at comments', 'keepsakes'].filter((_, i) => results[i].status === 'rejected');
      if (!withSocial && archive.couple !== undefined) missed.push('profile at comments');
      setBackupNotice('Na-restore ang ' + restored.importedCount + ' memories.' + (missed.length ? ' Hindi naisama ang ' + missed.join(', ') + '.' : ''));
    } catch (error) {
      setBackupNotice(error instanceof SyntaxError ? 'Hindi valid ang JSON backup.' :
        error instanceof Error ? error.message : 'Hindi ma-restore ang backup.');
    } finally { working(false); }
  };

  return (
    <div className="journal-width">
      <h1 className="journal-title mb-5">Settings</h1>
      <fieldset disabled={busy} className="grid gap-5 lg:grid-cols-2 items-start min-w-0">
        <div className="space-y-4 min-w-0">
          <Section title="Sharing & sync">
            <button data-cloud-trigger type="button" className="journal-btn primary w-full" onClick={onCloud}>
              <Cloud size={18}/>{connected ? 'Manage Cloud Sync' : 'Connect with your partner'}<ArrowUpRight size={17} className="ml-auto"/>
            </button>
            <div className="flex justify-between gap-2 items-center">
              <div role="status" className="text-sm font-bold">{syncStatus}
                <div className="journal-muted text-xs font-medium mt-1">
                  {connected ? (lastSync ? 'Last memory sync · ' + new Date(lastSync).toLocaleString() : 'Waiting for first memory sync') : 'Sa device na ito lang naka-save.'}
                </div>
              </div>
              {connected && <button className="journal-btn" onClick={onSync}><RefreshCw size={15}/>Sync now</button>}
            </div>
            {(couple.error || keepsakes.error) && <p className="text-sm" role="alert">{couple.error || keepsakes.error}</p>}
            {connected && <button className="journal-link text-sm" onClick={async () => {
              try {
                const recovered = await storage.getRecoveredSettings();
                setCanRecover(Boolean(recovered));
                if (recovered) update(await storage.hydrateSettingsMediaOffline(recovered));
                setBackupNotice(recovered ? 'Nasa cover preview ang dating settings. I-save para gamitin.' : 'Walang naitalang conflict sa cover.');
              } catch { setBackupNotice('Hindi ma-load ang dating cover.'); }
            }}>Check for a previous cover after a sync conflict</button>}
          </Section>
          <Section title="Appearance">
            <button className="journal-btn w-full" role="switch" aria-checked={dark} onClick={onToggleDark}>
              {dark ? <Moon size={17}/> : <Sun size={17}/>} Dark mode <span className="ml-auto">{dark ? 'On' : 'Off'}</span>
            </button>
            <p className="text-xs journal-muted">Sa phone na ito lang ang theme.</p>
          </Section>
          <Section title="Backup & restore">
            <p className="journal-muted text-sm leading-relaxed">Kasama ang mga na-save na pin, photos, profiles, comments at sulat. Mababasa sa JSON pati ang mga saradong time capsule. Itago itong pribado.</p>
            <div className="flex gap-2 flex-wrap">
              <button className="journal-btn flex-1" onClick={backup}><Download size={16}/>Backup</button>
              <button className="journal-btn flex-1" onClick={() => backupInput.current?.click()}><Upload size={16}/>Restore</button>
            </div>
            <input hidden type="file" accept=".json,application/json" ref={backupInput} onChange={restore}/>
            <p className="journal-muted text-xs">Yapak Natin JSON · max 128 MB</p>
            {(backupNotice || busy) && <p role="status" className="journal-feedback">{busy ? 'Sandali lang…' : backupNotice}</p>}
          </Section>
        </div>
        <form className="min-w-0" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Section title="Our scrapbook">
            <Cover settings={draft}/>
            {canRecover && <p className="journal-feedback">I-save para gamitin ang dating cover.</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="journal-btn" onClick={() => coverInput.current?.click()}><ImagePlus size={16}/>{draft.coverPhotoUrl ? 'Change' : 'Add'} photo</button>
              {draft.coverPhotoUrl && <button type="button" className="journal-btn" onClick={() => update({ coverPhotoUrl: undefined })}><Trash2 size={15}/>Remove</button>}
              <input hidden ref={coverInput} type="file" accept="image/*" onChange={pickCover}/>
            </div>
            <label className="journal-field">Journal title<input value={draft.bookTitle} maxLength={100} onChange={(e) => update({ bookTitle: e.target.value })}/></label>
            <label className="journal-field">Couple names<input value={draft.coupleNames} maxLength={90} onChange={(e) => update({ coupleNames: e.target.value })}/></label>
            <label className="journal-field">Tagline<input value={draft.tagline} maxLength={200} onChange={(e) => update({ tagline: e.target.value })}/></label>
            <label className="journal-field">Together since<input type="date" max={getLocalTodayIso()} value={draft.anniversaryDate ?? ''} onChange={(e) => update({ anniversaryDate: e.target.value || undefined })}/></label>
            <label className="journal-field">Cover color
              <select value={draft.coverTheme} onChange={(e) => update({ coverTheme: e.target.value as CoverTheme })}>
                {Object.entries(themes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <button className="journal-btn w-full" type="button" role="switch" aria-checked={draft.soundEnabled !== false} onClick={() => update({ soundEnabled: draft.soundEnabled === false })}>
              <Volume2 size={16}/>Page sounds <span className="ml-auto">{draft.soundEnabled === false ? 'Off' : 'On'}</span>
            </button>
            <button className="journal-btn primary w-full" type="submit" disabled={!changes}><Check size={17}/>Save settings</button>
            {changes && <button className="journal-link text-sm" type="button" onClick={() => {
              setChanges(null);
              onEditing(false);
              setCanRecover(false);
              setNotice('');
            }}>Discard changes</button>}
            {notice && <p className="journal-feedback" role="status">{notice}</p>}
          </Section>
        </form>
      </fieldset>
    </div>
  );
}
