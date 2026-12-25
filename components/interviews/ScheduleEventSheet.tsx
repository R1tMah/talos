"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { Segmented } from "@/components/ui";
import { eventDetailsFrom } from "@/lib/interviews/eventDetailsFrom";
import { interviewsApi } from "@/lib/interviews/interviewsApi";
import { loggedWriteProblem } from "@/lib/interviews/loggedWriteProblem";
import { logPastEvent } from "@/lib/interviews/logPastEvent";
import { mergeLoggedWrites } from "@/lib/interviews/mergeLoggedWrites";
import { whenFrom } from "@/lib/interviews/whenFrom";
import { announceLoggedWrite } from "@/lib/recruiting/announceLoggedWrite";
import { dataChanged } from "@/lib/undo";
import { EventDetailFields } from "./EventDetailFields";
import { EventField } from "./EventField";
import { EventWhenFields } from "./EventWhenFields";
import { KindSelect } from "./KindSelect";
import { OpportunitySelect } from "./OpportunitySelect";

/** A job the sheet is opened from (the job page): linked, its organization filled in. */
export interface FixedJob {
  recordId: string;
  organization: string;
}

type Mode = "upcoming" | "past";

/**
 * Add an event. "Upcoming" schedules one (time, zone, details, reminder; needs the events
 * migration). "Already happened" logs one the way callbacks always were, with score, outcome
 * and debrief: on a database without events it's the only mode, so the sheet is today's form.
 */
export function ScheduleEventSheet({
  kinds, userZone, today, canSchedule, job, onClose, onNotice,
}: {
  kinds: readonly string[];
  userZone: string | null;
  today: string;
  canSchedule: boolean;
  job?: FixedJob;
  onClose: () => void;
  /** A line for the screen after saving (no application for that company yet), or null. */
  onNotice?: (text: string | null) => void;
}) {
  const [mode, setMode] = useState<Mode>(canSchedule ? "upcoming" : "past");
  const [kind, setKind] = useState("Interview");
  const [company, setCompany] = useState(job?.organization ?? "");
  const [picked, setPicked] = useState<{ id: string; recordId: string } | null>(null);
  const [when, setWhen] = useState({ date: today, time: "", timeZone: userZone ?? "" });
  const [details, setDetails] = useState({ duration: "", roundLabel: "", meetingDetails: "", contactDetails: "", prepNotes: "" });
  const [remind, setRemind] = useState(false);
  const [reminderText, setReminderText] = useState("");
  const [past, setPast] = useState({ score: "", outcome: "", debrief: "" });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const recordId = job?.recordId ?? picked?.recordId ?? null;
  const label = `${kind.trim()}, ${company.trim() || job?.organization || "event"}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!kind.trim()) return setProblem("Pick a kind.");
    if (!company.trim() && !recordId) return setProblem("Organization is required.");
    setBusy(true);
    const problemText = mode === "upcoming" ? await schedule() : await logPast();
    setBusy(false);
    if (problemText) return setProblem(problemText);
    dataChanged();
    onClose();
  };

  const schedule = async () => {
    const w = whenFrom(when);
    if ("problem" in w) return w.problem;
    const d = eventDetailsFrom(details);
    if ("problem" in d) return d.problem;
    const res = await interviewsApi.schedule({ company: company.trim(), kind: kind.trim(), when: w, recordId, ...d });
    if (res.status !== "saved") return loggedWriteProblem(res);
    const callbackId = (res.row as { callback_id?: string } | null)?.callback_id;
    if (!remind || !callbackId) {
      announceLoggedWrite(label, res);
      return null;
    }
    const r = await interviewsApi.setReminder(callbackId, reminderText.trim() ? reminderText : label);
    if (r.status === "saved") announceLoggedWrite(label, mergeLoggedWrites(res, r));
    else {
      announceLoggedWrite(label, res);
      onNotice?.(`Scheduled, but the reminder wasn’t set: ${loggedWriteProblem(r)}`);
    }
    return null;
  };

  const logPast = async () => {
    const { write, linkProblem } = await logPastEvent({
      company: company.trim() || job?.organization || "",
      kind: kind.trim(),
      date: when.date || null,
      score: past.score.trim() || null,
      outcome: past.outcome.trim() || null,
      debrief: past.debrief,
      recordId,
    });
    if (write.status !== "saved") return loggedWriteProblem(write);
    announceLoggedWrite(label, write);
    if (linkProblem) onNotice?.(`Saved, but not linked to the job: ${loggedWriteProblem(linkProblem)}`);
    else if (!recordId && write.out.has_application === false) onNotice?.(`Saved. There's no application for ${company.trim()} yet.`);
    else onNotice?.(null);
    return null;
  };

  return (
    <Sheet title={mode === "upcoming" ? "Schedule an event" : "Log an event"} onClose={onClose}>
      <form onSubmit={submit}>
        {canSchedule && (
          <div style={{ marginBottom: "var(--s-3)" }}>
            <Segmented<Mode>
              options={[{ value: "upcoming", label: "Upcoming" }, { value: "past", label: "Already happened" }]}
              value={mode}
              onChange={(m) => (setMode(m), setProblem(null))}
            />
          </div>
        )}
        <div className="form">
          <EventField label="Kind">
            <KindSelect value={kind} onChange={setKind} choices={kinds} />
          </EventField>
          {job ? (
            <EventField label="Organization">
              <input className="input" value={job.organization} readOnly aria-readonly />
            </EventField>
          ) : (
            <EventField label="Organization">
              <input className="input" required={!recordId} maxLength={200} value={company} onChange={(e) => setCompany(e.target.value)} />
            </EventField>
          )}
          {canSchedule && !job && (
            <EventField label="Job (optional)" full>
              <OpportunitySelect
                value={picked?.id ?? ""}
                onChange={(c) => {
                  setPicked(c ? { id: c.id, recordId: c.recordId } : null);
                  if (c && !company.trim()) setCompany(c.organization);
                }}
              />
            </EventField>
          )}
          {mode === "upcoming" ? (
            <>
              <EventWhenFields value={when} onChange={setWhen} userZone={userZone} />
              <EventDetailFields value={details} onChange={setDetails} />
              <label className="field full">
                <span className="toggle">
                  <span className="label">Reminder on the day</span>
                  <button type="button" role="switch" className="switch" aria-checked={remind} aria-label="Reminder on the day" onClick={() => setRemind(!remind)} />
                </span>
              </label>
              {remind && (
                <EventField label="Reminder text" full>
                  <input className="input" maxLength={500} placeholder={label} value={reminderText} onChange={(e) => setReminderText(e.target.value)} />
                </EventField>
              )}
            </>
          ) : (
            <>
              <EventField label="Date">
                <input className="input num" type="date" value={when.date} onChange={(e) => setWhen({ ...when, date: e.target.value })} />
              </EventField>
              <EventField label="Score">
                <input className="input" maxLength={100} placeholder="Optional" value={past.score} onChange={(e) => setPast({ ...past, score: e.target.value })} />
              </EventField>
              <EventField label="Outcome" full>
                <input className="input" maxLength={200} placeholder="e.g. Rejected, Advanced" value={past.outcome} onChange={(e) => setPast({ ...past, outcome: e.target.value })} />
              </EventField>
              <EventField label="Debrief (optional)" full>
                <textarea className="input" rows={3} value={past.debrief} onChange={(e) => setPast({ ...past, debrief: e.target.value })} spellCheck autoCapitalize="sentences" />
              </EventField>
            </>
          )}
        </div>
        {problem && (
          <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>
            {problem}
          </p>
        )}
        <div className="sheet-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {mode === "upcoming" ? "Schedule" : "Save"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
