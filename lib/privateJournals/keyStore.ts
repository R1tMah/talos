import type { PrivateKeys } from "./PrivateKeys";

const DB = "talos-private-journals";
const STORE = "keys";

function open(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === "undefined") return null;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = f(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/**
 * Where an unlocked device keeps its keys: IndexedDB, which stores a CryptoKey as itself, so a
 * non-extractable key stays non-extractable (no script can read its bytes, only use it). Keyed by
 * user id, so an account never picks up another's keys. Cleared on sign out.
 */
export const keyStore = {
  get: async (userId: string): Promise<PrivateKeys | null> =>
    ((await run("readonly", (s) => s.get(userId)).catch(() => null)) as PrivateKeys | undefined | null) ?? null,
  put: async (userId: string, keys: PrivateKeys): Promise<void> => {
    await run("readwrite", (s) => s.put(keys, userId));
  },
  clear: (): Promise<void> =>
    new Promise((resolve) => {
      if (typeof indexedDB === "undefined") return resolve();
      const req = indexedDB.deleteDatabase(DB);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    }),
};
