"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { fmtDay, logicalToday } from "@/lib/date";
import { activityTypeChoices } from "@/lib/prep/activityTypeChoices";
import { announceLoggedWrite } from "@/lib/recruiting/announceLoggedWrite";
import { dataChanged } from "@/lib/undo";
import type { PrepActivityType, PrepEntry } from "@/lib/prep/PrepEntry";
import { prepApi } from "@/lib/prep/prepApi";
import { prepEntryForm, type PrepEntryDraft } from "@/lib/prep/prepEntryForm";
import type { OpportunityChoice } from "@/lib/interviews/OpportunityChoice";
import { prepJobOf } from "@/lib/prep/prepJobOf";
import { loggedWriteProblem } from "@/lib/recruiting/loggedWriteProblem";
import s from "./prep.module.css";

// The job select's value for a stored link that matches no job now: saving leaves it as it is.
const KEEP = "keep";

/**
 * Log a preparation entry, or edit or remove one (each with Undo). Logging picks one of the
 * user's activities, or a suggestion, or a name typed (which becomes theirs in the same write).
 * Editing picks among their activities. `job`: the record id to start linked to (from a job's
 * page). Nothing here calls a model.
 */
export function PrepEntrySheet({ entry, job, types, jobs, onClose, onSaved }: {
  entry?: PrepEntry;
  job?: string;
  types: readonly PrepActivityType[];
  jobs: readonly OpportunityChoice[] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<PrepEntryDraft>(() => ({
    date: entry?.date ?? logicalToday(),
    activity: entry ? { id: entry.typeId } : null,
    minutes: entry?.durationMinutes != null ? String(entry.durationMinutes) : "",
    amount: entry?.quantity != null ? String(entry.quantity) : "",
    unit: entry?.unit ?? "",
    notes: entry?.notes ?? "",
    resources: entry?.resources ?? "",
  }));
  const [typed, setTyped] = useState("");
  // Undefined until the user picks: the starting job depends on the job list, which may still be loading.
  const [jobPick, setJobPick] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const startJob = entry
    ? (prepJobOf(entry.opportunityId, jobs ?? [])?.id ?? (entry.opportunityId ? KEEP : ""))
    : job ? (prepJobOf(job, jobs ?? [])?.id ?? "") : "";
  const jobValue = jobPick ?? startJob;
  const set = (patch: Partial<PrepEntryDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const live = types.filter((t) => !t.archived);
  const choices = activityTypeChoices(types);
  const pickedKey = draft.activity ? ("id" in draft.activity ? draft.activity.id : `name:${draft.activity.name}`) : null;

  const finish = (text: string, w: Awaited<ReturnType<typeof prepApi.remove>>) => {
    setBusy(false);
    if (w.status !== "saved") return setError(loggedWriteProblem(w, "entry"));
    announceLoggedWrite(text, w);
    // Everything that counts entries reloads: the list, the period summary, a job page.
    dataChanged();
    onSaved();
  };

  const save = async () => {
    const parsed = prepEntryForm(draft, live);
    if (!parsed.ok) return setError(parsed.error);
    setError(null);
    setBusy(true);
    const picked = jobs?.find((j) => j.id === jobValue) ?? null;
    const { activity, input } = parsed;
    const text = `${"id" in activity ? types.find((t) => t.id === activity.id)?.name ?? entry?.typeName ?? "Activity" : activity.name}, ${fmtDay(input.date)}`;
    if (!entry) return finish(text, await prepApi.log(activity, input, picked?.recordId ?? null));
    if (!("id" in activity)) return (setBusy(false), setError("Pick one of your activities."));
    finish(text, await prepApi.update(entry.id, activity.id, input, jobValue === startJob ? "keep" : picked ? picked.recordId : null));
  };

  const remove = async () => {
    if (!entry) return;
    setBusy(true);
    finish(`removed ${entry.typeName}, ${fmtDay(entry.date)}`, await prepApi.remove(entry.id));
  };

  if (removing && entry) {
    return (
      <Sheet title="Remove entry?" onClose={onClose}>
        <p className="sheet-intro">{entry.typeName}, {fmtDay(entry.date)}. You can undo this right after.</p>
        {error && <p role="alert" className={s.error}>{error}</p>}
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={() => setRemoving(false)}>Cancel</button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void remove()}>Remove</button>
        </div>
      </Sheet>
    );
  }

  // An archived activity still shows on the entry being edited, so saving doesn't move it.
  const editChoices = entry && !live.some((t) => t.id === entry.typeId)
    ? [...live, { id: entry.typeId, name: `${entry.typeName} (archived)` }]
    : live;

  return (
    <Sheet title={entry ? "Edit entry" : "Log preparation"} onClose={onClose}>
      <form onSubmit={(e) => (e.preventDefault(), void save())}>
        <div className="form">
          <label className="field">
            <span className="label">Date</span>
            <input className="input" type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} required />
          </label>

          {entry ? (
            <label className="field">
              <span className="label">Activity</span>
              <select className="input" value={pickedKey ?? ""} onChange={(e) => set({ activity: { id: e.target.value } })}>
                {editChoices.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          ) : (
            <fieldset className="field full" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="label" style={{ marginBottom: 6 }}>Activity</legend>
              {choices.length > 0 && (
                <div className={s.chips}>
                  {choices.map((c) => {
                    const key = c.id ?? `name:${c.name}`;
                    return (
                      <button key={key} type="button" className={`btn btn-sm ${s.chip}`} aria-pressed={pickedKey === key}
                        onClick={() => (setTyped(""), set({ activity: c.id ? { id: c.id } : { name: c.name } }))}>
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <input
                className="input"
                style={{ marginTop: "var(--s-2)" }}
                maxLength={60}
                placeholder={choices.length ? "Or type another activity" : "Type an activity"}
                aria-label={choices.length ? "Or type another activity" : "Activity"}
                value={typed}
                onChange={(e) => (setTyped(e.target.value), set({ activity: e.target.value.trim() ? { name: e.target.value } : null }))}
              />
            </fieldset>
          )}

          <label className="field">
            <span className="label">Minutes</span>
            <input className="input num" inputMode="numeric" placeholder="Optional" value={draft.minutes} onChange={(e) => set({ minutes: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">Amount</span>
            <input className="input num" inputMode="decimal" placeholder="Optional" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">Unit</span>
            <input className="input" maxLength={30} placeholder="e.g. piece, page" value={draft.unit} onChange={(e) => set({ unit: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">Job</span>
            <select className="input" value={jobValue} onChange={(e) => setJobPick(e.target.value)} disabled={!jobs && !startJob}>
              <option value="">No job</option>
              {startJob === KEEP && <option value={KEEP}>A job that was removed</option>}
              {(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}
            </select>
          </label>
          <label className="field full">
            <span className="label">Notes</span>
            <textarea className="input" rows={3} placeholder="Optional" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
          </label>
          <label className="field full">
            <span className="label">Resources</span>
            <textarea className="input" rows={2} placeholder="Links or titles, optional" value={draft.resources} onChange={(e) => set({ resources: e.target.value })} />
          </label>
        </div>
        {error && <p role="alert" className={s.error} style={{ marginTop: "var(--s-3)" }}>{error}</p>}
        <div className="sheet-actions">
          {entry && (
            <button type="button" className="btn btn-ghost" style={{ color: "var(--danger)", flex: "none" }} onClick={() => (setError(null), setRemoving(true))}>
              Remove
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{entry ? "Save" : "Log"}</button>
        </div>
      </form>
    </Sheet>
  );
}
