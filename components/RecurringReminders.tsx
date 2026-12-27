"use client";

import { useState } from "react";
import { logicalToday } from "@/lib/date";
import type { RecurringReminder } from "@/lib/recurring/RecurringReminder";
import { nextShowsText } from "@/lib/recurring/nextShowsText";
import { recurringScheduleText } from "@/lib/recurring/recurringScheduleText";
import { useRecurringReminders } from "@/lib/recurring/useRecurringReminders";
import { IconPlus } from "./Icons";
import { LoadFailed } from "./LoadFailed";
import { RecurringReminderSheet } from "./RecurringReminderSheet";
import { PageSkeleton } from "./Skeleton";
import { ScreenHeader, Tag } from "./ui";

/**
 * Recurring Reminders: rules that put an ordinary reminder on the banner on each day they fall
 * on, one at a time. Tap a rule to edit or delete it; the copies are done or dismissed on the
 * banner like any other reminder.
 */
export function RecurringRemindersScreen() {
  const { rows, failed, reload } = useRecurringReminders();
  const [sheet, setSheet] = useState<RecurringReminder | "new" | null>(null);
  const today = logicalToday();

  if (!rows) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="Recurring Reminders" back="/tabs" />
        <LoadFailed message="Couldn’t load Recurring Reminders." onRetry={reload} />
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  return (
    <main className="screen">
      <ScreenHeader
        title="Recurring Reminders"
        back="/tabs"
        right={
          <button type="button" className="btn btn-sm" onClick={() => setSheet("new")}>
            <IconPlus size={14} /> Add
          </button>
        }
      />
      <section className="card reminders" aria-label="Recurring reminders">
        {rows.length === 0 ? (
          <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
            Nothing repeats yet. Add one, like “Take out the trash” every Tuesday, and it shows up in your reminders on those days.
          </p>
        ) : (
          rows.map((r) => (
            <div key={r.id} className="reminder-row">
              <button type="button" className="reminder-text" style={{ textAlign: "left" }} onClick={() => setSheet(r)}>
                <span className="cell-main" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                  {r.body}
                </span>
                <span className="reminder-meta">
                  <Tag tone="tag-outline">{recurringScheduleText(r)}</Tag>
                  <span className="cell-sub num">{nextShowsText(r.next, today)}</span>
                </span>
              </button>
            </div>
          ))
        )}
      </section>

      {sheet && <RecurringReminderSheet rule={sheet === "new" ? null : sheet} onClose={() => setSheet(null)} />}
    </main>
  );
}
