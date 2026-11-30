const DB_NAME = 'openpages_reader_cache_v1';
const DB_VERSION = 1;

const STORE_BOOK_CONTENT = 'bookContent';
const STORE_EPUB_BUFFERS = 'epubBuffers';
const STORE_ARCHIVE_FILES = 'archiveFiles';
const STORE_META = 'meta';

const MAX_BOOK_CONTENT_ENTRIES = 10;
const MAX_EPUB_BUFFER_ENTRIES = 5;
const MAX_ARCHIVE_FILE_ENTRIES = 30;
const MAX_META_ENTRIES = 40;
const METADATA_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface TimedRecord<T> {
  key: string;
  value: T;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_BOOK_CONTENT)) {
          db.createObjectStore(STORE_BOOK_CONTENT, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_EPUB_BUFFERS)) {
          db.createObjectStore(STORE_EPUB_BUFFERS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_ARCHIVE_FILES)) {
          db.createObjectStore(STORE_ARCHIVE_FILES, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

async function readRecord<T>(
  storeName: string,
  key: string,
  maxAgeMs?: number
): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => {
        const record = req.result as TimedRecord<T> | undefined;
        if (!record) {
          resolve(null);
          return;
        }
        if (maxAgeMs && Date.now() - record.updatedAt > maxAgeMs) {
          resolve(null);
          return;
        }
        resolve(record.value);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function pruneStore(db: IDBDatabase, storeName: string, maxEntries: number): Promise<void> {
  try {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => {
      const all = (req.result as TimedRecord<unknown>[]) ?? [];
      if (all.length <= maxEntries) return;
      all.sort((a, b) => a.updatedAt - b.updatedAt);
      const toDelete = all.length - maxEntries;
      for (let i = 0; i < toDelete; i++) {
        store.delete(all[i].key);
      }
    };
  } catch {
    // Ignore pruning errors
  }
}

async function writeRecord<T>(
  storeName: string,
  key: string,
  value: T,
  maxEntries: number
): Promise<void> {
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const record: TimedRecord<T> = {
        key,
        value,
        updatedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => {
        void pruneStore(db, storeName, maxEntries);
        resolve();
      };
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCachedBookContent<T>(key: string): Promise<T | null> {
  return readRecord<T>(STORE_BOOK_CONTENT, key);
}

export async function setCachedBookContent<T>(key: string, value: T): Promise<void> {
  return writeRecord(STORE_BOOK_CONTENT, key, value, MAX_BOOK_CONTENT_ENTRIES);
}

export async function getCachedEpubBuffer(key: string): Promise<ArrayBuffer | null> {
  return readRecord<ArrayBuffer>(STORE_EPUB_BUFFERS, key);
}

export async function setCachedEpubBuffer(key: string, buffer: ArrayBuffer): Promise<void> {
  // Store a clean clone so callers can safely slice/transfer
  return writeRecord(STORE_EPUB_BUFFERS, key, buffer.slice(0), MAX_EPUB_BUFFER_ENTRIES);
}

export async function getCachedArchiveFiles<T>(identifier: string): Promise<T | null> {
  return readRecord<T>(STORE_ARCHIVE_FILES, identifier, METADATA_TTL_MS);
}

export async function setCachedArchiveFiles<T>(identifier: string, files: T): Promise<void> {
  return writeRecord(STORE_ARCHIVE_FILES, identifier, files, MAX_ARCHIVE_FILE_ENTRIES);
}

export async function getCachedMeta<T>(key: string): Promise<T | null> {
  return readRecord<T>(STORE_META, key, METADATA_TTL_MS);
}

export async function setCachedMeta<T>(key: string, value: T): Promise<void> {
  return writeRecord(STORE_META, key, value, MAX_META_ENTRIES);
}
