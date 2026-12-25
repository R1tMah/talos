"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FullScreenEditor } from "@/components/Editor";
import { PageSkeleton } from "@/components/Skeleton";
import { eventKindChoices } from "@/lib/interviews/eventKindChoices";
import { saveNewDebrief } from "@/lib/interviews/saveNewDebrief";
import { useDebriefDraft, type DebriefDraft } from "@/lib/interviews/useDebriefDraft";
import { useInterviewEvents } from "@/lib/interviews/useInterviewEvents";
import { useOpportunityChoices } from "@/lib/interviews/useOpportunityChoices";
import { announceLoggedWrite } from "@/lib/recruiting/announceLoggedWrite";
import { dataChanged } from "@/lib/undo";
import { EventField } from "./EventField";
import { KindSelect } from "./KindSelect";
import { OpportunitySelect } from "./OpportunitySelect";

/** The job page this was opened from: its record id (application or to-apply row) and organization. */
export interface DebriefJob {
  record: string;
  org: string;
}

/**
 * A debrief for something that just happened, written first: the notes page opens with the cursor
 * in the text, and Done creates the callback with it. The text is kept on this device until then.
 */
export function NewDebriefEditor({ job, from }: { job: DebriefJob | null; from: string }) {
  const draft = useDebriefDraft(job ? `job:${job.record}` : "callbacks");
  if (!draft.ready) return <PageSkeleton />;
  return <Editor job={job} from={from} initial={draft.restored} write={draft.write} clear={draft.clear} />;
}

function Editor({
  job, from, initial, write, clear,
}: {
  job: DebriefJob | null;
  from: string;
  initial: DebriefDraft | null;
  write: (d: DebriefDraft) => void;
  clear: () => void;
}) {
  const router = useRouter();
  const ev = useInterviewEvents();
  // Linking to a job needs the events migration; without it log_callback links by organization.
  const canLink = ev.state.status === "ready";
  const choices = useOpportunityChoices(canLink);
  const [organization, setOrganization] = useState(initial?.organization ?? job?.org ?? "");
  const [kind, setKind] = useState(initial?.kind ?? "Interview");
  const [date, setDate] = useState<string | null>(initial?.date ?? null);
  const [text, setText] = useState(initial?.text ?? "");
  // Until the user picks, the job is the one the page was opened from.
  const [jobId, setJobId] = useState<string | null>(initial?.jobId ?? null);
  const [jobTouched, setJobTouched] = useState(!!initial?.jobId);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const list = Array.isArray(choices) ? choices : [];
  const picked = jobTouched ? list.find((c) => c.id === jobId) ?? null : job ? list.find((c) => c.ids.includes(job.record)) ?? null : null;
  const recordId = canLink ? picked?.recordId ?? (job && !jobTouched ? job.record : null) : null;
  const kinds = eventKindChoices(ev.state.status === "ready" ? ev.state.events.map((e) => e.kind) : []);
  const day = date ?? ev.today;

  useEffect(() => {
    write({ organization, kind, date, text, jobId: jobTouched ? jobId : null });
  }, [write, organization, kind, date, text, jobId, jobTouched]);

  const leave = () => (window.history.length > 1 ? router.back() : router.replace(from));

  const done = async () => {
    if (busy) return;
    // Nothing written: nothing to save, so Done just leaves.
    if (!text.trim()) {
      clear();
      return leave();
    }
    setBusy(true);
    const res = await saveNewDebrief({
      organization, kind, date: day, text, recordId, jobOrganization: picked?.organization ?? (recordId ? job?.org ?? null : null),
    });
    setBusy(false);
    if ("problem" in res) return setProblem(res.problem);
    clear();
    // One toast, so its Undo stays on screen: a link that failed is said in it.
    announceLoggedWrite(res.linkProblem ? `${res.label}, not linked to the job (${res.linkProblem})` : res.label, res.write);
    dataChanged();
    // Replace, so Back from the new callback goes to where Add debrief was tapped, not to an empty editor.
    router.replace(res.callbackId ? `/tabs/callbacks/${res.callbackId}` : from);
  };

  return (
    <FullScreenEditor
      className="debrief-editor"
      title="New debrief"
      value={text}
      placeholder="Debrief"
      onChange={(v) => (setText(v), setProblem(null))}
      onDone={done}
      focus
      left={
        <button type="button" className="btn btn-ghost btn-sm" onClick={leave} aria-label="Close (the draft is kept on this device)">
          Close
        </button>
      }
      fields={
        <>
          <div className="debrief-fields">
            <EventField label="Organization">
              <input
                className="input"
                maxLength={200}
                value={organization}
                onChange={(e) => (setOrganization(e.target.value), setProblem(null))}
              />
            </EventField>
            {canLink && choices !== "failed" && (list.length > 0 || choices === null) && (
              <EventField label="Job (optional)">
                <OpportunitySelect
                  choices={choices}
                  value={picked?.id ?? ""}
                  onChange={(c) => {
                    setJobTouched(true);
                    setJobId(c?.id ?? null);
                    if (c && !organization.trim()) setOrganization(c.organization);
                  }}
                />
              </EventField>
            )}
            <EventField label="Kind">
              <KindSelect value={kind} onChange={(k) => (setKind(k), setProblem(null))} choices={kinds} />
            </EventField>
            <EventField label="Date">
              <input className="input num" type="date" value={day} onChange={(e) => setDate(e.target.value || null)} />
            </EventField>
          </div>
          {problem && (
            <p role="alert" className="debrief-problem">
              {problem}
            </p>
          )}
        </>
      }
    />
  );
}
