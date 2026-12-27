import type { Database } from "../database.types";
import type { RecurringReminder } from "./RecurringReminder";

type Row = Database["public"]["Views"]["open_recurring_reminders"]["Row"];

/** One row of open_recurring_reminders as the screen uses it. */
export function recurringFromRow(r: Row): RecurringReminder {
  const base = { id: r.id!, body: r.body!, start: r.start_date!, next: r.next_date! };
  switch (r.repeats) {
    case "weekly": return { ...base, repeats: "weekly", weekdays: r.weekdays ?? [] };
    case "monthly": return { ...base, repeats: "monthly", monthDay: r.month_day! };
    case "yearly": return { ...base, repeats: "yearly", month: r.month!, monthDay: r.month_day! };
    default: return { ...base, repeats: "daily" };
  }
}
