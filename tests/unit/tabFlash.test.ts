import { beforeEach, describe, expect, it } from "vitest";
import { lastKnownSet } from "@/lib/lastKnownSet";
import { afterSignIn } from "@/lib/onboarding/afterSignIn";

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  globalThis.localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  } as Storage;
});

describe("lastKnownSet", () => {
  it("starts from what the last visit saved, so a hidden tab never shows first", () => {
    lastKnownSet<string>("k").set(new Set(["chess"]));
    expect(lastKnownSet<string>("k").get()).toEqual(new Set(["chess"]));
  });
  it("is null on a device that never read it", () => {
    expect(lastKnownSet<string>("k").get()).toBeNull();
  });
  it("keeps the same set, and tells no one, when the answer didn't change", () => {
    const s = lastKnownSet<string>("k");
    s.set(new Set(["a", "b"]));
    const first = s.get();
    let calls = 0;
    s.subscribe(() => calls++);
    s.set(new Set(["b", "a"]));
    expect(s.get()).toBe(first);
    expect(calls).toBe(0);
    s.set(new Set(["a"]));
    expect(calls).toBe(1);
  });
  it("treats unreadable storage as never read", () => {
    mem.set("k", "{not json");
    expect(lastKnownSet<string>("k").get()).toBeNull();
  });
});

describe("afterSignIn", () => {
  it("goes straight to setup when it isn't done", async () => {
    expect(await afterSignIn("/", async () => ({ step: "season", path: null }))).toBe("/onboarding");
  });
  it("goes to next when setup is done", async () => {
    expect(await afterSignIn("/", async () => ({ step: "done", path: null }))).toBe("/");
  });
  it("goes to next when the state can't be read", async () => {
    expect(await afterSignIn("/watch", async () => { throw new Error("offline"); })).toBe("/watch");
  });
});
