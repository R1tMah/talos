// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extensionFolds } from "@/lib/settingsFolds/extensionFolds";

type Row = { id: string; created_at: string; last_used_at: string | null; revoked_at: string | null };
let tokens: () => { data: Row[] | null; error: unknown } = () => ({ data: [], error: null });
const client = {
  from: () => {
    const b: Record<string, unknown> = {};
    b.select = () => b;
    b.order = () => Promise.resolve(tokens());
    return b;
  },
  rpc: async () => ({ data: null, error: null }),
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
let version: string | null = null;
vi.mock("@/lib/extension/pingExtension", () => ({ pingExtension: async () => version }));
const origins = vi.hoisted((): string[] => []);
vi.mock("@/lib/extension/CONNECTABLE_ORIGINS", () => ({ CONNECTABLE_ORIGINS: origins }));
vi.mock("@/lib/flags", () => ({ FLAGS: { onboarding: false } }));
vi.mock("@/components/ui", () => ({ ScreenHeader: ({ title }: { title: string }) => createElement("h1", null, title) }));

import ExtensionSettingsPage from "@/app/settings/extension/page";

let root: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  tokens = () => ({ data: [], error: null });
  version = null;
  origins.length = 0;
});

async function render() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(createElement(ExtensionSettingsPage)));
  await act(async () => {});
  return host;
}

const folds = (host: HTMLElement) =>
  [...host.querySelectorAll("details.fold")].map((d) => ({
    title: d.querySelector(".fold-title")?.textContent,
    summary: d.querySelector(".fold-summary")?.textContent,
    open: (d as HTMLDetailsElement).open,
  }));

const reachable = () => origins.push(window.location.origin);
const row = (id: string, revoked: boolean): Row => ({ id, created_at: "2026-12-01T10:00:00Z", last_used_at: null, revoked_at: revoked ? "2026-12-02T10:00:00Z" : null });

describe("Settings > Chrome add-on folds", () => {
  it("empty and found: every section a closed fold with its summary; Connect stays out of the folds", async () => {
    reachable();
    version = "0.4.0";
    const host = await render();
    expect(folds(host)).toEqual([
      { title: "What it does", summary: "Fills in the posting you click it on; you save", open: false },
      { title: "What it doesn’t do", summary: "No background reading, no LinkedIn, never applies", open: false },
      { title: "Tokens", summary: "None yet", open: false },
      { title: "Install the add-on", summary: "Installed · version 0.4.0", open: false },
    ]);
    const connect = [...host.querySelectorAll("button")].find((b) => b.textContent === "Connect")!;
    expect(connect.closest("details")).toBeNull();
    expect(host.querySelectorAll("summary button, summary a, summary input, summary select")).toHaveLength(0);
    expect(host.textContent).not.toContain("No tokens yet");
  });

  it("filled: Tokens counts active and revoked; its rows and Create token sit inside the fold", async () => {
    reachable();
    version = "0.4.0";
    tokens = () => ({ data: [row("a", false), row("b", true)], error: null });
    const host = await render();
    const fold = [...host.querySelectorAll("details.fold")].find((d) => d.querySelector(".fold-title")?.textContent === "Tokens")!;
    expect(fold.querySelector(".fold-summary")?.textContent).toBe("1 active · 1 revoked");
    expect((fold as HTMLDetailsElement).open).toBe(false);
    const buttons = [...fold.querySelectorAll(".fold-body button")].map((b) => b.textContent);
    expect(buttons).toEqual(["Revoke", "Create token"]);
  });

  it("opens Install when this computer didn't find the add-on", async () => {
    reachable();
    const host = await render();
    expect(folds(host).find((x) => x.title === "Install the add-on")).toEqual({ title: "Install the add-on", summary: "Not found in this browser", open: true });
    expect(folds(host).find((x) => x.title === "Tokens")?.open).toBe(false);
  });

  it("opens Tokens when this address can't reach the add-on, and when tokens fail to load", async () => {
    let host = await render();
    expect(folds(host).find((x) => x.title === "Tokens")?.open).toBe(true);
    expect(folds(host).find((x) => x.title === "Install the add-on")?.open).toBe(false);
    act(() => root?.unmount());
    reachable();
    version = "0.4.0";
    tokens = () => ({ data: null, error: { message: "boom" } });
    host = await render();
    expect(folds(host).find((x) => x.title === "Tokens")).toEqual({ title: "Tokens", summary: "Couldn’t load", open: true });
  });
});

describe("extensionFolds", () => {
  const base = { rows: [] as { revoked_at: string | null }[] | null, failed: false, installed: undefined as string | null | undefined, phone: false as boolean | null, reachable: true as boolean | null };
  it("summarises tokens", () => {
    expect(extensionFolds({ ...base, rows: null }).tokens.summary).toBe("Loading…");
    expect(extensionFolds({ ...base, rows: [{ revoked_at: "x" }] }).tokens.summary).toBe("None active · 1 revoked");
    expect(extensionFolds({ ...base, rows: [{ revoked_at: null }, { revoked_at: null }] }).tokens.summary).toBe("2 active");
  });
  it("summarises install, and never opens either fold on a phone", () => {
    expect(extensionFolds({ ...base }).install.summary).toBe("Download, then load it in Chrome");
    const phone = extensionFolds({ ...base, phone: true, reachable: false, installed: null });
    expect(phone.install).toEqual({ summary: "Chrome on a computer", open: false });
    expect(phone.tokens.open).toBe(false);
  });
});
