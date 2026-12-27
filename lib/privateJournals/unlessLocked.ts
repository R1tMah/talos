import { PrivateLockedError } from "./PrivateLockedError";

/** Runs a private write; on a locked device nothing was sent, and the write reports "failed". */
export async function unlessLocked<T>(write: () => Promise<T>): Promise<T | { status: "failed" }> {
  try {
    return await write();
  } catch (e) {
    if (e instanceof PrivateLockedError) return { status: "failed" };
    throw e;
  }
}
