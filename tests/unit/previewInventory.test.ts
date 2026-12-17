import { afterEach, expect, it, vi } from "vitest";

const read = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ execFileSync: read }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
  read.mockReset();
});

it("checks every preview page and only inspects an exact non-staging ID", async () => {
  vi.stubGlobal("process", { ...process, argv: ["node", "tool", "dpl_1", "dpl_2", "dpl_3"] });
  const print = vi.spyOn(console, "log").mockImplementation(() => {});
  const d = { uid: "dpl_2", created: 1, target: null, meta: { githubCommitRef: "feature" } };
  read.mockReturnValueOnce(JSON.stringify({ deployments: [{ ...d, uid: "dpl_1", meta: { githubCommitRef: "staging" } }], pagination: { next: 10 } }))
    .mockReturnValueOnce(JSON.stringify({ deployments: [d, { ...d, uid: "dpl_4" }], pagination: { next: null } }))
    .mockReturnValueOnce(JSON.stringify({ ...d, id: d.uid, name: "talos-ap6p", alias: ["custom.example"] }));
  await import("../../scripts/preview-inventory.mjs");
  expect(read.mock.calls.map(([, args]) => args.slice(0, 2))).toEqual([
    ["api", expect.stringContaining("target=preview")],
    ["api", expect.stringContaining("until=10")],
    ["api", "/v13/deployments/dpl_2"],
  ]);
  expect(print).toHaveBeenCalledWith("dpl_1", "protected");
  expect(print).toHaveBeenCalledWith(expect.stringContaining("custom.example"));
  expect(print).toHaveBeenCalledWith("dpl_3", "absent from current previews");
});

it("rejects project names and CLI flags", async () => {
  vi.stubGlobal("process", { ...process, argv: ["node", "tool", "--yes"] });
  await expect(import("../../scripts/preview-inventory.mjs")).rejects.toThrow("Only deployment IDs");
  expect(read).not.toHaveBeenCalled();
});
