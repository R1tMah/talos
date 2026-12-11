"use client";

import { useCallback, useEffect, useState } from "react";
import { ScreenHeader } from "@/components/ui";
import { useIsOwner } from "@/lib/access/useIsOwner";
import { callCost, fmtUsd, type UsageRow } from "@/lib/apiUsage";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/utils/supabase/client";

type User = Database["public"]["Functions"]["owner_user_overview"]["Returns"][number];
type ModelUsage = { model: string; calls: number; input_tokens: number; output_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number };

const DAYS = 30;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Never");

/**
 * Rough: each model's tokens priced as one call, so the long-prompt rate is missed, and a model
 * with no price adds nothing (`unpriced`). Good enough to spot a spike.
 */
function roughCost(usage: ModelUsage[]): { cost: number; calls: number; unpriced: boolean } {
  let cost = 0;
  let unpriced = false;
  for (const m of usage) {
    const c = callCost({ ...(m as unknown as UsageRow), created_at: "" });
    if (c == null) unpriced = true;
    else cost += c;
  }
  return { cost, calls: usage.reduce((s, m) => s + m.calls, 0), unpriced };
}

/**
 * Settings > Users (owner only): every account, and the owner's cut-off for a friend whose
 * connector token leaked or whose usage spiked. Revoke tokens kills their connector and
 * extension tokens; Disable also pauses the account and bans its sign-in; Re-enable undoes
 * Disable (old tokens stay dead).
 */
export default function UsersPage() {
  const owner = useIsOwner();
  const [users, setUsers] = useState<User[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [me, setMe] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const db = createClient();
    const [{ data, error }, claims] = await Promise.all([
      db.rpc("owner_user_overview", { p_since: new Date(Date.now() - DAYS * 86_400_000).toISOString() }),
      db.auth.getClaims(),
    ]);
    setMe(claims.data?.claims?.sub ?? null);
    if (error) setFailed(true);
    else setUsers(data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (u: User, action: "revoke" | "disable" | "enable") => {
    const who = u.email ?? u.user_id;
    let reason: string | null = null;
    if (action === "revoke" && !window.confirm(`Revoke every connector and extension token of ${who}? They can sign in to the connector again.`)) return;
    if (action === "disable") {
      reason = window.prompt(`Disable ${who}? Their tokens are revoked, chat and the other paid features refuse them at once, and they can't sign in. Reason (optional, only you see it):`, "");
      if (reason === null) return;
    }
    if (action === "enable" && !window.confirm(`Re-enable ${who}? They can sign in again; their old connector tokens stay revoked.`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/users/access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: u.user_id, action, reason }) });
      const body = (await res.json().catch(() => ({}))) as { error?: string; warning?: string };
      if (!res.ok) setNotice({ text: body.error ?? "Failed.", ok: false });
      else if (body.warning) setNotice({ text: body.warning, ok: false });
      else setNotice({ text: action === "revoke" ? "Tokens revoked." : action === "disable" ? "Disabled." : "Re-enabled.", ok: true });
    } catch {
      setNotice({ text: "Failed.", ok: false });
    }
    setBusy(false);
    await load();
  };

  return (
    <main className="screen">
      <ScreenHeader title="Users" back="/settings" />

      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
        Everyone with a TALOS account. Claude API cost is the last {DAYS} days, rough. Revoke tokens signs a user out of the
        connector and the Chrome extension and leaves the app working. Disable also pauses the account: paid features refuse it
        at once and it can&rsquo;t sign in. Re-enable undoes that.
      </p>

      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice.text}
        </p>
      )}

      {failed ? (
        <p role="alert" className="muted">
          {owner ? "Failed." : "Only the owner can see this."}{" "}
          <button type="button" className="btn btn-sm" onClick={load}>
            Retry
          </button>
        </p>
      ) : (
        <div className="card list">
          {users?.map((u) => {
            const usage = roughCost(Array.isArray(u.usage) ? (u.usage as unknown as ModelUsage[]) : []);
            const self = u.user_id === me;
            return (
              <div key={u.user_id} className="row" style={{ flexWrap: "wrap", gap: "var(--s-2)" }}>
                <span className="row-label">
                  {u.email ?? u.user_id}
                  {self && " (you)"}
                  {u.disabled_at && <strong style={{ color: "var(--danger)" }}> · Disabled</strong>}
                  <span className="cell-sub" style={{ display: "block" }}>
                    Joined {when(u.joined_at)} · Last active {when(u.last_active_at)}
                  </span>
                  <span className="cell-sub" style={{ display: "block" }}>
                    {usage.calls ? `${fmtUsd(usage.cost)}${usage.unpriced ? "+" : ""} · ${usage.calls} calls` : "No Claude API calls"}
                    {u.tokens_revoked_at && ` · Tokens revoked ${when(u.tokens_revoked_at)}`}
                    {u.reason && ` · ${u.reason}`}
                  </span>
                </span>
                <span style={{ display: "flex", gap: "var(--s-2)" }}>
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(u, "revoke")}>
                    Revoke tokens
                  </button>
                  {!self &&
                    (u.disabled_at ? (
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(u, "enable")}>
                        Re-enable
                      </button>
                    ) : (
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(u, "disable")}>
                        Disable
                      </button>
                    ))}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
