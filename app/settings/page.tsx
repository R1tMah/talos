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

  const { logging, trackers, endOfDay } = trackerRows;
  const targets = <SettingsRow label="Targets" value={data ? `${fmtNum(data.targets.calories)} kcal · ${data.targets.protein} g` : undefined} href="/settings/targets" />;
  const health = <SettingsRow label="Health setup" href="/settings/health" />;
  const career = <SettingsRow label="Career setup" href="/settings/career" />;
  const workout = FLAGS.workout && <SettingsRow label="Workout" value={data ? `${data.restSeconds} s` : undefined} href="/settings/workout" />;
  const notifications = <SettingsRow label="Notifications" href="/settings/notifications" />;
  const help = (
    <SettingsRow
      label="Help"
      badge={typeof unread === "number" && unread > 0 ? `${unread} new` : undefined}
      value={unread === "Failed" ? "Failed" : undefined}
      href="/settings/help"
    />
  );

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

      {owner === false ? (
        <>
          <div className="card list">
            <SettingsRow {...trackers} />
            <SettingsRow label="Dashboard cards" href="/settings/cards" />
            {health}
            {career}
            {targets}
          </div>

          <div className="card list">
            {notifications}
            <SettingsRow {...appearance} />
            {help}
          </div>

          <div className="card list">
            {workout}
            <SettingsRow {...logging} />
            <SettingsRow {...endOfDay} />
          </div>
        </>
      ) : (
        <div className="card list">
          {targets}
          {health}
          {career}
          {workout}
        </div>
      )}

      <div className="card list">
        {owner === false ? appRows.map((row) => <SettingsRow key={row.href} {...row} />) : notifications}
        <SettingsRow label="Talos" href="/settings/app" />
      </div>

      <div className="card list">
        {owner !== false && help}
        {owner === false && <SettingsRow label="Data" href="/settings/data" />}
        <SettingsRow label="Advanced" href="/settings/advanced" />
      </div>
    </main>
  );
}
