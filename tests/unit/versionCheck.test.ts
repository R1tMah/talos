import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isUpdateAvailable } from "@/lib/isUpdateAvailable";
import { shouldCheckVersion } from "@/lib/shouldCheckVersion";

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${ROOT}${p}`, "utf8");

// Minimal React hook harness so VersionCheck's effects, state, and click handlers run in Node.
const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  refs: [] as { current: unknown }[],
  stateIdx: 0,
  refIdx: 0,
  cleanups: [] as (() => void)[],
  effects: [] as (() => void | (() => void))[],
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(init: T | (() => T)) => {
      const i = hooks.stateIdx++;
      if (!(i in hooks.states)) hooks.states[i] = typeof init === "function" ? (init as () => T)() : init;
      const set = (v: T | ((prev: T) => T)) => {
        hooks.states[i] = typeof v === "function" ? (v as (prev: T) => T)(hooks.states[i] as T) : v;
      };
      return [hooks.states[i] as T, set] as const;
    },
    useRef: <T,>(init: T) => {
      const i = hooks.refIdx++;
      if (!hooks.refs[i]) hooks.refs[i] = { current: init };
      return hooks.refs[i] as { current: T };
    },
    useEffect: (fn: () => void | (() => void)) => {
      hooks.effects.push(fn);
    },
  };
});

// ---- Pure helpers -------------------------------------------------------------------------------
describe("shouldCheckVersion", () => {
  const FIVE_MIN = 5 * 60 * 1000;

  it("is a no-op when commitSha is empty (local dev)", () => {
    expect(shouldCheckVersion("", "visible", null, 1_000_000)).toBe(false);
  });

  it("skips when the document is hidden", () => {
    expect(shouldCheckVersion("abc123", "hidden", null, 1_000_000)).toBe(false);
    expect(shouldCheckVersion("abc123", "prerender", null, 1_000_000)).toBe(false);
  });

  it("allows the first visible check immediately, then enforces the 5-minute throttle", () => {
    expect(shouldCheckVersion("abc123", "visible", null, 10_000)).toBe(true);
    expect(shouldCheckVersion("abc123", "visible", 10_000, 10_000 + FIVE_MIN - 1)).toBe(false);
    expect(shouldCheckVersion("abc123", "visible", 10_000, 10_000 + FIVE_MIN)).toBe(true);
  });
});

describe("isUpdateAvailable", () => {
  it("returns false for empty, missing, non-string, or matching SHAs", () => {
    expect(isUpdateAvailable("", "def456")).toBe(false);
    expect(isUpdateAvailable("abc123", "")).toBe(false);
    expect(isUpdateAvailable("abc123", "   ")).toBe(false);
    expect(isUpdateAvailable("abc123", null)).toBe(false);
    expect(isUpdateAvailable("abc123", undefined)).toBe(false);
    expect(isUpdateAvailable("abc123", 123)).toBe(false);
    expect(isUpdateAvailable("abc123", "abc123")).toBe(false);
  });

  it("returns true when the latest SHA is non-empty and differs", () => {
    expect(isUpdateAvailable("abc123", "def456")).toBe(true);
  });
});

// ---- GET /api/version & proxy.ts ----------------------------------------------------------------
describe("GET /api/version", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("forces dynamic rendering and returns VERCEL_GIT_COMMIT_SHA with no-store headers", async () => {
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "deadbeef1234");
    const mod = await import("@/app/api/version/route");
    expect(mod.dynamic).toBe("force-dynamic");
    const res = await mod.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(await res.json()).toEqual({ sha: "deadbeef1234" });
  });

  it("returns an empty sha when VERCEL_GIT_COMMIT_SHA is unset", async () => {
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "");
    const { GET } = await import("@/app/api/version/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sha: "" });
  });
});

describe("proxy.ts allowlist for /api/version", () => {
  afterEach(() => {
    vi.doUnmock("@supabase/ssr");
    vi.unstubAllEnvs();
  });

  it("allows GET /api/version without a session or Supabase refresh", async () => {
    const { proxy } = await import("@/proxy");
    const res = await proxy(new NextRequest("https://t4l0s.vercel.app/api/version"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("also allows /api/version in updateSession when signed out (no 401)", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "anon-key");
    vi.doMock("@supabase/ssr", () => ({
      createServerClient: () => ({
        auth: { getClaims: async () => ({ data: null }) },
      }),
    }));
    const { updateSession } = await import("@/utils/supabase/middleware");
    const versionRes = await updateSession(new NextRequest("https://t4l0s.vercel.app/api/version"));
    expect(versionRes.status).toBe(200);
    const otherApiRes = await updateSession(new NextRequest("https://t4l0s.vercel.app/api/chat"));
    expect(otherApiRes.status).toBe(401);
  });
});

// ---- VersionCheck component & styling -----------------------------------------------------------
describe("VersionCheck component", () => {
  let docTarget: EventTarget;
  let winTarget: EventTarget;
  let visibility: DocumentVisibilityState;
  let reloadMock: ReturnType<typeof vi.fn>;
  let fetchMock: ReturnType<typeof vi.fn>;
  let now: number;

  const resetHooks = () => {
    for (const c of hooks.cleanups) c();
    hooks.states = [];
    hooks.refs = [];
    hooks.stateIdx = 0;
    hooks.refIdx = 0;
    hooks.cleanups = [];
    hooks.effects = [];
  };

  const renderVersionCheck = async () => {
    hooks.stateIdx = 0;
    hooks.refIdx = 0;
    hooks.effects = [];
    const { VersionCheck } = await import("@/components/VersionCheck");
    const tree = VersionCheck();
    for (const eff of hooks.effects) {
      const cleanup = eff();
      if (typeof cleanup === "function") hooks.cleanups.push(cleanup);
    }
    return tree;
  };

  beforeEach(() => {
    resetHooks();
    vi.resetModules();
    now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    visibility = "visible";
    docTarget = new EventTarget();
    winTarget = new EventTarget();
    reloadMock = vi.fn();
    fetchMock = vi.fn();
    vi.stubGlobal("document", {
      get visibilityState() {
        return visibility;
      },
      addEventListener: docTarget.addEventListener.bind(docTarget),
      removeEventListener: docTarget.removeEventListener.bind(docTarget),
    });
    vi.stubGlobal("window", {
      addEventListener: winTarget.addEventListener.bind(winTarget),
      removeEventListener: winTarget.removeEventListener.bind(winTarget),
      location: { reload: reloadMock },
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    resetHooks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("does not call Vercel on staging resume when automatic requests are off", async () => {
    vi.stubEnv("NEXT_PUBLIC_ENV", "staging");
    vi.stubEnv("NEXT_PUBLIC_FLAG_AUTOMATIC_REQUESTS", undefined);
    vi.stubEnv("NEXT_PUBLIC_COMMIT_SHA", "sha-v1");
    await renderVersionCheck();
    visibility = "visible";
    docTarget.dispatchEvent(new Event("visibilitychange"));
    winTarget.dispatchEvent(new Event("pageshow"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is a complete no-op when NEXT_PUBLIC_COMMIT_SHA is empty", async () => {
    vi.stubEnv("NEXT_PUBLIC_COMMIT_SHA", "");
    const tree = await renderVersionCheck();
    expect(tree).toBeNull();
    docTarget.dispatchEvent(new Event("visibilitychange"));
    winTarget.dispatchEvent(new Event("pageshow"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("checks on visible resume & pageshow, throttles for 5 min, never auto-reloads, and supports tap-to-refresh or dismiss", async () => {
    vi.stubEnv("NEXT_PUBLIC_COMMIT_SHA", "sha-v1");
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ sha: "sha-v1" }) });

    expect(await renderVersionCheck()).toBeNull();

    // Hidden visibilitychange must not fetch.
    visibility = "hidden";
    docTarget.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();

    // Visible resume fetches /api/version with cache: "no-store".
    visibility = "visible";
    docTarget.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/version", { cache: "no-store" });
    expect(reloadMock).not.toHaveBeenCalled();

    // Subsequent pageshow within 5 minutes is throttled.
    now += 4 * 60 * 1000;
    winTarget.dispatchEvent(new Event("pageshow"));
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // After 5 minutes, pageshow fetches again and shows the non-destructive pill on a new SHA.
    now += 60 * 1000;
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ sha: "sha-v2" }) });
    winTarget.dispatchEvent(new Event("pageshow"));
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(reloadMock).not.toHaveBeenCalled();

    // Re-render reflects updateAvailable = true.
    hooks.stateIdx = 0;
    hooks.refIdx = 0;
    hooks.effects = [];
    const { VersionCheck } = await import("@/components/VersionCheck");
    const tree = VersionCheck();
    expect(tree).not.toBeNull();
    const html = renderToStaticMarkup(tree);
    expect(html).toContain("Update available — Tap to refresh");
    expect(html).toContain('class="version-banner"');
    expect(html).toContain('aria-label="Dismiss update notification"');

    // Tapping the pill triggers window.location.reload().
    const children = (tree as { props: { children: { props: { onClick: () => void } }[] } }).props.children;
    children[0].props.onClick();
    expect(reloadMock).toHaveBeenCalledTimes(1);

    // Clicking dismiss hides the banner without reloading.
    reloadMock.mockClear();
    children[1].props.onClick();
    hooks.stateIdx = 0;
    hooks.refIdx = 0;
    hooks.effects = [];
    expect(VersionCheck()).toBeNull();
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it("silently ignores network errors on resume", async () => {
    vi.stubEnv("NEXT_PUBLIC_COMMIT_SHA", "sha-v1");
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await renderVersionCheck();
    docTarget.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    await Promise.resolve();
    hooks.stateIdx = 0;
    hooks.refIdx = 0;
    hooks.effects = [];
    const { VersionCheck } = await import("@/components/VersionCheck");
    expect(VersionCheck()).toBeNull();
    expect(reloadMock).not.toHaveBeenCalled();
  });
});

describe("wiring, CSS tokens, and service worker guardrails", () => {
  it("stamps NEXT_PUBLIC_COMMIT_SHA in next.config.ts and mounts VersionCheck in app/layout.tsx", () => {
    expect(read("next.config.ts")).toContain("NEXT_PUBLIC_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA");
    const layout = read("app/layout.tsx");
    expect(layout).toContain('import { VersionCheck } from "@/components/VersionCheck"');
    expect(layout).toContain("<VersionCheck />");
  });

  it("positions .version-banner safely below --safe-t / staging strip with readable >= 14px text", () => {
    const css = read("app/globals.css");
    const block = css.slice(css.indexOf(".version-banner {"));
    expect(block).toContain("top: calc(var(--safe-t) + var(--s-2));");
    expect(block).toMatch(/z-index:\s*70;/);
    expect(block).toMatch(/font-size:\s*(0\.875rem|var\(--t-md\)|1rem);/);
    expect(block).toContain("background: var(--surface-2);");
    expect(block).toContain("color: var(--text);");
  });

  it("leaves public/sw.js cache-free with no fetch handler", () => {
    expect(read("public/sw.js")).not.toContain('addEventListener("fetch"');
  });
});
