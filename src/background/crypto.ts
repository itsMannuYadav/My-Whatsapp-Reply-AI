/**
 * API-key protection at rest. The Groq key is encrypted with AES-GCM using a non-extractable
 * CryptoKey that lives in the extension's own IndexedDB. The raw key material can never be read
 * back out (not even by the extension), web pages and content scripts cannot reach the
 * extension's IndexedDB, and chrome.storage only ever holds ciphertext.
 */

const DB_NAME = 'mwra-vault';
const STORE = 'keys';
const KEY_ID = 'api-key-wrap-v1';

export interface Sealed {
  v: 1;
  iv: string;
  data: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

function idb<T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

let cached: Promise<CryptoKey> | null = null;

async function wrappingKey(): Promise<CryptoKey> {
  cached ??= (async () => {
    const db = await openDb();
    try {
      const existing = await idb<CryptoKey | undefined>(db, 'readonly', (s) => s.get(KEY_ID));
      if (existing) return existing;
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await idb(db, 'readwrite', (s) => s.put(key, KEY_ID));
      return key;
    } finally {
      db.close();
    }
  })();
  try {
    return await cached;
  } catch (err) {
    cached = null;
    throw err;
  }
}

const toB64 = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

const fromB64 = (b64: string): Uint8Array<ArrayBuffer> => {
  const s = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

export async function seal(plain: string): Promise<Sealed> {
  const key = await wrappingKey();
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  return { v: 1, iv: toB64(iv), data: toB64(data) };
}

/** Returns null if the ciphertext cannot be opened (e.g. the vault was cleared). */
export async function unseal(sealed: Sealed): Promise<string | null> {
  try {
    const key = await wrappingKey();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(sealed.iv) }, key, fromB64(sealed.data));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
