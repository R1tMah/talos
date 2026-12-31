"use client";

import { AdvancedSettingsHeader } from "@/components/AdvancedSettingsHeader";
import { SeasonEndEmailSetting } from "@/components/SeasonEndEmailSetting";
import { WeeklyEmailSettings } from "@/components/WeeklyEmailSettings";

/** Settings > Weekly email: on/off, when it goes out, what's in it, a preview and a test send; and the end-of-season email's switch. */
export default function WeeklyEmailPage() {
  return (
    <main className="screen">
      <AdvancedSettingsHeader title="Weekly email" />
      <WeeklyEmailSettings />
      <SeasonEndEmailSetting />
    </main>
  );
}
