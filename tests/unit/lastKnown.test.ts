// The dashboard draws its last known numbers at once (lib/lastKnown.ts). What's remembered has to
// be the user's own, current shape and recent, survive a broken or blocked localStorage, go away
// on sign-out, and never let an older read replace a newer answer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearUserStorage } from "@/lib/account/clearUserStorage";
import { lastKnown } from "@/lib/lastKnown";

function fakeStorage() {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    keys: () => [...m.keys()].sort(),
  };
}

let storage: ReturnType<typeof fakeStorage>;
// Each test uses its own keys: stores are shared per key for the page's life, like on a device.
let n = 0;
const key = () => `talos.test.${++n}`;

beforeEach(() => {
  storage = fakeStorage();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("document", { documentElement: { classList: { remove: () => {} } } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A store for `k` as a new page load would make it: nothing in memory, only what localStorage has. */
async function reloaded<T>(k: string, opts: { version: number; maxAgeMs?: number }) {
  vi.resetModules();
  const { lastKnown: fresh } = await import("@/lib/lastKnown");
  return fresh<T>(k, opts);
}

describe("lastKnown", () => {
  it("remembers an answer across page loads", async () => {
    const k = key();
    lastKnown<{ a: number }>(k, { version: 1 }).set({ a: 1 });
    expect((await reloaded<{ a: number }>(k, { version: 1 })).get()).toEqual({ a: 1 });
  });

  it("is nothing before any answer", () => {
    expect(lastKnown(key(), { version: 1 }).get()).toBeNull();
  });

  it("ignores an entry from another version", async () => {
    const k = key();
    lastKnown(k, { version: 1 }).set({ a: 1 });
    expect((await reloaded(k, { version: 2 })).get()).toBeNull();
  });

  it("ignores an entry older than maxAgeMs", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-20T08:00:00Z") });
    const k = key();
    lastKnown(k, { version: 1 }).set({ a: 1 });
    vi.setSystemTime(new Date("2026-12-21T07:59:00Z"));
    expect((await reloaded(k, { version: 1 })).get()).toEqual({ a: 1 });
    vi.setSystemTime(new Date("2026-12-21T08:00:01Z"));
    expect((await reloaded(k, { version: 1 })).get()).toBeNull();
  });

  it("ignores a corrupt entry without throwing", async () => {
    const k = key();
    for (const raw of ["{not json", "[1,2]", '"text"', '{"v":1,"at":"yesterday","data":{}}', '{"v":1,"at":0}']) {
      storage.setItem(k, raw);
      const s = await reloaded(k, { version: 1 });
      expect(() => s.get()).not.toThrow();
      expect(s.get()).toBeNull();
    }
  });

  it("keeps working in memory when localStorage throws", () => {
    const boom = () => {
      throw new Error("SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: boom, setItem: boom, removeItem: boom });
    const s = lastKnown<number[]>(key(), { version: 1 });
    expect(s.get()).toBeNull();
    expect(() => s.set([1])).not.toThrow();
    expect(s.get()).toEqual([1]);
  });

  it("doesn't store an entry over ~200 KB, and drops the older one it would have replaced", async () => {
    const k = key();
    const s = lastKnown<string>(k, { version: 1 });
    s.set("small");
    s.set("x".repeat(250_000));
    expect(storage.getItem(k)).toBeNull();
    expect(s.get()).toHaveLength(250_000);
    expect((await reloaded(k, { version: 1 })).get()).toBeNull();
  });

  it("refuses a key outside talos.*, and sign-out (clearUserStorage) removes one inside it", () => {
    expect(() => lastKnown("dashboard", { version: 1 })).toThrow();
    const k = key();
    lastKnown(k, { version: 1 }).set({ a: 1 });
    expect(storage.getItem(k)).not.toBeNull();
    clearUserStorage();
    expect(storage.getItem(k)).toBeNull();
  });

  it("keeps the same object for the same answer, so screens don't re-render", () => {
    const s = lastKnown<{ a: number }>(key(), { version: 1 });
    const seen = vi.fn();
    s.subscribe(seen);
    s.set({ a: 1 });
    const first = s.get();
    s.set({ a: 1 });
    expect(s.get()).toBe(first);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("a slow read begun first can't replace a later read's answer", () => {
    const s = lastKnown<string>(key(), { version: 1 });
    const slow = s.begin();
    const quick = s.begin();
    expect(quick.answer("new")).toBe(true);
    expect(slow.answer("old")).toBe(false);
    expect(slow.fail()).toBe(false);
    expect(s.get()).toBe("new");
  });

  it("a read in flight when a write sets the value can't replace it", () => {
    const s = lastKnown<string>(key(), { version: 1 });
    const before = s.begin();
    s.set("saved");
    expect(before.answer("stale")).toBe(false);
    const after = s.begin();
    expect(after.answer("reread")).toBe(true);
    expect(s.get()).toBe("reread");
  });

  it("a later read's failure leaves the older read's answer to land over the cache", () => {
    const s = lastKnown<string>(key(), { version: 1 });
    s.set("cached");
    const first = s.begin();
    const second = s.begin();
    expect(second.fail()).toBe(true);
    expect(first.answer("fresh")).toBe(true);
    expect(s.get()).toBe("fresh");
  });

  it("a null key remembers nothing past its own store", () => {
    const s = lastKnown<number>(null, { version: 1 });
    s.set(1);
    expect(s.get()).toBe(1);
    expect(storage.keys()).toEqual([]);
    expect(lastKnown<number>(null, { version: 1 }).get()).toBeNull();
  });
});
