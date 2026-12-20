import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isDoubleTap } from "@/lib/isDoubleTap";

const hooks = vi.hoisted(() => ({
  owner: true as boolean | null,
  watchOn: true as boolean | null,
  pathname: "/chat",
  refs: [] as { current: unknown }[],
  refIdx: 0,
  effects: [] as (() => void)[],
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(init: T | (() => T)) => [typeof init === "function" ? (init as () => T)() : init, () => {}] as const,
    useRef: <T,>(init: T) => {
      const i = hooks.refIdx++;
      if (!hooks.refs[i]) hooks.refs[i] = { current: init };
      return hooks.refs[i] as { current: T };
    },
    useEffect: (fn: () => void) => {
      hooks.effects.push(fn);
    },
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => hooks.pathname,
}));

vi.mock("next/link", () => ({
  default: (props: Record<string, unknown>) => createElement("a", props, props.children as ReactNode),
}));

vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => hooks.owner }));
vi.mock("@/lib/watch/useWatchOn", () => ({ useWatchOn: () => ({ on: hooks.watchOn }) }));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => false }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set<string>() }));
vi.mock("@/lib/workoutClock", () => ({ useWorkoutClock: () => ({ startedAt: null }) }));
vi.mock("@/lib/onboarding/useDesktopSetup", () => ({ useDesktopSetup: () => ({ active: false }) }));

describe("isDoubleTap", () => {
  it("triggers when the same active tab is tapped twice within 400ms", () => {
    expect(isDoubleTap({ href: "/chat", at: 1000 }, "/chat", true, 1000)).toBe(true);
    expect(isDoubleTap({ href: "/chat", at: 1000 }, "/chat", true, 1250)).toBe(true);
    expect(isDoubleTap({ href: "/chat", at: 1000 }, "/chat", true, 1400)).toBe(true);
  });

  it("does not trigger after 400ms", () => {
    expect(isDoubleTap({ href: "/chat", at: 1000 }, "/chat", true, 1401)).toBe(false);
    expect(isDoubleTap({ href: "/chat", at: 1000 }, "/chat", true, 2000)).toBe(false);
  });

  it("does not trigger when inactive, missing previous tap, or on a different tab", () => {
    expect(isDoubleTap(null, "/chat", true, 1200)).toBe(false);
    expect(isDoubleTap({ href: "/chat", at: 1000 }, "/chat", false, 1200)).toBe(false);
    expect(isDoubleTap({ href: "/chat", at: 1000 }, "/watch", true, 1200)).toBe(false);
    expect(isDoubleTap({ href: "/chat", at: 1000 }, "/watch", false, 1200)).toBe(false);
  });
});

describe("TabBar double-tap active tab refresh", () => {
  let now: number;
  let reloadMock: ReturnType<typeof vi.fn>;
  let prevPath: string;

  const renderTabBar = async () => {
    hooks.refIdx = 0;
    hooks.effects = [];
    const { TabBar } = await import("@/components/TabBar");
    const tree = TabBar() as { props: { children: { props: { href: string; onClick: (e: { preventDefault: () => void }) => void } }[] } };
    // Run path-change reset effect when pathname changes (mirrors React's [path] dependency).
    if (hooks.pathname !== prevPath) {
      prevPath = hooks.pathname;
      hooks.effects[1]?.();
    }
    return tree.props.children;
  };

  beforeEach(() => {
    hooks.owner = true;
    hooks.watchOn = true;
    hooks.pathname = "/chat";
    prevPath = "/chat";
    hooks.refs = [];
    hooks.refIdx = 0;
    hooks.effects = [];
    now = 10_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    reloadMock = vi.fn();
    vi.stubGlobal("window", { location: { reload: reloadMock } });
    vi.stubGlobal("sessionStorage", { setItem: vi.fn(), getItem: vi.fn() });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([false, null])("hides Watch when owner is %s", async (owner) => {
    hooks.owner = owner;
    expect((await renderTabBar()).map(link => link.props.href)).not.toContain("/watch");
  });

  it("hides Watch from the owner once they turn it off, and keeps it while the switch is unknown", async () => {
    hooks.watchOn = false;
    expect((await renderTabBar()).map(link => link.props.href)).not.toContain("/watch");
    hooks.watchOn = null;
    expect((await renderTabBar()).map(link => link.props.href)).toContain("/watch");
  });

  it("puts Home first, highlights it on tracker pages and keeps Chat next", async () => {
    hooks.pathname = "/tabs/weight";
    const links = await renderTabBar();
    for (const link of links) expect(link.props).toMatchObject({ prefetch: false });
    expect(links[0].props).toMatchObject({ href: "/tabs", "aria-current": "page" });
    expect(links[1].props.href).toBe("/chat");
  });

  it("reloads on double-tap of the currently active tab within 400ms and preserves single-tap behavior", async () => {
    const links = await renderTabBar();
    const chat = links.find((l) => l.props.href === "/chat")!;

    const e1 = { preventDefault: vi.fn() };
    chat.props.onClick(e1);
    expect(e1.preventDefault).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();

    now += 350;
    const e2 = { preventDefault: vi.fn() };
    chat.props.onClick(e2);
    expect(e2.preventDefault).toHaveBeenCalledTimes(1);
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it("does not reload when two taps on the active tab are more than 400ms apart", async () => {
    const links = await renderTabBar();
    const chat = links.find((l) => l.props.href === "/chat")!;

    chat.props.onClick({ preventDefault: vi.fn() });
    now += 450;
    const e2 = { preventDefault: vi.fn() };
    chat.props.onClick(e2);
    expect(e2.preventDefault).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();

    // Tapping once more within 400ms of the second tap now triggers reload.
    now += 200;
    chat.props.onClick({ preventDefault: vi.fn() });
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it("resets the tap timer when switching to a different tab and never reloads", async () => {
    let links = await renderTabBar();
    const chat = links.find((l) => l.props.href === "/chat")!;
    const watch = links.find((l) => l.props.href === "/watch")!;

    // First tap on active Chat, then switch to Watch within 400ms.
    chat.props.onClick({ preventDefault: vi.fn() });
    now += 100;
    const switchEvt = { preventDefault: vi.fn() };
    watch.props.onClick(switchEvt);
    expect(switchEvt.preventDefault).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();

    // Route updates to /watch; tapping Watch immediately (within 400ms of the switch) is only tap 1.
    hooks.pathname = "/watch";
    links = await renderTabBar();
    now += 100;
    const watchAfterSwitch = links.find((l) => l.props.href === "/watch")!;
    watchAfterSwitch.props.onClick({ preventDefault: vi.fn() });
    expect(reloadMock).not.toHaveBeenCalled();

    // Tapping Watch a second time while active reloads.
    now += 200;
    watchAfterSwitch.props.onClick({ preventDefault: vi.fn() });
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });
});
