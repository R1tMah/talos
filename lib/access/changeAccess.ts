import type { Db } from "@/lib/agent/tools/Db";

export type AccessAction = "revoke" | "disable" | "enable";

/** Bans or unbans the auth user; the error message, or null when it worked. */
export type SetBan = (userId: string, banned: boolean) => Promise<string | null>;

type Answer = { status: number; body: Record<string, unknown> };

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/**
 * People's account buttons, run as the owner's session (`db`). account_access is written
 * first: it's what the routes check, so the cut-off holds even if the auth ban then fails.
 * The ban stops the user refreshing their session or signing in again; a failed ban is
 * reported, not undone. The owner can't disable themself (the database refuses it too).
 */
export async function changeAccess(db: Db, ownerId: string, body: unknown, setBan: SetBan): Promise<Answer> {
  const { userId, action, reason } = (body ?? {}) as { userId?: unknown; action?: unknown; reason?: unknown };
  if (!isUuid(userId)) return { status: 400, body: { error: "userId must be a user id" } };
  if (action !== "revoke" && action !== "disable" && action !== "enable") return { status: 400, body: { error: "action must be revoke, disable or enable" } };
  if (action === "disable" && userId === ownerId) return { status: 400, body: { error: "You can't disable your own account." } };

  const { data, error } = action === "revoke"
    ? await db.rpc("revoke_user_tokens", { p_user: userId })
    : await db.rpc("set_account_disabled", { p_user: userId, p_disabled: action === "disable", p_reason: typeof reason === "string" ? reason.slice(0, 500) : null });
  if (error) return { status: error.code === "42501" ? 403 : 500, body: { error: error.message } };
  if (action === "revoke") return { status: 200, body: { access: data } };

  const banError = await setBan(userId, action === "disable");
  if (banError) {
    return {
      status: 200,
      body: {
        access: data,
        warning: action === "disable"
          ? `Paused in TALOS, but the sign-in ban failed (${banError}): they can still sign in, though every paid route refuses them.`
          : `Re-enabled in TALOS, but lifting the sign-in ban failed (${banError}): they can't sign in until it's lifted.`,
      },
    };
  }
  return { status: 200, body: { access: data } };
}
