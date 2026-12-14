"use client";

import { FeedbackRows } from "@/components/FeedbackRows";
import { ScreenHeader } from "@/components/ui";

/** Settings > Help: send feedback, support text link, and (owner only) feedback inbox. */
export default function HelpSettingsPage() {
  return (
    <main className="screen">
      <ScreenHeader title="Help" back="/settings" />
      <FeedbackRows heading={null} />
    </main>
  );
}
