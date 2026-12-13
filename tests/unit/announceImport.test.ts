import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToastMsg } from "@/lib/undo";

const toasts: ToastMsg[] = [];
const reverted: unknown[][] = [];
vi.mock("@/lib/undo", () => ({
  showToast: (t: ToastMsg) => toasts.push(t),
  revertAll: async (...args: unknown[]) => void reverted.push(args),
}));

import { announceImport } from "@/lib/announceImport";

beforeEach(() => {
  toasts.length = 0;
  reverted.length = 0;
});

describe("announceImport", () => {
  it("says how many, and its one Undo reverts every row the import wrote, newest first", () => {
    announceImport({ inserted: 142, replaced: 0, actionIds: ["a1", "a2", "a3"] });
    expect(toasts[0].text).toBe("Imported 142 applications");
    expect(toasts[0].action?.label).toBe("Undo");
    toasts[0].action!.run();
    expect(reverted).toEqual([[["a3", "a2", "a1"], "a3", "import of 142 applications"]]);
  });
  it("is singular for one, and names replaced rows", () => {
    announceImport({ inserted: 1, replaced: 0, actionIds: ["a"] });
    announceImport({ inserted: 1, replaced: 2, actionIds: ["a", "b", "c"] });
    expect(toasts.map((t) => t.text)).toEqual(["Imported 1 application", "Imported 1 application, replaced 2"]);
    toasts[1].action!.run();
    expect(reverted[0][2]).toBe("import of 3 applications");
  });
  it("offers no Undo when nothing was written", () => {
    announceImport({ inserted: 0, replaced: 0, actionIds: [] });
    expect(toasts).toEqual([{ text: "Nothing imported: those applications were already there." }]);
  });
});
