// A browser shared by two accounts: what one left in localStorage (the day's chat, resume drafts)
// must be gone before the other sees it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearUserStorage } from "@/lib/account/clearUserStorage";
import { STORAGE_OWNER_KEY, storageOwnerChanged } from "@/lib/account/storageOwnerChanged";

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

let store: ReturnType<typeof fakeStorage>;
beforeEach(() => {
  store = fakeStorage();
  vi.stubGlobal("localStorage", store);
  vi.stubGlobal("document", { documentElement: { classList: { remove: () => {} } } });
  for (const k of ["talos.chat.v3", "talos.resumeDraft:abc", "talos.archivedTabs", "talos.theme", "talos.textSize", "other.app"]) store.setItem(k, "x");
});

describe("clearUserStorage", () => {
  it("removes every talos.* key except device settings (theme and textSize), and leaves other apps' keys", () => {
    clearUserStorage();
    expect(store.keys()).toEqual(["other.app", "talos.textSize", "talos.theme"]);
  });
});

describe("storageOwnerChanged", () => {
  it("a browser with no owner yet adopts the user and keeps their data", () => {
    expect(storageOwnerChanged("user-a")).toBe(false);
    expect(store.getItem("talos.chat.v3")).toBe("x");
    expect(store.getItem(STORAGE_OWNER_KEY)).toBe("user-a");
  });

  it("the same user again changes nothing", () => {
    storageOwnerChanged("user-a");
    expect(storageOwnerChanged("user-a")).toBe(false);
    expect(store.getItem("talos.chat.v3")).toBe("x");
  });

  it("another user clears the last one's data and takes over", () => {
    storageOwnerChanged("user-a");
    expect(storageOwnerChanged("user-b")).toBe(true);
    expect(store.getItem("talos.chat.v3")).toBeNull();
    expect(store.getItem("talos.resumeDraft:abc")).toBeNull();
    expect(store.getItem("talos.theme")).toBe("x");
    expect(store.getItem(STORAGE_OWNER_KEY)).toBe("user-b");
  });
});
