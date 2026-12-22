// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { JournalEntryOverlay } from "@/components/JournalEntryOverlay";

const state = vi.hoisted(() => ({ aiOff: false, update: vi.fn(), close: vi.fn() }));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => state.aiOff }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: "writer" } } } }) },
    storage: { from: () => ({ list: async () => ({ data: [] }) }) },
  }),
}));
vi.mock("@/lib/notesData", () => ({
  notesApi: { updateJournalEntry: state.update },
}));

class DeniedRecognition {
  onerror: ((event: { error: string }) => void) | null = null;
  start() { this.onerror?.({ error: "not-allowed" }); }
  abort() {}
}

const entry = {
  id: "test-entry", kind: "personal", journal_id: null, title: null,
  logical_date: "2026-12-22", created_at: "2026-12-22T12:00:00Z", body: "Original.",
};

async function mount(existing = false) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(JournalEntryOverlay, {
    entry: existing ? entry : null, owner: false, journals: [], kind: "personal", onClose: state.close,
  })));
  return {
    host,
    button: (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === label),
    async unmount() {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  state.aiOff = false;
});

it("allows typing when dictation is unavailable or disabled in no-AI mode", async () => {
  let ui = await mount();
  expect(ui.button("Dictate")).toBeUndefined();
  expect(ui.host.querySelector("textarea")?.disabled).toBe(false);
  await ui.unmount();

  vi.stubGlobal("SpeechRecognition", DeniedRecognition);
  state.aiOff = true;
  ui = await mount();
  expect(ui.button("Dictate")).toBeUndefined();
  expect(ui.host.querySelector("textarea")?.disabled).toBe(false);
  await ui.unmount();
});

it("keeps the editor usable after microphone permission denial", async () => {
  vi.stubGlobal("SpeechRecognition", DeniedRecognition);
  const ui = await mount();
  await act(async () => ui.button("Dictate")!.click());
  expect(ui.host.querySelector('[role="status"]')?.textContent).toContain("Microphone blocked");
  expect(ui.host.querySelector("textarea")?.disabled).toBe(false);
  expect(ui.button("Done")?.disabled).toBe(false);
  await ui.unmount();
});

it("preserves edits after a failed connection and recovers on remount", async () => {
  state.update.mockResolvedValue({ status: "failed" });
  let ui = await mount(true);
  await act(async () => ui.button("Edit")!.click());
  await act(async () => ui.host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await act(async () => ui.button("Done")!.click());
  expect(state.update).toHaveBeenCalledWith(entry.id, entry.body, "", entry.logical_date, "personal", null, "markdown");
  expect(state.close).not.toHaveBeenCalled();
  expect(ui.host.querySelector('[role="status"]')?.textContent).toContain("Couldn’t save");
  await ui.unmount();

  ui = await mount(true);
  expect(ui.host.querySelector('[role="status"]')?.textContent).toContain("Draft recovered");
  expect(ui.host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true);
  await ui.unmount();
});
