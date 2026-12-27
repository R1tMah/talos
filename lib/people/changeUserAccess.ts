import type { Notice } from "./Notice";

/**
 * Revoke tokens, Disable or Re-enable, through /api/users/access, each confirmed first (Disable
 * asks for an optional reason). Null when the owner cancels.
 */
export async function changeUserAccess(userId: string, who: string, action: "revoke" | "disable" | "enable"): Promise<Notice | null> {
  let reason: string | null = null;
  if (action === "revoke" && !window.confirm(`Revoke every connector and extension token of ${who}? They can sign in to the connector again.`)) return null;
  if (action === "disable") {
    reason = window.prompt(`Disable ${who}? Their tokens are revoked, chat and the other paid features refuse them at once, and they can't sign in. Reason (optional, only you see it):`, "");
    if (reason === null) return null;
  }
  if (action === "enable" && !window.confirm(`Re-enable ${who}? They can sign in again; their old connector tokens stay revoked.`)) return null;
  try {
    const res = await fetch("/api/users/access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId, action, reason }) });
    const body = (await res.json().catch(() => ({}))) as { error?: string; warning?: string };
    if (!res.ok) return { text: body.error ?? "Failed.", ok: false };
    if (body.warning) return { text: body.warning, ok: false };
    return { text: action === "revoke" ? "Tokens revoked." : action === "disable" ? "Disabled." : "Re-enabled.", ok: true };
  } catch {
    return { text: "Failed.", ok: false };
  }
}
