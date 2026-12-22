// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { useJournalDraft } from "@/lib/useJournalDraft";

const auth = vi.hoisted(() => ({ user: "writer" }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: auth.user } } } }) },
  }),
}));

const draft = { title: "Night", body: "  Exact words.  ", date: "2026-12-21", destination: "personal", formatted: true };
let api: ReturnType<typeof useJournalDraft>;
const restored = vi.fn();

function Probe() {
  api = useJournalDraft("personal", restored);
  return null;
}

async function mount() {
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
  return async () => act(async () => root.unmount());
}

afterEach(() => {
  localStorage.clear();
  restored.mockReset();
  auth.user = "writer";
});

it("recovers a verbatim draft after remount, scopes it to the writer, and clears it on save", async () => {
  let unmount = await mount();
  await act(async () => api.write(draft));
  expect(api.status).toBe("Draft saved on this device");
  const navigation = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(navigation);
  expect(navigation.defaultPrevented).toBe(true);
  await unmount();

  auth.user = "other";
  unmount = await mount();
  expect(restored).not.toHaveBeenCalled();
  await unmount();

  auth.user = "writer";
  unmount = await mount();
  expect(restored).toHaveBeenCalledWith(expect.objectContaining(draft));
  await act(async () => api.clear());
  await unmount();

  restored.mockClear();
  unmount = await mount();
  expect(restored).not.toHaveBeenCalled();
  await unmount();
});
