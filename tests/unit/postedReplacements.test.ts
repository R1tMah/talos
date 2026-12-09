import { describe, expect, it } from "vitest";
import { postedReplacements } from "@/lib/plaid/postedReplacements";

const checking = new Set(["chk"]);

describe("postedReplacements", () => {
  it("pairs a posted transaction with the pending one it replaced", () => {
    expect(postedReplacements([{ transaction_id: "posted1", account_id: "chk", pending_transaction_id: "pend1" }], checking))
      .toEqual([{ pending: "pend1", posted: "posted1" }]);
  });

  it("ignores transactions that never were pending, and ones on accounts this sync doesn't keep", () => {
    expect(postedReplacements([
      { transaction_id: "a", account_id: "chk" },
      { transaction_id: "b", account_id: "chk", pending_transaction_id: null },
      { transaction_id: "c", account_id: "savings", pending_transaction_id: "pend-c" },
    ], checking)).toEqual([]);
  });

  it("pairs each pending transaction once, and never with itself", () => {
    expect(postedReplacements([
      { transaction_id: "p1", account_id: "chk", pending_transaction_id: "pend" },
      { transaction_id: "p1", account_id: "chk", pending_transaction_id: "pend" },
      { transaction_id: "same", account_id: "chk", pending_transaction_id: "same" },
    ], checking)).toEqual([{ pending: "pend", posted: "p1" }]);
  });
});
