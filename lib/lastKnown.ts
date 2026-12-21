/**
 * A value remembered in memory and in localStorage, so a screen draws the last answer while the
 * fresh read comes in (Home's dashboard draws at once instead of waiting on a dozen reads).
 * The stored entry is `{ v, at, data }`: one from another version (a shape change after a deploy)
 * or older than `maxAgeMs` counts as nothing remembered.
 *
 * Reads go through `begin()`, so only the latest one lands: a slow read that started before a
 * write can't replace what the write's re-read answered. `set` is for a write that already knows
 * the new value; it outranks every read still in flight.
 *
 * Keys start with `talos.`, so clearUserStorage forgets them on sign-out and on an account
 * change. A null key remembers nothing past this one store: for callers whose writes build on
 * the value and must never start from an old one.
 */
export type LastKnown<T> = {
  get: () => T | null;
  set: (v: T) => void;
  subscribe: (fn: () => void) => () => void;
  /**
   * One read. `answer` stores its value, unless a read begun later has already answered (then it
   * says false and does nothing). `fail` says whether no later read has answered, so the failure
   * is the latest news. A failure doesn't outrank an older read's answer, which still beats the cache.
   */
  begin: () => { answer: (v: T) => boolean; fail: () => boolean };
};

const stores = new Map<string, LastKnown<unknown>>();

export function lastKnown<T>(key: string | null, { version, maxAgeMs = 24 * 60 * 60 * 1000 }: { version: number; maxAgeMs?: number }): LastKnown<T> {
  if (key !== null && !key.startsWith("talos.")) throw new Error(`lastKnown key "${key}" must start with "talos." so sign-out clears it`);
  const existing = key === null ? undefined : stores.get(key);
  if (existing) return existing as LastKnown<T>;

  let value: T | null | undefined;
  let json: string | null = null;
  let started = 0;
  let landed = 0;
  const listeners = new Set<() => void>();

  const load = (): T | null => {
    if (key === null) return null;
    try {
      const e = JSON.parse(localStorage.getItem(key) ?? "null");
      if (!e || e.v !== version || typeof e.at !== "number" || !(Date.now() - e.at < maxAgeMs) || e.data == null) return null;
      json = JSON.stringify(e.data);
      return e.data as T;
    } catch {
      return null;
    }
  };

  const put = (v: T) => {
    const next = JSON.stringify(v);
    const same = next === json;
    if (key !== null) {
      try {
        // Over ~200 KB isn't worth a synchronous parse on every visit; drop any older entry so it can't come back.
        if (next.length > 200_000) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify({ v: version, at: Date.now(), data: v }));
      } catch {
        // private mode or full: memory still works for this visit
      }
    }
    if (same && value !== undefined) return; // keeps the identity, so screens don't re-render for nothing
    value = v;
    json = next;
    listeners.forEach((fn) => fn());
  };

  const store: LastKnown<T> = {
    get() {
      if (value === undefined) value = load();
      return value;
    },
    set(v) {
      landed = ++started;
      put(v);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    begin() {
      const id = ++started;
      return {
        answer(v) {
          if (id < landed) return false;
          landed = id;
          put(v);
          return true;
        },
        fail: () => id >= landed,
      };
    },
  };
  if (key !== null) stores.set(key, store as LastKnown<unknown>);
  return store;
}
