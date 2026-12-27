import { createClient } from "@/utils/supabase/client";
import { keyStore } from "./keyStore";
import type { KeyringSnapshot } from "./KeyringSnapshot";
import { loadKeyRecord } from "./loadKeyRecord";
import type { KeyRecord } from "./KeyRecord";
import type { PrivateKeys } from "./PrivateKeys";

let current: Promise<KeyringSnapshot> | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

async function load(): Promise<KeyringSnapshot> {
  try {
    return await read();
  } catch {
    return { userId: null, record: null, keys: null, failed: true };
  }
}

async function read(): Promise<KeyringSnapshot> {
  const db = createClient();
  const userId = (await db.auth.getSession()).data.session?.user.id ?? null;
  if (!userId) return { userId: null, record: null, keys: null, failed: false };
  const [record, keys] = await Promise.all([
    loadKeyRecord(db).then((r) => ({ r, failed: false }), () => ({ r: null, failed: true })),
    keyStore.get(userId),
  ]);
  return { userId, record: record.r, keys: record.r || record.failed ? keys : null, failed: record.failed };
}

/**
 * The device's one copy of the account's private-journal state, shared by every reader and
 * writer (notesData, seasonsData, the loaders, exports) and the provider, read once per page.
 */
export const privateKeyring = {
  async get(): Promise<KeyringSnapshot> {
    const pending = (current ??= load());
    const s = await pending;
    // Read before signing in (the login page): ask again next time rather than stay signed out.
    if (!s.userId && current === pending) current = null;
    return s;
  },
  reload(): Promise<KeyringSnapshot> {
    current = load();
    current.then(changed, changed);
    return current;
  },
  /** After unlocking or turning it on: kept in memory and IndexedDB until sign out. */
  async unlocked(record: KeyRecord, keys: PrivateKeys): Promise<void> {
    const s = await privateKeyring.get();
    if (!s.userId) throw new Error("private journals: signed out");
    await keyStore.put(s.userId, keys).catch(() => {});
    current = Promise.resolve({ ...s, record, keys, failed: false });
    changed();
  },
  async setRecord(record: KeyRecord): Promise<void> {
    const s = await privateKeyring.get();
    current = Promise.resolve({ ...s, record });
    changed();
  },
  /** Sign out: this device forgets the keys. */
  async forget(): Promise<void> {
    current = null;
    await keyStore.clear();
    changed();
  },
  subscribe(f: () => void): () => void {
    listeners.add(f);
    return () => listeners.delete(f);
  },
};
