import { openDB, type IDBPDatabase } from 'idb';
import type { CrashBreadcrumb, DomainEvent, LearnerSnapshot } from '../types';
import { createDefaultSnapshot } from '../adaptive/core';

/**
 * STORE WORKER — Single IndexedDB Writer (LAW 23 & 24)
 * - Uses navigator.locks for serialized writes
 * - Append-only idempotent event log (`events`)
 * - 5-slot CRC32-checksummed snapshot ring (`snapshots`)
 * - PII-free 30-breadcrumb crash log (`breadcrumbs`)
 * - Visibility-aware Main-Thread Silence Observer (3 missed 1.5s pings = 4.5s)
 */

const DB_NAME = 'cinderella-engine-db';
const DB_VERSION = 1;
const SNAPSHOT_RING_SIZE = 5;
const MAX_BREADCRUMBS = 30;

interface SnapshotSlot {
  slot: number;
  ts: number;
  crc32: number;
  data: LearnerSnapshot;
}

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function computeCrc32(str: string): number {
  let c = -1;
  for (let i = 0; i < str.length; i++) {
    c = (c >>> 8) ^ crcTable[(c ^ str.charCodeAt(i)) & 0xff];
  }
  return (c ^ -1) >>> 0;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
let currentSnapshot: LearnerSnapshot = createDefaultSnapshot();
let snapshotCursor = 0;
let mainThreadVisible = true;
let lastMainPing = Date.now();
let missedPings = 0;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('events')) {
          db.createObjectStore('events', { keyPath: 'eventId' });
        }
        if (!db.objectStoreNames.contains('snapshots')) {
          db.createObjectStore('snapshots', { keyPath: 'slot' });
        }
        if (!db.objectStoreNames.contains('breadcrumbs')) {
          db.createObjectStore('breadcrumbs', { autoIncrement: true });
        }
      },
    });
  }
  return dbPromise;
}

async function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && 'locks' in navigator && navigator.locks) {
    return navigator.locks.request('cinderella-idb-writer', fn);
  }
  return fn();
}

async function loadLatestVerifiedSnapshot(): Promise<LearnerSnapshot> {
  const db = await getDb();
  const slots = (await db.getAll('snapshots')) as SnapshotSlot[];
  slots.sort((a, b) => b.ts - a.ts);

  for (const s of slots) {
    try {
      const expected = computeCrc32(JSON.stringify(s.data));
      if (expected === s.crc32 && s.data && typeof s.data.kcStates === 'object') {
        currentSnapshot = s.data;
        snapshotCursor = (s.slot + 1) % SNAPSHOT_RING_SIZE;
        return currentSnapshot;
      }
    } catch {
      // Corrupt slot skipped automatically — roll back to next newest verified snapshot!
    }
  }
  currentSnapshot = createDefaultSnapshot();
  return currentSnapshot;
}

async function saveSnapshotRing(snapshot: LearnerSnapshot): Promise<void> {
  await withWriteLock(async () => {
    const db = await getDb();
    const slot = snapshotCursor % SNAPSHOT_RING_SIZE;
    snapshotCursor = (slot + 1) % SNAPSHOT_RING_SIZE;
    const record: SnapshotSlot = {
      slot,
      ts: Date.now(),
      crc32: computeCrc32(JSON.stringify(snapshot)),
      data: snapshot,
    };
    await db.put('snapshots', record);
    currentSnapshot = snapshot;
  });
}

async function appendEvent(ev: DomainEvent): Promise<void> {
  await withWriteLock(async () => {
    const db = await getDb();
    const existing = await db.get('events', ev.eventId);
    if (!existing) {
      await db.put('events', ev);
    }
  });
}

async function logBreadcrumb(crumb: CrashBreadcrumb): Promise<void> {
  await withWriteLock(async () => {
    const db = await getDb();
    await db.add('breadcrumbs', crumb);
    const keys = await db.getAllKeys('breadcrumbs');
    if (keys.length > MAX_BREADCRUMBS) {
      const toDelete = keys.slice(0, keys.length - MAX_BREADCRUMBS);
      for (const k of toDelete) {
        await db.delete('breadcrumbs', k);
      }
    }
  });
}

// Visibility-aware Main-Thread Silence Observer (LAW 24: Zero false alarms when phone locks!)
setInterval(() => {
  if (!mainThreadVisible) {
    missedPings = 0;
    lastMainPing = Date.now();
    return;
  }
  if (Date.now() - lastMainPing > 1800) {
    missedPings += 1;
    if (missedPings >= 3) {
      missedPings = 0;
      void appendEvent({
        eventId: `freeze-${Date.now()}`,
        ts: Date.now(),
        type: 'FREEZE_DETECTED',
        payload: { durationMs: Date.now() - lastMainPing },
      });
      void logBreadcrumb({
        ts: Date.now(),
        code: 'FREEZE_DETECTED',
        route: 'worker-observer',
        detail: 'Main thread silent > 4.5s while visible',
      });
    }
  } else {
    missedPings = 0;
  }
}, 1500);

self.onmessage = async (event: MessageEvent) => {
  const { id, type, payload } = event.data || {};

  try {
    if (type === 'PING') {
      lastMainPing = Date.now();
      mainThreadVisible = Boolean(payload?.visible ?? true);
      self.postMessage({ id, ok: true, type: 'PONG', ts: Date.now() });
      return;
    }

    if (type === 'INIT') {
      const snapshot = await loadLatestVerifiedSnapshot();
      self.postMessage({ id, ok: true, snapshot });
      return;
    }

    if (type === 'COMMIT') {
      const { domainEvent, snapshot } = payload as {
        domainEvent?: DomainEvent;
        snapshot: LearnerSnapshot;
      };
      if (domainEvent) await appendEvent(domainEvent);
      await saveSnapshotRing(snapshot);
      self.postMessage({ id, ok: true });
      return;
    }

    if (type === 'LOG_BREADCRUMB') {
      await logBreadcrumb(payload as CrashBreadcrumb);
      self.postMessage({ id, ok: true });
      return;
    }

    if (type === 'EXPORT_BACKUP') {
      const db = await getDb();
      const breadcrumbs = (await db.getAll('breadcrumbs')) as CrashBreadcrumb[];
      const eventsCount = await db.count('events');
      self.postMessage({
        id,
        ok: true,
        backup: {
          exportedAt: new Date().toISOString(),
          schema: 'cinderella-backup-v1',
          snapshot: currentSnapshot,
          eventsCount,
          breadcrumbs,
        },
      });
      return;
    }

    if (type === 'IMPORT_BACKUP') {
      const imported = payload?.snapshot as LearnerSnapshot | undefined;
      if (!imported || typeof imported.kcStates !== 'object') {
        throw new Error('Invalid backup structure');
      }
      await saveSnapshotRing({ ...imported, updatedAt: Date.now() });
      self.postMessage({ id, ok: true, snapshot: currentSnapshot });
      return;
    }

    if (type === 'GET_BREADCRUMBS') {
      const db = await getDb();
      const breadcrumbs = (await db.getAll('breadcrumbs')) as CrashBreadcrumb[];
      self.postMessage({ id, ok: true, breadcrumbs });
      return;
    }

    self.postMessage({ id, ok: false, error: `Unknown command: ${type}` });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'StoreWorker failure',
    });
  }
};
