// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";

type Call = [string, Record<string, unknown>];
let replies: Record<string, { data: unknown; error: unknown }> = {};
const rpc = vi.fn(async (fn: string, _args: Record<string, unknown>) => replies[fn] ?? { data: null, error: { code: "x" } });
// Like supabase-js, rpc needs its client as `this`: an unbound call throws, as it did in the browser.
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    marker: true,
    rpc(this: { marker?: boolean } | undefined, fn: string, args: Record<string, unknown>) {
      if (!this?.marker) throw new TypeError("Cannot read properties of undefined (reading 'rest')");
      return rpc(fn, args);
    },
  }),
}));

const { nextActionApi } = await import("@/lib/recruiting/nextActionApi");
const { onToast } = await import("@/lib/undo");

afterEach(() => {
  rpc.mockClear();
  replies = {};
});

it("set adds a reminder, links it to the job, and one Undo takes back the link then the reminder", async () => {
  replies = {
    add_reminder: { data: { status: "saved", row: { id: "rem1" }, action_id: "addAct" }, error: null },
    extension_link_job: { data: "linkAct", error: null },
    undo_actions: { data: { status: "done", kind: "undo", action: null, redo_ids: [] }, error: null },
  };
  const toasts: { text: string; action?: { run: () => void } }[] = [];
  const off = onToast((t) => toasts.push(t));
  try {
    expect(await nextActionApi.set({ kind: "reminder", id: "toapply1" }, "Call back Ana", "2026-12-30", "2026-12-23")).toEqual({ status: "saved" });
    expect(rpc.mock.calls as Call[]).toEqual([
      ["add_reminder", { p_body: "Call back Ana", p_due: "2026-12-30", p_date: "2026-12-23" }],
      ["extension_link_job", { p_kind: "to_apply", p_id: "toapply1", p_url: null, p_reminder_id: "rem1", p_tool: "manual" }],
    ]);
    const undo = toasts.find((t) => t.text === "Next action set: Call back Ana")!;
    undo.action!.run();
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith("undo_actions", { p_ids: ["linkAct", "addAct"], p_main: "linkAct" }));
  } finally {
    off();
  }
});

it("a failed link undoes the new reminder, so no stray one is left", async () => {
  replies = {
    add_reminder: { data: { status: "saved", row: { id: "rem1" }, action_id: "addAct" }, error: null },
    extension_link_job: { data: null, error: { code: "42501" } },
    undo_action: { data: { status: "done" }, error: null },
  };
  expect(await nextActionApi.set({ kind: "application", id: "app1" }, "Follow up", null, "2026-12-23")).toEqual({ status: "failed" });
  expect(rpc).toHaveBeenCalledWith("undo_action", { p_action_id: "addAct" });
  expect(rpc).toHaveBeenCalledWith("extension_link_job", expect.objectContaining({ p_kind: "application", p_id: "app1" }));
});

it("change keeps a long-term reminder's show-from day", async () => {
  replies = { update_reminder: { data: { status: "saved", action_id: "u1", row: {} }, error: null } };
  await nextActionApi.change({ id: "rem1", body: "Old", due: null, surface: "2027-01-05" }, "New", "2027-01-10");
  expect(rpc).toHaveBeenCalledWith("update_reminder", { p_id: "rem1", p_body: "New", p_due: "2027-01-10", p_surface: "2027-01-05" });
});
