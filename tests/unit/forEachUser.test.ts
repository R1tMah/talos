import { describe, expect, it } from "vitest";
import { forEachUser } from "@/lib/cron/forEachUser";

describe("forEachUser", () => {
  it("runs every user in order; one that throws is reported and the next still runs", async () => {
    const ran: string[] = [];
    const out = await forEachUser(["a", "b", "c"], async (u) => {
      ran.push(u);
      if (u === "b") throw new Error("b's settings are broken");
      return u.toUpperCase();
    });
    expect(ran).toEqual(["a", "b", "c"]);
    expect(out).toEqual([
      { userId: "a", ok: true, result: "A" },
      { userId: "b", ok: false, error: "b's settings are broken" },
      { userId: "c", ok: true, result: "C" },
    ]);
  });
});
