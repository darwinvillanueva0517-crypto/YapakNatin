import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Home, SettingsView } from './components/BookCoverModal';
import { JournalNav, Memories, type Section } from './components/JournalNav';
import { UsView } from './components/UsView';
import { Keepsakes } from './components/Keepsakes';
import { useKeepsakes } from './services/keepsakes';
import { useCouple } from './services/couple';
import { DEFAULT_SETTINGS } from './data/sampleMemories';
import {
  cloudSyncService,
  dehydratePinForStorage,
  dehydrateSettingsForStorage,
  type CloudSessionState,
} from './services/cloudSync';
import {
  createWorkspaceStorage,
  deviceStorage,
  storageService as legacyStorage,
  type CachedCloudSession,
} from './services/storage';
import type { JournalSettings, MemoryPin } from './types/scrapbook';

const ScrapbookEditor = lazy(() =>
  import('./components/ScrapbookEditor').then((m) => ({ default: m.ScrapbookEditor })),
);
const YearRecapModal = lazy(() =>
  import('./components/YearRecapModal').then((m) => ({ default: m.YearRecapModal })),
);
const CloudSyncModal = lazy(() =>
  import('./components/CloudSyncModal').then((m) => ({ default: m.CloudSyncModal })),
);

const PhilippinesMap = lazy(() =>
  import('./components/PhilippinesMap').then((m) => ({ default: m.PhilippinesMap })),
);

function readPref(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function savePref(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Session preference only. */ }
}

const signedOutSession: CloudSessionState = {
  configured: cloudSyncService.isConfigured(),
  user: null,
  coupleId: null,
  inviteCode: null,
};

export function App() {
  const [cloudSession, setCloudSession] = useState(signedOutSession);
  const [legacyOwner, setLegacyOwner] = useState<CachedCloudSession | null>(null);
  const [ready, setReady] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [showCloudModal, setShowCloudModal] = useState(false);
  const cloudTrigger = useRef<HTMLElement | null>(null);
  const closeCloudModal = useCallback(() => {
    setShowCloudModal(false);
    requestAnimationFrame(() => {
      const trigger = cloudTrigger.current;
      if (trigger?.isConnected) trigger.focus();
      else document.querySelector<HTMLElement>('[data-cloud-trigger]')?.focus();
    });
  }, []);
  const openCloudModal = useCallback(() => {
    cloudTrigger.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    setShowCloudModal(true);
  }, []);
  const sessionRevision = useRef(0);
  const activeUserId = useRef<string | undefined>(undefined);
  const applySession = useCallback((session: CloudSessionState) => {
    sessionRevision.current += 1;
    activeUserId.current = session.user?.id;
    setCloudSession(session);
    setSessionNotice(null);
  }, []);

  useEffect(() => {
    let active = true;
    let authTimer: number | undefined;
    const owner = legacyStorage.getLegacyOwner();
    const refresh = async () => {
      const revision = ++sessionRevision.current;
      try {
        const previousOwner = await owner;
        const session = await cloudSyncService.getSessionState();
        if (!active || revision !== sessionRevision.current) return;
        setLegacyOwner(previousOwner);
        applySession(session);
      } catch (error) {
        if (!active || revision !== sessionRevision.current) return;
        console.warn('[YapakSync] Could not verify cloud session:', error);
        const previousOwner = await owner.catch(() => null);
        if (!active || revision !== sessionRevision.current) return;
        setLegacyOwner(previousOwner);
        setCloudSession(signedOutSession);
        setSessionNotice('Could not verify Cloud Sync. Check your connection and try Cloud again.');
      } finally {
        if (active) setReady(true);
      }
    };
    void refresh();

    const unsubscribe = cloudSyncService.onAuthChange((_event, user) => {
      if (user?.id !== activeUserId.current) {
        sessionRevision.current += 1;
        activeUserId.current = user?.id;
        setCloudSession({ ...signedOutSession, user });
      }
      window.clearTimeout(authTimer);
      // Run auth requests outside Supabase's auth callback.
      authTimer = window.setTimeout(() => { void refresh(); }, 0);
    });
    window.addEventListener('online', refresh);
    return () => {
      active = false;
      window.removeEventListener('online', refresh);
      window.clearTimeout(authTimer);
      unsubscribe();
    };
  }, [applySession]);

  if (!ready) return <LoadingScrapbook />;
  const userId = cloudSession.user?.id;
  const scope = userId && cloudSession.coupleId ? `${userId}/${cloudSession.coupleId}` : 'device';
  return (
    <Scrapbook
      key={scope}
      cloudSession={cloudSession}
      onSessionUpdated={applySession}
      sessionNotice={sessionNotice}
      dismissSessionNotice={() => setSessionNotice(null)}
      legacyOwner={legacyOwner}
      showCloudModal={showCloudModal}
      onOpenCloud={openCloudModal}
      onCloseCloud={closeCloudModal}
    />
  );
}

function LoadingScrapbook() {
  return (
    <div className="w-full h-full flex items-center justify-center desk-surface">
      <div className="text-center space-y-2 animate-pop-in">
        <div className="font-display text-3xl font-bold text-[#382B22]">Yapak Natin</div>
        <p className="font-hand text-xl text-[#6E5A4B]">Binubuksan ang scrapbook...</p>
      </div>
    </div>
  );
}

function Scrapbook({
  cloudSession, onSessionUpdated, sessionNotice, dismissSessionNotice, legacyOwner, showCloudModal, onOpenCloud, onCloseCloud,
}: {
  cloudSession: CloudSessionState;
  onSessionUpdated: (session: CloudSessionState) => void;
  sessionNotice: string | null;
  dismissSessionNotice: () => void;
  legacyOwner: CachedCloudSession | null;
  showCloudModal: boolean;
  onOpenCloud: () => void;
  onCloseCloud: () => void;
}) {
  const coupleId = cloudSession.coupleId;
  const userId = cloudSession.user?.id;
  const storage = useMemo(() => {
    if (coupleId && userId) return createWorkspaceStorage(userId, coupleId);
    return legacyOwner ? deviceStorage : legacyStorage;
  }, [coupleId, userId, legacyOwner]);
  const migrateLegacy = Boolean(userId && coupleId && legacyOwner?.userId === userId && legacyOwner.coupleId === coupleId);
  const [loading, setLoading] = useState(true);
  const [pins, setPins] = useState<MemoryPin[]>([]);
  const [settings, setSettings] = useState<JournalSettings>(DEFAULT_SETTINGS);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [view, setView] = useState<Section>('home');
  const [mapOpened, setMapOpened] = useState(false);
  const [activePinId, setActivePinId] = useState<string | null>(null);
  const [showRecap, setShowRecap] = useState(false);
  const [quickCameraOpen, setQuickCameraOpen] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [dark, setDark] = useState(() => (readPref('yapak-theme') ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark');
  const scope = userId && coupleId ? userId + '-' + coupleId : 'device';
  const syncKey = 'yapak-last-sync-' + scope;
  const [lastSyncedAt, setLastSyncedAt] = useState(() => Number(readPref(syncKey)) || null);
  const [online, setOnline] = useState(navigator.onLine);
  const [phase, setPhase] = useState<'waiting' | 'syncing' | 'synced' | 'queued' | 'photos' | 'deferred' | 'error'>('waiting');
  const couple = useCouple(cloudSession, lastSyncedAt, pins);
  const keepsakes = useKeepsakes(cloudSession);
  const editing = useRef<{ editingPinId: string | null; editingSettings: boolean }>({ editingPinId: null, editingSettings: false });
  const activePin = pins.find((pin) => pin.id === activePinId);
  const modal = Boolean(activePin || showRecap || showCloudModal);
  const extraPending = Boolean(couple.pending || keepsakes.pending || couple.error || keepsakes.error);
  const syncStatus = !coupleId ? 'Device only' : !online ? 'Offline' : phase === 'syncing' ? 'Syncing…'
    : phase === 'error' ? 'Retry needed' : phase === 'photos' ? 'Photos pending' : phase === 'deferred' ? 'Update waiting'
    : extraPending || phase === 'queued' ? 'Sync pending' : phase === 'synced' ? 'Synced' : 'Connecting…';
  const syncSeqRef = useRef(0);
  const syncChainRef = useRef<Promise<void>>(Promise.resolve());
  const activeRef = useRef(false);
  const scheduleRef = useRef<number | undefined>(undefined);
  const retryRef = useRef(false);
  const runningRef = useRef(false);
  const settingsRef = useRef<JournalSettings>(settings);
  const pinsRef = useRef<MemoryPin[]>(pins);

  useEffect(() => {
    settingsRef.current = settings;
    pinsRef.current = pins;
  }, [settings, pins]);

  const runSerializedSync = useCallback(() => {
    const task = syncChainRef.current.then(async () => {
      if (!coupleId || !activeRef.current || navigator.onLine === false) return false;
      const sync = async () => {
        if (!activeRef.current) return false;
        setPhase('syncing');
        const flushed = await cloudSyncService.flushPendingOutbox(coupleId, storage, () => activeRef.current);
        if (flushed.settingsConflict) setSyncNotice('May ibang cover na na-save. Makukuha ang local copy sa Settings.');
        if (flushed.conflicts) setSyncNotice('Sabay kayong nag-edit. Tingnan sa Memories ang mga na-save na bersyon.');
        if (!activeRef.current) return false;
        const pulled = await cloudSyncService.pullWorkspace(coupleId, DEFAULT_SETTINGS, storage);
        if (!activeRef.current) return false;
        const sequence = syncSeqRef.current;
        const remotePins = pulled.pins.map((pin) => dehydratePinForStorage(pin, storage));
        const remoteSettings = dehydrateSettingsForStorage(pulled.settings, storage);
        const { editingPinId, editingSettings } = editing.current;
        const nextId = editingPinId ? (flushed.conflictCopies.get(editingPinId) ?? editingPinId) : null;
        const merged = await storage.reconcileWorkspace(remotePins, remoteSettings, pulled.versions, {
          editingPinId: nextId, editingSettings: editingSettings && !flushed.settingsConflict,
        });
        const onScreen = new Map(remotePins.map((pin, index) => [pin, pulled.pins[index]]));
        const nextPins = await Promise.all(merged.pins.map((pin) =>
          onScreen.get(pin) ?? storage.hydratePinMediaOffline(pin),
        ));
        const nextSettings = merged.settings === remoteSettings
          ? pulled.settings
          : await storage.hydrateSettingsMediaOffline(merged.settings);

        if (!activeRef.current) return false;
        if (sequence !== syncSeqRef.current) {
          setPhase('queued');
          retryRef.current = true;
          return false;
        }
        if (editingPinId && editingPinId === editing.current.editingPinId) {
          if (nextPins.some((p) => p.id === nextId)) setActivePinId(nextId);
          else {
            setActivePinId(null);
            setSyncNotice('Wala na ang memory na ito sa shared scrapbook.');
          }
        }
        setPins(nextPins);
        setSettings(nextSettings);
        pinsRef.current = nextPins;
        settingsRef.current = nextSettings;
        const status = merged.hasPending ? 'queued' : merged.editsDeferred ? 'deferred'
          : pulled.missingMedia ? 'photos' : 'synced';
        setPhase(status);
        if (status === 'synced') {
          const now = Date.now();
          setLastSyncedAt(now);
          savePref(syncKey, String(now));
        }
        return status === 'synced';
      };

      return navigator.locks
        ? navigator.locks.request(`yapak-sync-${userId}-${coupleId}`, sync)
        : sync();
    });
    syncChainRef.current = task.then(() => {}, () => {
      if (activeRef.current) setPhase('error');
    });
    return task;
  }, [coupleId, storage, userId, syncKey]);

  const syncInBackground = useCallback(() => {
    if (!coupleId || !activeRef.current) return;
    // Collapse bursts of edits and realtime events into one trailing pass.
    if (runningRef.current) { retryRef.current = true; return; }
    window.clearTimeout(scheduleRef.current);
    const run = async () => {
      runningRef.current = true;
      try {
        await runSerializedSync();
      } catch (error) {
        console.warn('[YapakSync] Could not refresh workspace:', error);
      } finally {
        runningRef.current = false;
        if (retryRef.current && activeRef.current) {
          retryRef.current = false;
          scheduleRef.current = window.setTimeout(run, 400);
        }
      }
    };
    scheduleRef.current = window.setTimeout(run, 350);
  }, [coupleId, runSerializedSync]);

  useEffect(() => {
    const previous = editing.current;
    editing.current = { editingPinId: activePin?.id ?? null, editingSettings: view === 'settings' && previous.editingSettings };
    if ((previous.editingPinId && !activePin) || (previous.editingSettings && view !== 'settings')) syncInBackground();
  }, [activePin, view, syncInBackground]);

  useEffect(() => {
    const network = () => setOnline(navigator.onLine);
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    return () => {
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
    };
  }, []);

  useEffect(() => {
    let active = true;
    activeRef.current = true;
    const initialize = async () => {
      try {
        if (migrateLegacy) await storage.migrateLegacyWorkspace(legacyStorage.readLegacyWorkspace);
        const data = await storage.initialize();
        if (!active) return;
        setPins(data.pins);
        setSettings(data.settings);
        pinsRef.current = data.pins;
        settingsRef.current = data.settings;
        if (coupleId && navigator.onLine !== false) syncInBackground();
      } catch (error) {
        if (!active) return;
        console.warn('[YapakSync] Could not load local storage:', error);
        setSyncNotice('Could not load local scrapbook storage.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void initialize();
    return () => {
      active = false;
      activeRef.current = false;
      window.clearTimeout(scheduleRef.current);
      storage.clearMemoryMediaUrls();
    };
  }, [storage, migrateLegacy, coupleId, syncInBackground]);

  useEffect(() => {
    if (!coupleId || loading) return;
    const unsubscribe = cloudSyncService.subscribeWorkspaceUpdates(coupleId, syncInBackground);
    const refreshVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) syncInBackground();
    };
    const timer = window.setInterval(refreshVisible, 60_000);
    window.addEventListener('online', syncInBackground);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', syncInBackground);
      document.removeEventListener('visibilitychange', refreshVisible);
      unsubscribe();
    };
  }, [coupleId, loading, syncInBackground]);

  const afterWrite = () => {
    syncSeqRef.current += 1;
    if (coupleId) {
      setPhase('queued');
      if (navigator.onLine) syncInBackground();
      else setSyncNotice('Na-save sa device. Awtomatikong mag-sync pagbalik ng internet.');
    }
  };

  const handleSaveSettings = async (next: JournalSettings) => {
    syncSeqRef.current += 1;
    const prev = settingsRef.current;
    setSettings(next);
    settingsRef.current = next;
    try {
      await storage.saveSettings(dehydrateSettingsForStorage(next, storage), {
        markDirty: Boolean(cloudSession.coupleId),
      });
    } catch {
      setSettings(prev);
      settingsRef.current = prev;
      setSyncNotice('Could not save settings locally (storage may be full).');
      return false;
    }
    afterWrite();
    return true;
  };

  const handleCreatePin = async (pin: MemoryPin) => {
    syncSeqRef.current += 1;
    const prev = pinsRef.current;
    const next = [...prev, pin].sort((a, b) => a.dateVisited.localeCompare(b.dateVisited));
    setPins(next);
    pinsRef.current = next;
    try {
      await storage.savePin(dehydratePinForStorage(pin, storage), {
        markDirty: Boolean(cloudSession.coupleId),
      });
    } catch {
      setPins(prev);
      pinsRef.current = prev;
      setSyncNotice('Could not save memory locally (storage may be full).');
      return false;
    }
    afterWrite();
    void Promise.resolve(couple.recordCreation(pin.id)).catch(() => setSyncNotice('Na-save ang memory pero kulang ang author.'));
    return true;
  };

  const handleUpdatePin = async (updated: MemoryPin) => {
    syncSeqRef.current += 1;
    const prev = pinsRef.current;
    const next = prev
      .map((p) => (p.id === updated.id ? updated : p))
      .sort((a, b) => a.dateVisited.localeCompare(b.dateVisited));
    setPins(next);
    pinsRef.current = next;
    try {
      await storage.savePin(dehydratePinForStorage(updated, storage), {
        markDirty: Boolean(cloudSession.coupleId),
      });
    } catch {
      setPins(prev);
      pinsRef.current = prev;
      setSyncNotice('Could not save memory locally (storage may be full).');
      return false;
    }
    afterWrite();
    return true;
  };

  const handleDeletePin = async (pinId: string) => {
    syncSeqRef.current += 1;
    const prev = pinsRef.current;
    const prevActive = activePinId;
    const next = prev.filter((p) => p.id !== pinId);
    setPins(next);
    pinsRef.current = next;
    setActivePinId(null);
    try {
      await storage.deletePin(pinId, {
        markDeleted: Boolean(cloudSession.coupleId),
      });
    } catch {
      setPins(prev);
      pinsRef.current = prev;
      setActivePinId(prevActive);
      setSyncNotice('Could not delete memory locally.');
      return;
    }
    afterWrite();
  };

  if (loading) return <LoadingScrapbook />;

  const navigate = (page: Section) => {
    if (settingsBusy) return;
    if (view === 'settings' && page !== view && editing.current.editingSettings &&
        !window.confirm('Hindi pa na-save ang cover. Umalis at itapon ang mga pagbabago?')) return;
    if (page === 'map') setMapOpened(true);
    if (page !== 'map') setQuickCameraOpen(false);
    setView(page);
  };
  const openMap = () => navigate('map');
  const manualSync = async () => {
    couple.retry();
    keepsakes.retry();
    return runSerializedSync();
  };
  const blocked = modal || quickCameraOpen || settingsBusy;
  return (
    <div className={'journal-app safe-top ' + (dark ? 'dark' : '')}>
      <div inert={blocked} className={modal ? 'hidden' : 'shrink-0 md:order-first order-last'}>
        <JournalNav view={view} navigate={navigate} pending={Boolean(coupleId && (!online || extraPending || ['error', 'queued', 'photos', 'deferred'].includes(phase)))}/>
      </div>
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {mapOpened && (
          <div className={'absolute inset-0 map-layer ' + (view === 'map' ? '' : 'invisible')} inert={view !== 'map' || modal}>
            <Suspense fallback={<LoadingScrapbook/>}>
              <PhilippinesMap
                pins={pins} settings={settings} scope={scope}
                onSelectPin={(pin) => setActivePinId(pin.id)}
                onCreatePin={handleCreatePin}
                onUpdatePin={handleUpdatePin}
                onOpenCover={() => navigate('home')}
                onOpenRecap={() => setShowRecap(true)}
                quickCameraOpen={quickCameraOpen}
                onSetQuickCameraOpen={setQuickCameraOpen}
                isCovered={view !== 'map' || modal}
              />
            </Suspense>
          </div>
        )}
        {view !== 'map' && (
          <div key={view} inert={modal} className="journal-screen absolute inset-0 overflow-y-auto">
            {view === 'home' && (
              <Home settings={settings} pins={pins} syncStatus={syncStatus} onCloud={onOpenCloud}
                onSettings={() => navigate('settings')} onMap={openMap}
                onRecap={() => setShowRecap(true)} onOpenPin={setActivePinId}
                onQuickSnap={() => { openMap(); setQuickCameraOpen(true); }}/>
            )}
            {view === 'memories' && <Memories pins={pins} couple={couple} onOpenPin={setActivePinId} onAdd={openMap}/>}
            {view === 'us' && (
              <div className="journal-width space-y-5">
                <UsView couple={couple} pins={pins} settings={settings} onOpenPin={setActivePinId}
                  onOpenCloud={onOpenCloud} onOpenSettings={() => navigate('settings')}/>
                <Keepsakes keepsakes={keepsakes} pins={pins} onOpenPin={setActivePinId}
                  onOpenMap={openMap} onUpdatePin={handleUpdatePin}/>
              </div>
            )}
            {view === 'settings' && (
              <SettingsView
                settings={settings} storage={storage} couple={couple} keepsakes={keepsakes}
                connected={Boolean(coupleId)} syncStatus={syncStatus} lastSync={lastSyncedAt}
                dark={dark} onToggleDark={() => { savePref('yapak-theme', dark ? 'light' : 'dark'); setDark(!dark); }}
                onCloud={onOpenCloud} onSync={() => {
                  void manualSync().catch(() => setSyncNotice('Hindi makapag-sync. Susubukan ulit kapag online.'));
                }}
                onBusy={setSettingsBusy} onSave={handleSaveSettings}
                onEditing={(dirty) => {
                  editing.current.editingSettings = dirty;
                  if (!dirty && phase === 'deferred') syncInBackground();
                }}
                onRestoreStart={() => { syncSeqRef.current += 1; }}
                onRestore={(nextPins, nextSettings) => {
                  setPins(nextPins);
                  setSettings(nextSettings);
                  pinsRef.current = nextPins;
                  settingsRef.current = nextSettings;
                  afterWrite();
                }}
              />
            )}
          </div>
        )}
        {showCloudModal && (
          <Suspense fallback={<LoadingScrapbook/>}>
            <CloudSyncModal session={cloudSession} onSessionUpdated={onSessionUpdated}
              onSyncWorkspace={manualSync} onClose={onCloseCloud}/>
          </Suspense>
        )}
        {activePin && (
          <Suspense fallback={<LoadingScrapbook/>}>
            <ScrapbookEditor key={activePin.id} pin={activePin} onUpdatePin={handleUpdatePin}
              onDeletePin={handleDeletePin} onBackToMap={() => setActivePinId(null)}
              soundEnabled={settings.soundEnabled !== false}/>
          </Suspense>
        )}
        {showRecap && (
          <Suspense fallback={<LoadingScrapbook/>}>
            <YearRecapModal pins={pins} settings={settings} onClose={() => setShowRecap(false)}
              onOpenPinInEditor={(pin) => { setShowRecap(false); setActivePinId(pin.id); }}
              soundEnabled={settings.soundEnabled !== false}/>
          </Suspense>
        )}
        {(syncNotice || sessionNotice) && (
          <div role="status" className="journal-toast">
            <span>{syncNotice || sessionNotice}</span>
            <button type="button" aria-label="Dismiss sync notice" className="p-3 cursor-pointer"
              onClick={() => { setSyncNotice(null); dismissSessionNotice(); }}>✕</button>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
