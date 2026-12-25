import type { CloudSessionState } from './cloudSync';
import { useSharedRows } from './sharedRows';
import { getLocalTodayIso, uid } from '../utils/imageUtils';
import { parseStrictIsoDate } from '../utils/phProvincesTracker';

export interface Wish {
  kind: 'wish';
  id: string;
  updatedAt: string;
  title: string;
  createdOn: string;
  completedOn: string | null;
}

export interface Letter {
  kind: 'letter';
  id: string;
  updatedAt: string;
  subject: string;
  body: string;
  signature: string;
  createdOn: string;
  openOn: string | null;
}

type Keepsake = Wish | Letter;
type Row = Keepsake | { kind: 'removed'; id: string; updatedAt: string };

function validText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit && value.trim().length > 0;
}

// Treat both cloud and backup contents as untrusted. Only keep recognized fields.
function decode(id: string, value: unknown): Row | null {
  if (!/^(wish|letter)-[\w-]{1,90}$/.test(id) || !value || typeof value !== 'object') return null;
  const row = value as Partial<Row>;
  const { updatedAt } = row;
  if (row.id !== id || typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt)) ||
      new Date(updatedAt).toISOString() !== updatedAt) return null;
  if (row.kind === 'removed') return { kind: 'removed', id, updatedAt };
  if (row.kind !== 'wish' && row.kind !== 'letter') return null;
  const createdOn = parseStrictIsoDate(row.createdOn);
  if (!createdOn) return null;
  if (row.kind === 'wish') {
    if (!id.startsWith('wish-') || !validText(row.title, 150)) return null;
    const completedOn = parseStrictIsoDate(row.completedOn);
    if (row.completedOn !== null && !completedOn) return null;
    return { kind: 'wish', id, updatedAt, title: row.title.trim(), createdOn, completedOn };
  }
  if (row.kind !== 'letter' || !id.startsWith('letter-') || !validText(row.subject, 100) || !validText(row.body, 5000) ||
      typeof row.signature !== 'string' || row.signature.length > 60) return null;
  const openOn = parseStrictIsoDate(row.openOn);
  if (row.openOn !== null && (!openOn || openOn <= createdOn)) return null;
  return {
    kind: 'letter', id, updatedAt, subject: row.subject.trim(), body: row.body.trim(),
    signature: row.signature.trim(), createdOn, openOn,
  };
}

export function validateKeepsakes(data: unknown): Keepsake[] {
  if (data === undefined) return []; // Backups made before keepsakes existed
  if (!Array.isArray(data)) throw new Error('Invalid keepsakes in backup.');
  const ids = new Set<string>();
  return data.map((item) => {
    const row = typeof item?.id === 'string' ? decode(item.id, item) : null;
    if (!row || row.kind === 'removed' || ids.has(row.id)) {
      throw new Error('Check the letters and wishes in this backup. Some entries are invalid or duplicated.');
    }
    ids.add(row.id);
    return row;
  });
}

export function useKeepsakes(session: CloudSessionState) {
  const { rows, ready, pending, error, retry, save, saveMany } = useSharedRows(session, 'yn-extra-', decode);
  const entries = Object.values(rows).filter((row): row is Keepsake => row.kind !== 'removed');
  const ensureLoaded = () => {
    if (!ready) throw new Error('Please wait for your letters and wishes to load.');
  };
  return {
    ready, pending, error, retry,
    shared: Boolean(session.coupleId && session.user),
    draftKey: 'yapak-letter-draft-' + (session.user?.id ?? 'device') + '/' + (session.coupleId ?? 'local'),
    wishes: entries.filter((row) => row.kind === 'wish'),
    letters: entries.filter((row) => row.kind === 'letter'),
    exportData() {
      ensureLoaded();
      return entries;
    },
    async importData(data: unknown) {
      const incoming = validateKeepsakes(data);
      if (!incoming.length) return;
      ensureLoaded();
      // An old backup should not undo progress already made on a shared wish.
      const additions: Record<string, Row> = {};
      for (const item of incoming) {
        if (!rows[item.id] || rows[item.id].kind === 'removed') additions[item.id] = item;
      }
      if (Object.keys(additions).length) await saveMany(additions);
    },
    addWish(title: string) {
      const id = uid('wish');
      return save(id, {
        kind: 'wish', id, title: title.trim(), updatedAt: new Date().toISOString(),
        createdOn: getLocalTodayIso(), completedOn: null,
      });
    },
    toggleWish(wish: Wish) {
      return save(wish.id, {
        ...wish, updatedAt: new Date().toISOString(), completedOn: wish.completedOn ? null : getLocalTodayIso(),
      });
    },
    addLetter(subject: string, body: string, signature: string, openOn: string | null) {
      const id = uid('letter');
      const letter = decode(id, {
        kind: 'letter', id, updatedAt: new Date().toISOString(), subject, body, signature, openOn,
        createdOn: getLocalTodayIso(),
      });
      if (!letter) return Promise.reject(new Error('Check your letter and choose a future date for a capsule.'));
      return save(id, letter);
    },
    remove(id: string) {
      return save(id, { kind: 'removed', id, updatedAt: new Date().toISOString() });
    },
  };
}

export type KeepsakesState = ReturnType<typeof useKeepsakes>;
