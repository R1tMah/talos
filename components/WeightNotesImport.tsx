"use client";

// Import from notes, on the Weight tab: paste the weight note from a notes app, see which lines
// are weigh-ins and which days are already logged, then Import. One Undo takes it all back.

import { useMemo, useState } from "react";
import { fmtDay, logicalToday } from "@/lib/date";
import { announceWeightImport } from "@/lib/announceWeightImport";
import { importWeighIns } from "@/lib/importWeighIns";
import { parseWeightNotes } from "@/lib/parseWeightNotes";
import type { WeightEntry } from "@/lib/types";
import { Sheet } from "./FormSheet";
import { pluralThousands } from "@/lib/pluralThousands";

const withYear = (iso: string) => `${fmtDay(iso)}, ${iso.slice(0, 4)}`;

export function WeightNotesImport({ existing, onClose }: { existing: WeightEntry[]; onClose: () => void }) {
  const [text, setText] = useState("");
  const [year, setYear] = useState<number | null>(null);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);

  const today = logicalToday();
  const parsed = useMemo(() => (text.trim() ? parseWeightNotes(text, { today, latestYear: year ?? undefined }) : null), [text, today, year]);

  const plan = useMemo(() => {
    if (!parsed) return null;
    const byDate = new Map(existing.map((e) => [e.date, e]));
    const fresh = parsed.entries.filter((e) => !byDate.has(e.date));
    const same = parsed.entries.filter((e) => byDate.get(e.date)?.lb === e.lb);
    const differ = parsed.entries
      .filter((e) => byDate.has(e.date) && byDate.get(e.date)!.lb !== e.lb)
      .map((e) => ({ entry: e, was: byDate.get(e.date)! }));
    const dates = parsed.entries.map((e) => e.date).sort();
    return { fresh, same, differ, first: dates[0], last: dates.at(-1), future: dates.filter((d) => d > today).length };
  }, [parsed, existing, today]);

  const writes = plan ? plan.fresh.length + (replace ? plan.differ.length : 0) : 0;
  const shownYear = year ?? (plan?.last ? +plan.last.slice(0, 4) : new Date().getFullYear());

  return (
    <Sheet title="Import from notes" onClose={onClose}>
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "0 0 var(--s-2)" }}>
        Copy your weight note and paste it here. Any line that starts with a date and has a weight is a weigh-in, like <span className="num">3/23 195.1</span>,{" "}
        <span className="num">Mon 3/24: 194.8 lbs</span> or <span className="num">March 25 194.6 (after the trip)</span>. Words after the weight become that day’s
        note. Other lines are left out, and you’ll see which.
      </p>
      <textarea
        className="input"
        rows={8}
        value={text}
        autoFocus
        placeholder={"3/23 195.1\n3/24 194.8\nWeek 1 average: 195.0\n3/30: 194.2 (after the trip)"}
        onChange={(e) => setText(e.target.value)}
        style={{ fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: "var(--t-xs)" }}
      />

      {parsed && plan && (
        <div style={{ fontSize: "var(--t-sm)", marginTop: "var(--s-2)", display: "grid", gap: "var(--s-2)" }}>
          {parsed.entries.length ? (
            <p className="num" style={{ margin: 0 }}>
              Found {pluralThousands(parsed.entries.length, "weigh-in")}, {withYear(plan.first!)} to {withYear(plan.last!)}.{" "}
              {plan.fresh.length ? `${pluralThousands(plan.fresh.length, "is", "are")} new.` : "None are new."}
              {plan.same.length ? ` ${pluralThousands(plan.same.length, "day")} already ${plan.same.length === 1 ? "has" : "have"} the same weight.` : ""}
            </p>
          ) : (
            <p role="alert" style={{ margin: 0, color: "var(--danger)" }}>
              No weigh-ins found. Each one needs a date at the start of its line and then the weight, like 3/23 195.1.
            </p>
          )}

          {parsed.yearGuessed && parsed.entries.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: "var(--s-2)", flexWrap: "wrap" }}>
              <span>Dates without a year end in</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <button type="button" className="btn btn-sm" aria-label="Earlier year" onClick={() => setYear(shownYear - 1)}>
                  −
                </button>
                <span className="num" aria-live="polite">{shownYear}</span>
                <button type="button" className="btn btn-sm" aria-label="Later year" onClick={() => setYear(shownYear + 1)}>
                  +
                </button>
              </span>
            </div>
          )}

          {plan.future > 0 && (
            <p role="alert" style={{ margin: 0, color: "var(--danger)" }}>
              {pluralThousands(plan.future, "weigh-in")} would land in the future. Check the year above.
            </p>
          )}

          {plan.differ.length > 0 && (
            <div>
              <label style={{ display: "flex", gap: "var(--s-2)", alignItems: "flex-start" }}>
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                <span>
                  {pluralThousands(plan.differ.length, "day")} already {plan.differ.length === 1 ? "has" : "have"} a different weight. Use the note’s{" "}
                  {plan.differ.length === 1 ? "number" : "numbers"} instead
                </span>
              </label>
              <ul className="faint num" style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {plan.differ.slice(0, 5).map(({ entry, was }) => (
                  <li key={entry.date}>
                    {fmtDay(entry.date)}: {was.lb.toFixed(1)} logged, {entry.lb.toFixed(1)} in the note
                  </li>
                ))}
                {plan.differ.length > 5 && <li>And {plan.differ.length - 5} more</li>}
              </ul>
            </div>
          )}

          {parsed.skipped.length > 0 && (
            <details className="import-columns">
              <summary>{pluralThousands(parsed.skipped.length, "line")} left out</summary>
              <ul className="faint" style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {parsed.skipped.slice(0, 50).map((s) => (
                  <li key={s.line}>
                    <span className="num">{s.text}</span>: {s.reason}
                  </li>
                ))}
                {parsed.skipped.length > 50 && <li>And {parsed.skipped.length - 50} more</li>}
              </ul>
            </details>
          )}
        </div>
      )}

      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!plan || !writes || busy || plan.future > 0}
          onClick={async () => {
            if (!plan) return;
            setBusy(true);
            const r = await importWeighIns(
              plan.fresh,
              replace ? plan.differ.map(({ entry, was }) => ({ id: was.id, entry: { ...entry, note: entry.note ?? was.note } })) : [],
            );
            setBusy(false);
            announceWeightImport(r);
            onClose();
          }}
        >
          {busy ? "Importing…" : writes ? `Import ${pluralThousands(writes, "weigh-in")}` : "Import"}
        </button>
      </div>
    </Sheet>
  );
}
