import { describe, expect, it } from "vitest";
import { accountAccess } from "@/lib/access/accountAccess";
import { OWNER_ID } from "@/lib/ownerId";

// A client whose account_access read fails, as it does before the migration is applied.
const failing = {
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: 'relation "account_access" does not exist' } }) }) }) }),
} as unknown as Parameters<typeof accountAccess>[0];

describe("accountAccess when the read fails", () => {
  it("lets the owner through: they can't be disabled", async () => {
    expect(await accountAccess(failing, OWNER_ID)).toEqual({ disabledAt: null, tokensRevokedAt: null });
  });
  it("refuses anyone else", async () => {
    await expect(accountAccess(failing, "00000000-0000-4000-8000-000000000001")).rejects.toThrow("couldn't read account_access");
  });
});
