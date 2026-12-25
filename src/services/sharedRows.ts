import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase, type CloudSessionState } from './cloudSync';

type Prefix = 'yn-social-' | 'yn-extra-';
type Timed = { updatedAt: string };
type Decode<T> = (id: string, data: unknown) => T | null;
interface Entry<T> {
  id: string;
  data: T;
  pending: boolean;
}
interface SharedDatabase<T> extends DBSchema {
  rows: { key: string; value: Entry<T> };
}

// One local database per feature and signed-in workspace, including its outbox.
export function openSharedRows<T>(name: string) {
  return openDB<SharedDatabase<T>>(name, 1, {
    upgrade(db) {
      db.createObjectStore('rows', { keyPath: 'id' });
    },
  });
}

const validId = (id: string) => /^[\w-]{1,768}$/.test(id) && !Object.hasOwn(Object.prototype, id);

export async function saveSharedRows<T extends Timed>(
  db: IDBPDatabase<SharedDatabase<T>>,
  decode: Decode<T>,
  entries: Record<string, T>,
  pending: boolean,
  preserveTimestamps = false,
) {
  const validated = Object.entries(entries).map(([id, value]) => {
    const data = validId(id) && decode(id, value);
    if (!data) throw new Error('Invalid scrapbook entry.');
    return { id, data };
  });
  const tx = db.transaction('rows', 'readwrite');
  const writes = validated.map(async ({ id, data }) => {
    const previous = await tx.store.get(id);
    const last = previous ? Date.parse(previous.data.updatedAt) : 0;
    // Distinguish even consecutive edits within a millisecond, across tabs.
    const updatedAt = preserveTimestamps ? data.updatedAt : new Date(Math.max(Date.now(), last + 1)).toISOString();
    await tx.store.put({ id, pending, data: { ...data, updatedAt } });
  });
  await Promise.all([...writes, tx.done]);
}

// Each comment, heart, wish etc. is independent. Mutable records use a
// conditional update so a delayed offline write cannot undo a newer edit.
export async function syncSharedRows<T extends Timed>(
  db: IDBPDatabase<SharedDatabase<T>>,
  client: SupabaseClient,
  coupleId: string,
  prefix: Prefix,
  decode: Decode<T>,
  active: () => boolean,
) {
  const pending = (await db.getAll('rows')).filter((item) => item.pending);
  const sent = new Map(pending.map(({ id, data }) => [id, data.updatedAt]));
  for (let i = 0; i < pending.length; i += 50) {
    if (!active()) return;
    const batch = pending.slice(i, i + 50).map(({ id, data }) => ({
      id: prefix + id, couple_id: coupleId, data,
      date_visited: data.updatedAt.slice(0, 10), updated_at: data.updatedAt,
    }));
    const { data, error } = await client.from('pins')
      .upsert(batch, { onConflict: 'couple_id,id', ignoreDuplicates: true }).select('id');
    if (error) throw error;
    const inserted = new Set(data.map((row) => row.id));
    for (const row of batch) {
      if (!active()) return;
      if (inserted.has(row.id)) continue;
      const { error } = await client.from('pins')
        .update({ data: row.data, date_visited: row.date_visited, updated_at: row.updated_at })
        .eq('couple_id', coupleId).eq('id', row.id).lt('updated_at', row.updated_at);
      if (error) throw error;
    }
  }

  const remote = new Map<string, T>();
  let after = '';
  while (active()) {
    const { data, error } = await client.from('pins').select('id,data')
      .eq('couple_id', coupleId).like('id', prefix + '%')
      .not('id', 'like', 'yn-social-presence-%')
      .gt('id', after).order('id').limit(200);
    if (error) throw error;
    if (!data.length) break;
    for (const row of data) {
      const id = row.id.slice(prefix.length);
      const decoded = validId(id) && decode(id, row.data);
      if (decoded) remote.set(id, decoded);
    }
    after = data[data.length - 1].id;
  }
  if (!active()) return;
  const tx = db.transaction('rows', 'readwrite');
  const local = await tx.store.getAll();
  const operations: Promise<unknown>[] = [];
  let incomplete = false;
  for (const item of local) {
    const received = remote.get(item.id);
    if (item.pending && (sent.get(item.id) !== item.data.updatedAt || !received)) {
      // A new edit during the round trip must go out in the next batch.
      remote.delete(item.id);
      incomplete ||= !received && sent.get(item.id) === item.data.updatedAt;
    } else if (!received) {
      operations.push(tx.store.delete(item.id));
    } else if (!item.pending && item.data.updatedAt === received.updatedAt) {
      remote.delete(item.id);
    }
  }
  for (const [id, data] of remote) {
    operations.push(tx.store.put({ id, data, pending: false }));
  }
  await Promise.all([...operations, tx.done]);
  if (incomplete) throw new Error('Changes awaiting confirmation.');
}

// The containing Scrapbook is keyed by user/workspace. Decoders are module
// functions so changing React state never replaces an active connection.
export function useSharedRows<T extends Timed>(session: CloudSessionState, prefix: Prefix, decode: Decode<T>) {
  const userId = session.user?.id;
  const coupleId = userId ? session.coupleId : null;
  const scope = coupleId ? userId + '-' + coupleId : 'device';
  const dbName = 'yapak-' + prefix + scope;
  const dbRef = useRef<IDBPDatabase<SharedDatabase<T>> | null>(null);
  const request = useRef<() => void>(() => {});
  const [rows, setRows] = useState<Record<string, T>>({});
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const refresh = useCallback(async (db: IDBPDatabase<SharedDatabase<T>>) => {
    const entries = await db.getAll('rows');
    if (db !== dbRef.current) return;
    setRows(Object.fromEntries(entries.map(({ id, data }) => [id, data])));
    setPending(entries.filter(({ pending }) => pending).length);
    setReady(true);
  }, []);

  const saveMany = useCallback(async (entries: Record<string, T>, preserveTimestamps = false) => {
    const db = dbRef.current;
    if (!db || db.name !== dbName) throw new Error('Local scrapbook is unavailable.');
    await saveSharedRows(db, decode, entries, Boolean(coupleId), preserveTimestamps);
    if (db !== dbRef.current) return;
    await refresh(db);
    if (coupleId) request.current();
  }, [coupleId, dbName, decode, refresh]);
  const save = useCallback((id: string, data: T) => saveMany({ [id]: data }), [saveMany]);
  const retry = useCallback(() => {
    if (!dbRef.current) setAttempt((n) => n + 1);
    else request.current();
  }, []);

  useEffect(() => {
    let active = true;
    let running = false;
    let rerun = false;
    let debounce: number | undefined;
    let timer: number | undefined;
    let delay = 10_000;
    const synchronize = async () => {
      const db = dbRef.current;
      if (!active || !db) return;
      if (running) { rerun = true; return; }
      running = true;
      window.clearTimeout(timer);
      try {
        if (coupleId && supabase && navigator.onLine) {
          const run = () => syncSharedRows(db, supabase!, coupleId, prefix, decode, () => active);
          if (navigator.locks) await navigator.locks.request(dbName, run);
          else await run();
        }
        if (!active) return;
        await refresh(db);
        if (!active) return;
        setError(null);
        delay = 10_000;
        if (coupleId) timer = window.setTimeout(refreshVisible, 120_000);
      } catch {
        if (!active) return;
        setError('Could not sync yet. Changes saved here will retry automatically.');
        timer = window.setTimeout(refreshVisible, delay);
        delay = Math.min(delay * 2, 120_000);
      } finally {
        running = false;
        if (active && rerun) { rerun = false; void synchronize(); }
      }
    };
    function refreshVisible() {
      if (!document.hidden) void synchronize();
    }
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ coupleId: string; id: string | null }>).detail;
      if (!coupleId || detail?.coupleId !== coupleId) return;
      if (detail.id && (!detail.id.startsWith(prefix) || detail.id.startsWith('yn-social-presence-'))) return;
      window.clearTimeout(debounce);
      debounce = window.setTimeout(refreshVisible, 500);
    };
    request.current = synchronize;
    void openSharedRows<T>(dbName).then(async (db) => {
      if (!active) { db.close(); return; }
      dbRef.current = db;
      await refresh(db);
      if (active) void synchronize();
    }).catch(() => {
      if (!active) return;
      dbRef.current?.close();
      dbRef.current = null;
      setError('Could not open local scrapbook storage. Check available space.');
    });
    window.addEventListener('online', refreshVisible);
    window.addEventListener('yapak-shared-update', onChange);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearTimeout(debounce);
      window.removeEventListener('online', refreshVisible);
      window.removeEventListener('yapak-shared-update', onChange);
      document.removeEventListener('visibilitychange', refreshVisible);
      dbRef.current?.close();
      dbRef.current = null;
    };
  }, [dbName, attempt, coupleId, prefix, decode, refresh]);

  return { ready, rows, pending, error, save, saveMany, retry };
}
