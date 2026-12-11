import { OWNER_ID } from "@/lib/ownerId";
import type { DeleteAccountResult, DeleteAccountStep } from "./DeleteAccountResult";
import type { DeleteAccountSteps } from "./DeleteAccountSteps";

// What's still there when a step fails: everything from that step on.
const LEFT: Record<DeleteAccountStep, string> = {
  grants: "Nothing was deleted: Google or Plaid couldn't be disconnected.",
  files: "Your entries and sign-in are still here, and some of your files may be too.",
  rows: "Your files are gone. Your entries and sign-in are still here.",
  auth: "Your entries and files are gone. Your sign-in is still here.",
};

/**
 * Deletes a user's account: grants, files, rows, then the sign-in, stopping at the first step
 * that fails and saying what's left. Running it again picks up where it stopped. Never the
 * owner's: TALOS runs on the owner's account.
 */
export async function deleteAccount(userId: string, steps: DeleteAccountSteps): Promise<DeleteAccountResult> {
  if (userId === OWNER_ID) return { status: "refused", detail: "The owner's account can't be deleted." };
  let step: DeleteAccountStep = "grants";
  try {
    await steps.revokeGrants(userId);
    step = "files";
    const files = await steps.removeFiles(userId);
    step = "rows";
    await steps.deleteRows(userId, files);
    step = "auth";
    await steps.deleteAuthUser(userId);
    return { status: "deleted" };
  } catch {
    return { status: "failed", step, detail: `${LEFT[step]} Try again.` };
  }
}
