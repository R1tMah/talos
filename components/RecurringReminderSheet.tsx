"use client";

import { useState } from "react";
import { fromISO, logicalToday } from "@/lib/date";
import type { RecurringReminder } from "@/lib/recurring/RecurringReminder";
import type { RecurringSchedule } from "@/lib/recurring/RecurringSchedule";
import { recurringRemindersApi } from "@/lib/recurring/recurringRemindersApi";
import { recurringScheduleText } from "@/lib/recurring/recurringScheduleText";
import { showToast } from "@/lib/undo";
import { Sheet } from "./FormSheet";
import { Segmented } from "./ui";

type Repeats = RecurringSchedule["repeats"];

const REPEATS: { value: Repeats; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];
// Monday first, as the schedule text reads; values are 0 = Sunday.
const WEEK = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// Feb 29 is allowed: it falls on Feb 28 in other years.
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** Add or edit one recurring reminder. Delete (soft) is here too; every save offers Undo. */
export function RecurringReminderSheet({ rule, onClose }: { rule: RecurringReminder | null; onClose: () => void }) {
  const today = logicalToday();
  const t = fromISO(today);
  const [body, setBody] = useState(rule?.body ?? "");
  const [repeats, setRepeats] = useState<Repeats>(rule?.repeats ?? "weekly");
  const [weekdays, setWeekdays] = useState<number[]>(rule?.repeats === "weekly" ? rule.weekdays : [t.getDay()]);
  const [month, setMonth] = useState(rule?.repeats === "yearly" ? rule.month : t.getMonth() + 1);
  const [monthDay, setMonthDay] = useState(rule?.repeats === "monthly" || rule?.repeats === "yearly" ? rule.monthDay : t.getDate());
  const [start, setStart] = useState(rule?.start ?? today);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const report = (r: { status: string }) => r.status !== "saved" && showToast({ text: "Couldn’t save. Check your connection and try again.", tone: "error" });

  const schedule = (): RecurringSchedule => {
    switch (repeats) {
      case "daily": return { repeats };
      case "weekly": return { repeats, weekdays };
      case "monthly": return { repeats, monthDay };
      case "yearly": return { repeats, month, monthDay: Math.min(monthDay, MONTH_DAYS[month - 1]) };
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleting && rule) {
      onClose();
      return report(await recurringRemindersApi.remove(rule.id));
    }
    const problem = !body.trim() ? "Write the reminder first." : repeats === "weekly" && !weekdays.length ? "Pick at least one day." : !start ? "Pick the day it starts." : null;
    setError(problem);
    if (problem) return;
    onClose();
    report(rule ? await recurringRemindersApi.update(rule.id, body, schedule(), start) : await recurringRemindersApi.add(body, schedule(), start));
  };

  const toggleDay = (d: number) => setWeekdays((ws) => (ws.includes(d) ? ws.filter((w) => w !== d) : [...ws, d]));

  return (
    <Sheet title={deleting ? "Delete recurring reminder?" : rule ? "Edit recurring reminder" : "Recurring reminder"} onClose={onClose}>
      <form onSubmit={submit}>
        {deleting ? (
          <p className="sheet-intro">
            “{rule?.body}” stops repeating. A copy already on your reminders stays until you finish or dismiss it.
          </p>
        ) : (
          <div className="form">
            <label className="field full">
              <span className="field-label"><span className="label">Remind me to</span></span>
              <textarea className="input" value={body} onChange={(e) => setBody(e.target.value)} />
            </label>
            <div className="field full">
              <span className="field-label"><span className="label">Repeats</span></span>
              <Segmented options={REPEATS} value={repeats} onChange={setRepeats} />
            </div>
            {repeats === "weekly" && (
              <div className="field full">
                <span className="field-label"><span className="label">On</span></span>
                <div className="seg" role="group" aria-label="Days of the week">
                  {WEEK.map(([d, label]) => (
                    <button key={d} type="button" aria-pressed={weekdays.includes(d)} onClick={() => toggleDay(d)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {repeats === "yearly" && (
              <label className="field">
                <span className="field-label"><span className="label">Month</span></span>
                <select className="input" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
              </label>
            )}
            {(repeats === "monthly" || repeats === "yearly") && (
              <label className="field">
                <span className="field-label"><span className="label">Day</span></span>
                <select className="input num" value={repeats === "yearly" ? Math.min(monthDay, MONTH_DAYS[month - 1]) : monthDay} onChange={(e) => setMonthDay(Number(e.target.value))}>
                  {range(repeats === "yearly" ? MONTH_DAYS[month - 1] : 31).map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
            )}
            <label className="field">
              <span className="field-label"><span className="label">Starts</span></span>
              <input className="input num" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
          </div>
        )}
        {!deleting && (
          <p className="sheet-intro" aria-live="polite">
            {repeats === "weekly" && !weekdays.length ? "Pick at least one day." : `${recurringScheduleText(schedule())}${repeats === "monthly" && monthDay > 28 && monthDay < 31 ? " (or the month’s last day, if it’s shorter)" : ""}${repeats === "yearly" && month === 2 && monthDay === 29 ? " (Feb 28 in other years)" : ""}.`}
          </p>
        )}
        {error && !deleting && (
          <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>
            {error}
          </p>
        )}
        <div className="sheet-actions">
          {deleting ? (
            <>
              <button type="button" className="btn" onClick={() => setDeleting(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Delete</button>
            </>
          ) : (
            <>
              {rule && (
                <button type="button" className="btn btn-ghost" style={{ color: "var(--danger)", flex: "none" }} onClick={() => setDeleting(true)}>
                  Delete
                </button>
              )}
              <button type="submit" className="btn btn-primary">{rule ? "Save" : "Add"}</button>
            </>
          )}
        </div>
      </form>
    </Sheet>
  );
}
