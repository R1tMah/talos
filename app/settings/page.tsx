"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconChevron } from "@/components/Icons";
import { SettingsRow } from "@/components/SettingsRow";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { accountFromClaims, type AccountInfo } from "@/lib/account/accountFromClaims";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { fmtNum } from "@/lib/date";
import { DAYS, hourLabel } from "@/lib/email/weekly";
import { useFeedbackUnread } from "@/lib/feedback/useFeedbackUnread";
import { FLAGS } from "@/lib/flags";
import { useSettings } from "@/lib/settingsData";
import { settingsTextSize, type TextSizeChoice } from "@/lib/settingsTextSize";
import { settingsTheme, type ThemeChoice } from "@/lib/settingsTheme";
import { useIsOwner } from "@/lib/useIsOwner";
import { visibleTabSections } from "@/lib/visibleTabSections";
import { canHaveWatch } from "@/lib/watch/canHaveWatch";
import { createClient } from "@/utils/supabase/client";

/** The weekly email's row value ("Sun · 1 PM", "Off" or "Failed"); null while loading. */
function useWeeklyEmailOn() {
  const [on, setOn] = useState<string | null>(null);
  useEffect(() => {
    createClient().from("weekly_email").select("enabled, send_day, send_hour").eq("id", 1).maybeSingle()
      .then(({ data }) => setOn(!data ? "Failed" : data.enabled ? `${DAYS[data.send_day].slice(0, 3)} · ${hourLabel(data.send_hour)}` : "Off"));
  }, []);
  return on;
}

/** Settings directory: grouped Apple-style rows opening a dedicated page per section. */
export default function SettingsPage() {
  const { data, failed, reload } = useSettings();
  const [theme, setTheme] = useState<ThemeChoice>("dark");
  const [textSize, setTextSize] = useState<TextSizeChoice>("normal");
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const { archived, failed: archivedFailed } = useArchivedTabs();
  const weeklyOn = useWeeklyEmailOn();
  const unread = useFeedbackUnread();
  const owner = useIsOwner();
  // The tabs Settings > Tabs lists for this user: not the owner's own, which are always archived for anyone else.
  const pickable = visibleTabSections(owner).flatMap((s) => s.keys);

  useEffect(() => {
    setTheme(settingsTheme.read());
    setTextSize(settingsTextSize.read());
    const auth = createClient().auth;
    if (auth?.getClaims) {
      auth.getClaims()
        .then(({ data: claims }) => setAccount(accountFromClaims((claims?.claims as Record<string, unknown> | undefined) ?? null)))
        .catch(() => {});
    }
  }, []);

  if (!data) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="Settings" brand="icon" />
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>
            Retry
          </button>
        </p>
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  const tabsValue = archived
    ? `${pickable.filter((k) => !archived.has(k)).length} shown · ${pickable.filter((k) => archived.has(k)).length} hidden`
    : archivedFailed
      ? "Failed"
      : undefined;

  return (
    <main className="screen">
      <ScreenHeader title="Settings" brand="icon" />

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

      <div className="card list">
        <SettingsRow label="Targets" value={`${fmtNum(data.targets.calories)} kcal · ${data.targets.protein} g`} href="/settings/targets" />
        <SettingsRow label="Health setup" href="/settings/health" />
        {FLAGS.workout && <SettingsRow label="Workout" value={`${data.restSeconds} s`} href="/settings/workout" />}
        <SettingsRow label="Logging" value={`${data.savedMeals} meals`} href="/settings/logging" />
        <SettingsRow label="Trackers" value={tabsValue} href="/settings/tabs" />
        <SettingsRow label="End of day" value={hourLabel(data.eodFromHour)} href="/settings/eod" />
      </div>

      <div className="card list">
        <SettingsRow
          label="Appearance"
          value={textSize === "normal" ? settingsTheme.label(theme) : `${settingsTheme.label(theme)} · ${settingsTextSize.label(textSize)}`}
          href="/settings/appearance"
        />
        <SettingsRow label="Notifications" href="/settings/notifications" />
        <SettingsRow label="Weekly email" value={weeklyOn ?? undefined} href="/settings/weekly-email" />
        <SettingsRow label="Features" value={data.chessUsername || undefined} href="/settings/features" />
        {canHaveWatch(owner, FLAGS.betaWatch) && <SettingsRow label="Watch" href="/settings/watch" />}
        <SettingsRow label="Integrations" href="/settings/integrations" />
        <SettingsRow label="Applications" href="/settings/applications" />
        {owner && <SettingsRow label="Behavioral mocks" href="/settings/behavioral-mocks" />}
        <SettingsRow label="Talos" href="/settings/app" />
      </div>

      <div className="card list">
        <SettingsRow
          label="Help"
          badge={typeof unread === "number" && unread > 0 ? `${unread} new` : undefined}
          value={unread === "Failed" ? "Failed" : undefined}
          href="/settings/help"
        />
        <SettingsRow label="Data" href="/settings/data" />
        <SettingsRow label="Advanced" href="/settings/advanced" />
      </div>
    </main>
  );
}
