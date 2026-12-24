// Users turn their own AI off and on (Settings > AI, set_my_ai). Settings lists it for everyone
// but the owner, whose AI never goes off; the switch says what it did and offers Undo, then Redo,
// each a fresh set_my_ai call; the device's remembered answer follows. The SQL side (only the
// caller's row, logged, the owner refused) is scripts/check-self-ai-switch.mjs.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToastMsg } from "@/lib/undo";

const state = vi.hoisted(() => ({
  owner: null as boolean | null,
  aiOff: false as boolean | null,
  calls: [] as { fn: string; args: unknown }[],
  reply: { data: { status: "saved" }, error: null } as { data: unknown; error: unknown },
  toasts: [] as ToastMsg[],
}));

vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => state.aiOff }));
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set(), failed: false, reload: () => {} }) }));
vi.mock("@/lib/feedback/useFeedbackUnread", () => ({ useFeedbackUnread: () => 0 }));
vi.mock("@/lib/settingsData", () => ({
  useSettings: () => ({
    data: { targets: { calories: 2200, protein: 180 }, restSeconds: 90, savedMeals: 0, chessUsername: null, eodFromHour: 22 },
    failed: false,
    reload: async () => {},
  }),
}));
vi.mock("@/lib/undo", () => ({ showToast: (t: ToastMsg) => state.toasts.push(t), dataChanged: () => {}, useDataChanged: () => {} }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string, args: unknown) => (state.calls.push({ fn, args }), state.reply),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
    auth: { getClaims: async () => ({ data: null }) },
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/settings" }));

const { default: SettingsPage } = await import("@/app/settings/page");
const { default: AiSettingsPage } = await import("@/app/settings/ai/page");
const { OwnerAdvancedSettingsRows } = await import("@/components/OwnerAdvancedSettingsRows");
const { switchMyAi } = await import("@/lib/ai/switchMyAi");
const { aiOffStore } = await import("@/lib/ai/aiOffStore");

const render = (c: () => unknown) => renderToStaticMarkup(createElement(c as never));

beforeEach(() => {
  state.calls = [];
  state.toasts = [];
  state.reply = { data: { status: "saved" }, error: null };
});

describe("Settings > AI", () => {
  it("is listed for a non-owner, with whether it's on", () => {
    state.owner = false;
    state.aiOff = false;
    expect(render(SettingsPage)).toMatch(/href="\/settings\/ai"[\s\S]*?AI[\s\S]*?On/);
    state.aiOff = true;
    expect(render(SettingsPage)).toMatch(/href="\/settings\/ai"[\s\S]*?Off/);
  });

  it("isn't listed for the owner, and its page has no switch for them", () => {
    state.owner = true;
    expect(render(SettingsPage)).not.toContain('href="/settings/ai"');
    // The owner's app rows are under Advanced.
    expect(renderToStaticMarkup(createElement(OwnerAdvancedSettingsRows, { data: null }))).not.toContain('href="/settings/ai"');
    const page = render(AiSettingsPage);
    expect(page).not.toContain('role="switch"');
    expect(page).toContain("Your own AI always stays on");
  });

  it("says what turning it off changes, and that it can come back on", () => {
    state.owner = false;
    state.aiOff = false;
    const on = render(AiSettingsPage);
    expect(on).toContain('aria-checked="true"');
    for (const words of ["nothing you write goes to an AI model", "Quick log", "Claude connector", "label scan", "Inbox updates", "back on"]) {
      expect(on).toContain(words);
    }
    state.aiOff = true;
    const off = render(AiSettingsPage);
    expect(off).toContain('aria-checked="false"');
    expect(off).toContain("AI is off.");
  });
});

describe("switchMyAi", () => {
  it("turns it off through set_my_ai, then Undo turns it back on and Redo off again", async () => {
    expect(await switchMyAi(false)).toBe(true);
    expect(state.calls).toEqual([{ fn: "set_my_ai", args: { p_on: false } }]);
    expect(aiOffStore.get()).toBe(true);
    expect(state.toasts[0]).toMatchObject({ text: "AI off", action: { label: "Undo" } });

    state.toasts[0].action!.run();
    await vi.waitFor(() => expect(state.toasts).toHaveLength(2));
    expect(state.calls[1]).toEqual({ fn: "set_my_ai", args: { p_on: true } });
    expect(aiOffStore.get()).toBe(false);
    expect(state.toasts[1]).toMatchObject({ text: "Undid: AI on", action: { label: "Redo" } });

    state.toasts[1].action!.run();
    await vi.waitFor(() => expect(state.toasts).toHaveLength(3));
    expect(state.calls[2]).toEqual({ fn: "set_my_ai", args: { p_on: false } });
    expect(state.toasts[2]).toMatchObject({ text: "Redid: AI off", action: { label: "Undo" } });
  });

  it("counts already-so as done", async () => {
    state.reply = { data: { status: "unchanged" }, error: null };
    expect(await switchMyAi(true)).toBe(true);
    expect(aiOffStore.get()).toBe(false);
  });

  it("says so and leaves the remembered answer when it fails or is refused", async () => {
    aiOffStore.set(false);
    for (const reply of [{ data: null, error: { message: "down" } }, { data: { status: "refused" }, error: null }]) {
      state.reply = reply;
      state.toasts = [];
      expect(await switchMyAi(false)).toBe(false);
      expect(aiOffStore.get()).toBe(false);
      expect(state.toasts).toEqual([{ text: "Couldn't turn AI off. Try again.", tone: "error" }]);
    }
  });
});
