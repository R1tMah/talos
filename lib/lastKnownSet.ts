/**
 * A set remembered in memory and in localStorage, for lists the screens need before the
 * database answers (which tabs are archived, which features are on). Every screen re-mounts
 * its hook on navigation, and starting from "unknown" showed every tab for the moment the read
 * took: a friend saw Chess blink in and out. With this, only the very first load on a device
 * waits; after that the last answer is used while the fresh one comes in.
 */
export type LastKnownSet<T extends string> = {
  get: () => ReadonlySet<T> | null;
  set: (v: ReadonlySet<T>) => void;
  subscribe: (fn: () => void) => () => void;
};

export function lastKnownSet<T extends string>(key: string): LastKnownSet<T> {
  let value: ReadonlySet<T> | null | undefined;
  const listeners = new Set<() => void>();
  return {
    get() {
      if (value === undefined) {
        try {
          const raw = JSON.parse(localStorage.getItem(key) ?? "null");
          value = Array.isArray(raw) ? new Set(raw.filter((x): x is T => typeof x === "string")) : null;
        } catch {
          value = null;
        }
      }
      return value;
    },
    set(v) {
      const same = value && value.size === v.size && [...v].every((x) => value!.has(x));
      if (same) return; // keeps the identity, so screens don't re-render for nothing
      value = new Set(v);
      try {
        localStorage.setItem(key, JSON.stringify([...v]));
      } catch {
        // private mode or full: memory still works for this visit
      }
      listeners.forEach((fn) => fn());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
