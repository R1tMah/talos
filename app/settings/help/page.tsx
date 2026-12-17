"use client";

import { SettingsRow } from "@/components/SettingsRow";
import { FeedbackRows } from "@/components/FeedbackRows";
import { ScreenHeader } from "@/components/ui";

/** Settings > Help: send feedback, support text link, and (owner only) feedback inbox. */
export default function HelpSettingsPage() {
  return (
    <main className="screen">
      <ScreenHeader title="Help" back="/settings" />
      <div className="card list">
        <SettingsRow label="How Talos works" href="/settings/help/how-talos-works" />
      </div>
      <FeedbackRows heading={null} />
    </main>
  );
}
