/**
 * Whether this user's AI is off, remembered on the device so screens don't blink between Chat
 * and Quick log while the fresh read lands. null before any read has succeeded here.
 */
const KEY = "talos.aiOff";
let value: boolean | null | undefined;
const listeners = new Set<() => void>();

export const aiOffStore = {
  get(): boolean | null {
    if (value === undefined) {
      try {
        const raw = localStorage.getItem(KEY);
        value = raw === "1" ? true : raw === "0" ? false : null;
      } catch {
        value = null;
      }
    }
    return value;
  },
  set(v: boolean) {
    if (value === v) return;
    value = v;
    try {
      localStorage.setItem(KEY, v ? "1" : "0");
    } catch {
      // private mode or full: memory still works for this visit
    }
    listeners.forEach((fn) => fn());
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
