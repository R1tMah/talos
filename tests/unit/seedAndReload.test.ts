// The seeded order (with its marker, which ends "pending") is shown only once the seeded groups
// are read back, so nothing copies a layout that has the new order but the old groups.
import { expect, it, vi } from "vitest";
import { SEED_MARKER } from "@/lib/seedGroups";
import { seedAndReload } from "@/lib/seedAndReload";

it("reads the groups back before it puts the marked order in place", async () => {
  const log: string[] = [];
  await seedAndReload({
    run: async () => (log.push("run"), ["group:a", SEED_MARKER]),
    reloadGroups: async () => (await Promise.resolve(), log.push("groups"), true),
    replaceOrder: (o) => log.push(`order ${o.join(",")}`),
  });
  expect(log).toEqual(["run", "groups", `order group:a,${SEED_MARKER}`]);
});

it("still shows the order when the groups can't be read, and nothing when the run had none", async () => {
  const replaceOrder = vi.fn();
  await seedAndReload({ run: async () => ["x", SEED_MARKER], reloadGroups: async () => Promise.reject(new Error("offline")), replaceOrder });
  expect(replaceOrder).toHaveBeenCalledWith(["x", SEED_MARKER]);
  replaceOrder.mockClear();
  await seedAndReload({ run: async () => null, reloadGroups: async () => true, replaceOrder });
  expect(replaceOrder).not.toHaveBeenCalled();
});
