"use client";

import { useState } from "react";
import styles from "@/components/BetaCandidates.module.css";
import { PersonAccountControls } from "@/components/PersonAccountControls";
import { SectionTitle } from "@/components/ui";
import { fmtUsd } from "@/lib/apiUsage";
import { changeUserAccess } from "@/lib/people/changeUserAccess";
import { editCaps } from "@/lib/people/editCaps";
import type { Notice } from "@/lib/people/Notice";
import type { OverviewUser } from "@/lib/people/OverviewUser";
import { roughCost } from "@/lib/people/roughCost";
import { setUserAi } from "@/lib/people/setUserAi";
import { spendLine } from "@/lib/people/spendLine";
import { useBudget } from "@/lib/people/useBudget";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Never");

/**
 * A person's TALOS account: when they joined and were last active, their rough Claude cost and
 * caps, and the owner's cut-offs for a friend whose token leaked or whose usage spiked. Revoke
 * tokens kills their connector and extension tokens; Disable also pauses the account and bans
 * its sign-in; Re-enable undoes Disable (old tokens stay dead). The owner's own account can't be
 * disabled or capped.
 */
export function PersonAccountSection({ user, self, onChanged, onNotice }: {
  user: OverviewUser;
  self: boolean;
  onChanged: () => void;
  onNotice: (n: Notice | null) => void;
}) {
  const { budget, reload } = useBudget(user.user_id);
  const [busy, setBusy] = useState(false);
  const who = user.email ?? user.user_id;
  const usage = roughCost(user.usage);
  const b = budget && budget !== "failed" ? budget : null;

  const run = async (write: () => Promise<Notice | null>) => {
    onNotice(null);
    setBusy(true);
    const n = await write();
    setBusy(false);
    if (!n) return;
    onNotice(n);
    reload();
    onChanged();
  };

  return (
    <>
      <SectionTitle>Account</SectionTitle>
      <div className="card pad">
        <dl className={`num ${styles.dates}`} style={{ margin: 0 }}>
          <dt>Email</dt>
          <dd>{user.email ?? "None"}</dd>
          <dt>Joined</dt>
          <dd>{when(user.joined_at)}</dd>
          <dt>Last active</dt>
          <dd>{when(user.last_active_at)}</dd>
          <dt>Claude, 30 days</dt>
          <dd>{usage.calls ? `${fmtUsd(usage.cost)}${usage.unpriced ? "+" : ""} · ${usage.calls} calls` : "No calls"}</dd>
          <dt>Caps</dt>
          <dd>{budget === "failed" ? "Couldn't read the Claude caps" : b ? spendLine(b) : "…"}</dd>
          {user.tokens_revoked_at && (
            <>
              <dt>Tokens revoked</dt>
              <dd>{when(user.tokens_revoked_at)}</dd>
            </>
          )}
          {user.disabled_at && (
            <>
              <dt>Disabled</dt>
              <dd className={styles.flag}>
                {when(user.disabled_at)}
                {user.reason && ` · ${user.reason}`}
              </dd>
            </>
          )}
        </dl>
      </div>
      <div className="card list">
        {b && !b.owner && (
          <label className="row">
            <span className="row-label">AI</span>
            <button
              type="button" role="switch" className="switch" aria-checked={b.ai_enabled !== false}
              aria-label={`AI for ${who}`} disabled={busy} onClick={() => run(() => setUserAi(user.user_id, who, b.ai_enabled === false))}
            />
          </label>
        )}
        {b && !b.owner && (
          <button type="button" className="row" disabled={busy} onClick={() => run(() => editCaps(user.user_id, who, b))}>
            <span className="row-label">Claude caps</span>
            <span className="row-value">Change</span>
          </button>
        )}
        <button type="button" className="row" disabled={busy} onClick={() => run(() => changeUserAccess(user.user_id, who, "revoke"))}>
          <span className="row-label">Revoke tokens</span>
        </button>
        {!self && (
          <button type="button" className="row" disabled={busy} onClick={() => run(() => changeUserAccess(user.user_id, who, user.disabled_at ? "enable" : "disable"))}>
            <span className="row-label" style={user.disabled_at ? undefined : { color: "var(--danger)" }}>{user.disabled_at ? "Re-enable" : "Disable"}</span>
          </button>
        )}
      </div>
      <PersonAccountControls />
    </>
  );
}
