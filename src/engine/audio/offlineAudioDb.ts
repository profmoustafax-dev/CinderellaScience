import { apiHeaders, apiUrl } from '../../lib/apiConfig';

const DB_NAME = 'cinderella-offline-audio-science-v1';
const STORE_NAME = 'clips';

export interface OfflineAudioItem {
  key: string;
  label: string;
  staticUrl?: string;
  ttsText?: string;
  ttsMode?: 'ar-EG' | 'en-US';
}

export interface OfflineDownloadProgress {
  done: number;
  total: number;
  failed: number;
  currentLabel: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error('Failed to open IndexedDB'));
      };
    });
  }
  return dbPromise;
}

export async function requestPersistentStorage(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      await navigator.storage.persist();
    }
  } catch {
    // Ignore on browsers without persist()
  }
}

export async function getOfflineClip(key: string): Promise<Blob | null> {
  if (!key) return null;
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const rec = req.result as { blob?: Blob } | undefined;
        resolve(rec?.blob && rec.blob.size > 512 ? rec.blob : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function putOfflineClip(key: string, blob: Blob): Promise<void> {
  if (!key || !blob || blob.size <= 512) return;
  try {
    await requestPersistentStorage();
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        key,
        blob,
        contentType: blob.type || 'audio/mp4',
        savedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB put failed'));
    });
  } catch {
    // Best-effort offline cache
  }
}

export async function listOfflineClipKeys(): Promise<string[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve((req.result ?? []).map(String));
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function clearOfflineClips(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

async function fetchSingleAudioBlob(item: OfflineAudioItem, signal?: AbortSignal): Promise<Blob | null> {
  if (item.staticUrl) {
    try {
      const res = await fetch(item.staticUrl, { signal });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (
        res.ok &&
        !ct.includes('text/html') &&
        !ct.includes('application/json') &&
        (ct.startsWith('audio/') || ct.includes('mp4') || ct.includes('mpeg') || ct.includes('octet-stream'))
      ) {
        const b = await res.blob();
        if (b.size > 4096) return b;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  if (item.ttsText && item.ttsText.trim()) {
    const ac = new AbortController();
    const timer = window.setTimeout(() => ac.abort(), 90000);
    const onOuterAbort = () => ac.abort();
    signal?.addEventListener('abort', onOuterAbort, { once: true });
    try {
      const res = await fetch(apiUrl('/api/tts'), {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({
          text: item.ttsText.trim(),
          mode: item.ttsMode || 'ar-EG',
        }),
        signal: ac.signal,
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.startsWith('audio/') && !ct.includes('text/html')) {
        const b = await res.blob();
        if (b.size > 512) return b;
      }
    } finally {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onOuterAbort);
    }
  }

  return null;
}

export async function downloadOfflineAudioPack(
  items: OfflineAudioItem[],
  onProgress?: (p: OfflineDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<OfflineDownloadProgress> {
  await requestPersistentStorage();
  const existing = new Set(await listOfflineClipKeys());
  let done = 0;
  let failed = 0;
  const total = items.length;

  const pending: OfflineAudioItem[] = [];
  for (const item of items) {
    if (existing.has(item.key)) {
      done += 1;
    } else {
      pending.push(item);
    }
  }

  onProgress?.({ done, total, failed, currentLabel: pending[0]?.label ?? '' });

  for (const item of pending) {
    if (signal?.aborted) break;
    onProgress?.({ done, total, failed, currentLabel: item.label });
    try {
      const blob = await fetchSingleAudioBlob(item, signal);
      if (blob) {
        await putOfflineClip(item.key, blob);
        done += 1;
      } else {
        failed += 1;
      }
    } catch {
      if (signal?.aborted) break;
      failed += 1;
    }
    onProgress?.({ done, total, failed, currentLabel: item.label });
  }

  return { done, total, failed, currentLabel: '' };
}
