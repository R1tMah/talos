"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconChevron } from "@/components/Icons";
import { SettingsRow } from "@/components/SettingsRow";
import { accountFromClaims, type AccountInfo } from "@/lib/account/accountFromClaims";
import { fmtNum } from "@/lib/date";
import { useFeedbackUnread } from "@/lib/feedback/useFeedbackUnread";
import { FLAGS } from "@/lib/flags";
import { useSettings } from "@/lib/settingsData";
import { useAdvancedSettingsRows } from "@/lib/useAdvancedSettingsRows";
import { useIsOwner } from "@/lib/useIsOwner";
import { createClient } from "@/utils/supabase/client";

/** Settings directory: grouped Apple-style rows opening a dedicated page per section. */
export default function SettingsPage() {
  const { data, failed, reload } = useSettings();
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const unread = useFeedbackUnread();
  const owner = useIsOwner();
  const { trackerRows, appearance, appRows } = useAdvancedSettingsRows(owner, data, owner === false);

  useEffect(() => {
    const auth = createClient().auth;
    if (auth?.getClaims) {
      auth.getClaims()
        .then(({ data: claims }) => setAccount(accountFromClaims((claims?.claims as Record<string, unknown> | undefined) ?? null)))
        .catch(() => {});
    }
  }, []);

  return (
    <main className="screen">
      <h1 className="visually-hidden">Settings</h1>

      <div className="card list">
        <Link href="/settings/account" className="row" style={{ padding: "var(--s-3) var(--s-4)" }}>
          <span className="row-label" style={{ display: "grid", gap: "2px", minWidth: 0 }}>
            <span>Your account</span>
            {account?.email && (
              <span className="cell-sub" style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>
                {account.email}
              </span>
            )}
          </span>
          <IconChevron />
        </Link>
      </div>

      {owner === true && (
        <div className="card list">
          <SettingsRow label="Data" href="/settings/data" />
          <SettingsRow label="About Talos" href="/settings/about" />
        </div>
      )}

      {failed && (
        <p role="alert" className="muted">
          Some settings values couldn’t load.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>Retry</button>
        </p>
      )}

      <div className="card list">
        <SettingsRow label="Targets" value={data ? `${fmtNum(data.targets.calories)} kcal · ${data.targets.protein} g` : undefined} href="/settings/targets" />
        <SettingsRow label="Health setup" href="/settings/health" />
        {FLAGS.workout && <SettingsRow label="Workout" value={data ? `${data.restSeconds} s` : undefined} href="/settings/workout" />}
        {owner === false && trackerRows.map((row) => <SettingsRow key={row.href} {...row} />)}
      </div>

      <div className="card list">
        {owner === false && <SettingsRow {...appearance} />}
        <SettingsRow label="Notifications" href="/settings/notifications" />
        {owner === false && appRows.map((row) => <SettingsRow key={row.href} {...row} />)}
        <SettingsRow label="Talos" href="/settings/app" />
      </div>

      <div className="card list">
        <SettingsRow
          label="Help"
          badge={typeof unread === "number" && unread > 0 ? `${unread} new` : undefined}
          value={unread === "Failed" ? "Failed" : undefined}
          href="/settings/help"
        />
        {owner === false && <SettingsRow label="Data" href="/settings/data" />}
        <SettingsRow label="Advanced" href="/settings/advanced" />
      </div>
    </main>
  );
}
