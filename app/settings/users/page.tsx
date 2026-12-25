"use client";

import { useCallback, useEffect, useState } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconSliders } from "@/components/Icons";
import { ScreenHeader } from "@/components/ui";
import { useIsOwner } from "@/lib/useIsOwner";
import { callCost, fmtUsd, type UsageRow } from "@/lib/apiUsage";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/utils/supabase/client";
import type { Budget } from "@/lib/claude/Budget";
import { budgetSpend } from "@/lib/claude/budgetSpend";
import { readBudget } from "@/lib/claude/readBudget";

type User = Database["public"]["Functions"]["owner_user_overview"]["Returns"][number];
type ModelUsage = { model: string; calls: number; input_tokens: number; output_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number };

const DAYS = 30;

const cap = (n: number | null) => (n == null ? "no cap" : fmtUsd(n));

/** "Today $0.42 of $2.00 · This month $3.10 of $20.00 (default)", or "Never capped" for the owner. */
function spendLine(b: Budget): string {
  const spent = budgetSpend(b);
  const head = `Today ${fmtUsd(spent.today)}`;
  if (b.owner) return `${head} · This month ${fmtUsd(spent.month)} · Never capped`;
  return `${head} of ${cap(b.daily_cap)} · This month ${fmtUsd(spent.month)} of ${cap(b.monthly_cap)}${b.custom ? "" : " (default caps)"}`;
}

/** A dollar amount typed in a prompt: blank is no cap, null is not a usable number. */
function parseCap(text: string): number | null | "none" {
  const t = text.trim().replace(/^\$/, "");
  if (!t) return "none";
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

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
  const [budgets, setBudgets] = useState<Record<string, Budget | "failed">>({});

  const load = useCallback(async () => {
    setFailed(false);
    const db = createClient();
    const [{ data, error }, claims] = await Promise.all([
      db.rpc("owner_user_overview", { p_since: new Date(Date.now() - DAYS * 86_400_000).toISOString() }),
      db.auth.getClaims(),
    ]);
    setMe(claims.data?.claims?.sub ?? null);
    if (error) return setFailed(true);
    setUsers(data ?? []);
    const read = await Promise.all((data ?? []).map((u) => readBudget(db, u.user_id).then((b) => [u.user_id, b] as const, () => [u.user_id, "failed"] as const)));
    setBudgets(Object.fromEntries(read));
  }, []);

  const editCaps = async (u: User, b: Budget) => {
    const who = u.email ?? u.user_id;
    const daily = window.prompt(`Daily Claude cap for ${who}, in dollars (blank for no cap):`, b.daily_cap == null ? "" : String(b.daily_cap));
    if (daily === null) return;
    const monthly = window.prompt(`Monthly Claude cap for ${who}, in dollars (blank for no cap):`, b.monthly_cap == null ? "" : String(b.monthly_cap));
    if (monthly === null) return;
    const d = parseCap(daily), m = parseCap(monthly);
    if (d === null || m === null) return setNotice({ text: "A cap is a dollar amount, 0 or more, or blank for no cap.", ok: false });
    setBusy(true);
    setNotice(null);
    const { error } = await createClient().rpc("set_api_caps", { p_user: u.user_id, p_daily: d === "none" ? null : d, p_monthly: m === "none" ? null : m });
    setNotice(error ? { text: `Couldn't save the caps: ${error.message}`, ok: false } : { text: "Caps saved.", ok: true });
    setBusy(false);
    await load();
  };

  useEffect(() => {
    load();
  }, [load]);

  // No-AI mode (account_access.ai_enabled): with it off, Talos makes no Claude call for them.
  const setAi = async (u: User, on: boolean) => {
    const who = u.email ?? u.user_id;
    if (!on && !window.confirm(`Turn AI off for ${who}? Chat becomes Quick log (its rules only), and the connector, label scan and Inbox updates stop for them.`)) return;
    setBusy(true);
    setNotice(null);
    const { error } = await createClient().rpc("set_user_ai", { p_user: u.user_id, p_on: on });
    setNotice(error ? { text: `Couldn't change AI: ${error.message}`, ok: false } : { text: on ? `AI on for ${who}.` : `AI off for ${who}.`, ok: true });
    setBusy(false);
    await load();
  };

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
      <ScreenHeader title="Users" back="/settings/app" />

      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
        Everyone with a TALOS account. Claude API cost is the last {DAYS} days, rough.
      </p>

      <Disclosure icon={<IconSliders size={18} />} title="What these controls do" summary="Default caps $2 a day, $20 a month">
        <ul className="about-section" style={{ margin: 0, paddingLeft: "var(--s-5)" }}>
          <li>Each user but you has a daily and a monthly Claude cap ($2 and $20 unless you change them); over one, Claude features refuse them until it resets.</li>
          <li>The AI switch turns off every Claude feature for a user: chat answers from its rules alone (Quick log), and nothing they write is sent to Anthropic. People can also switch their own in Settings &gt; AI, and this shows their choice.</li>
          <li>Revoke tokens signs a user out of the connector and the Chrome extension and leaves the app working.</li>
          <li>Disable also pauses the account: paid features refuse it at once and it can&rsquo;t sign in. Re-enable undoes that.</li>
        </ul>
      </Disclosure>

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
            const budget = budgets[u.user_id];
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
                  <span className="cell-sub" style={{ display: "block" }}>
                    {budget === "failed" ? "Couldn't read the Claude caps" : budget ? spendLine(budget) : "…"}
                    {budget && budget !== "failed" && budget.ai_enabled === false && <strong> · AI off</strong>}
                  </span>
                </span>
                <span style={{ display: "flex", gap: "var(--s-2)", alignItems: "center" }}>
                  {budget && budget !== "failed" && !budget.owner && (
                    <label style={{ display: "flex", gap: "var(--s-1)", alignItems: "center", fontSize: "var(--t-sm)" }}>
                      AI
                      <button
                        type="button" role="switch" className="switch" aria-checked={budget.ai_enabled !== false}
                        aria-label={`AI for ${u.email ?? u.user_id}`} disabled={busy} onClick={() => setAi(u, budget.ai_enabled === false)}
                      />
                    </label>
                  )}
                  {budget && budget !== "failed" && !budget.owner && (
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => editCaps(u, budget)}>
                      Caps
                    </button>
                  )}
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
