"use client";

import { useState } from "react";
import { FormSheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { fmtFullDay, logicalToday } from "@/lib/date";
import { nextActionApi } from "@/lib/recruiting/nextActionApi";
import { useNextAction } from "@/lib/recruiting/useNextAction";
import type { JobTarget } from "@/lib/resumeData";
import { showToast } from "@/lib/undo";
import s from "./resume.module.css";

/**
 * The job's next action: the reminder linked to it, in the user's own words, with its date. Set
 * one, change it or mark it done; it's an ordinary reminder, so it also shows on Reminders.
 * `reminderId` undefined: the job's details are still loading.
 */
export function NextActionSection({ job, reminderId }: { job: JobTarget; reminderId: string | null | undefined }) {
  const { data, state, reload } = useNextAction(reminderId);
  const [editing, setEditing] = useState(false);
  const report = (r: { status: string }) => {
    if (r.status !== "saved") showToast({ text: "Failed", tone: "error" });
  };

  return (
    <section className={`card pad ${s.section}`} aria-label="Next action">
      <div className={s.head}>
        <span className="label">Next action</span>
        {state === "ready" && (
          <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
            {data ? "Change" : "Set"}
          </button>
        )}
      </div>
      {state === "failed" ? (
        <LoadFailed message="Couldn’t load the next action." onRetry={reload} />
      ) : state === "loading" || reminderId === undefined ? (
        <p className={s.note}>Loading…</p>
      ) : data ? (
        <div className={s.nextRow}>
          <span style={{ minWidth: 0 }}>
            <span className={s.clamp} style={{ display: "block" }}>{data.body}</span>
            <span className={s.meta}>{data.due ? `Due ${fmtFullDay(data.due)}` : "No date"}</span>
          </span>
          <button type="button" className="btn btn-sm" onClick={async () => report(await nextActionApi.complete(data))}>
            Done
          </button>
        </div>
      ) : (
        <p className={s.note}>None set.</p>
      )}

      {editing && (
        <FormSheet
          title={data ? "Change next action" : "Set next action"}
          fields={[
            { name: "body", label: "What’s next", full: true },
            { name: "due", label: "Date", type: "date" },
          ]}
          initial={{ body: data?.body ?? "", due: data?.due ?? "" }}
          validate={(v) => (String(v.body ?? "") ? null : "Say what’s next.")}
          onClose={() => setEditing(false)}
          onSubmit={async (v) => {
            setEditing(false);
            const body = String(v.body);
            const due = v.due ? String(v.due) : null;
            if (data && body === data.body && due === data.due) return;
            report(data ? await nextActionApi.change(data, body, due) : await nextActionApi.set(job, body, due, logicalToday()));
          }}
        />
      )}
    </section>
  );
}
