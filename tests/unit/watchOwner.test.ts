import { expect, it, vi } from "vitest";
import { OWNER_ID } from "@/lib/ownerId";
import { refreshWatch } from "@/lib/watch/refresh";

it("restricts scheduled Watch reads to the owner, including forced calendar runs", async () => {
  const q = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), data: [] };
  const db = { from: vi.fn(() => q) };
  for (const options of [{}, { kind: "calendar" as const, force: true }]) {
    q.eq.mockClear();
    await refreshWatch(db as never, options);
    expect(q.eq).toHaveBeenCalledWith("user_id", OWNER_ID);
  }
});

it("skips beta Watch refreshes before querying any sources", async () => {
  const db = { from: vi.fn() };
  expect(await refreshWatch(db as never, { userId: "beta", ids: ["source"], force: true })).toEqual([]);
  expect(db.from).not.toHaveBeenCalled();
});
