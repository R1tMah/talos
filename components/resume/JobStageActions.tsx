"use client";

import { useState } from "react";
import { FormSheet } from "@/components/FormSheet";
import { MarkApplied } from "@/components/MarkApplied";
import { ownerListField } from "@/components/ownerListField";
import { applicationsApi } from "@/lib/applicationsData";
import type { ListRow } from "@/lib/ownerLists";
import type { OpportunityDetail } from "@/lib/recruiting/useOpportunityDetail";
import type { JobTarget } from "@/lib/resumeData";
import { dataChanged, showToast } from "@/lib/undo";
import s from "./resume.module.css";

/**
 * The one thing to do next, by stage: Mark applied while saved, Change status once applied (a
 * closed-stage status closes it), Reopen once closed. Edit details is always there. Every
 * write logs an action, so each has Undo.
 */
export function JobStageActions({ job, detail, statuses, onEdit }: {
  job: JobTarget;
  detail: OpportunityDetail | null;
  statuses: ListRow[];
  onEdit: () => void;
}) {
  const [picking, setPicking] = useState<"change" | "reopen" | null>(null);
  const closed = detail?.stage === "closed";
  const closing = detail?.statuses.filter((x) => x.stage === "closed").map((x) => x.name) ?? [];
  const open = detail?.statuses.filter((x) => x.stage !== "closed").map((x) => x.name) ?? [];

  const save = async (status: string) => {
    if (status === job.status || !job.date) return;
    const r = await applicationsApi.update(job.id, { company: job.company, position: job.position, date: job.date, status, resumeName: job.resumeName });
    if (r.status !== "saved") return showToast({ text: "Failed", tone: "error" });
    dataChanged();
  };

  return (
    <div className={s.actions}>
      {job.kind === "reminder" ? (
        <MarkApplied item={job} primary />
      ) : closed ? (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => setPicking("reopen")} disabled={!detail}>
          Reopen
        </button>
      ) : (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => setPicking("change")}>
          Change status
        </button>
      )}
      {job.kind === "application" && closed && (
        <button type="button" className="btn btn-sm" onClick={() => setPicking("change")}>
          Change status
        </button>
      )}
      <button type="button" className="btn btn-sm" onClick={onEdit}>
        Edit details
      </button>

      {picking && (
        <FormSheet
          title={picking === "reopen" ? `Reopen ${job.company}` : `${job.company} · ${job.position}`}
          intro={picking === "reopen"
            ? "Pick the status it's back at."
            : closing.length ? `${closing.join(", ")} close${closing.length === 1 ? "s" : ""} it.` : undefined}
          submitLabel={picking === "reopen" ? "Reopen" : "Save status"}
          fields={[
            picking === "reopen"
              ? { name: "status", label: "Status", type: "select", options: open, placeholder: "Pick one", full: true }
              : ownerListField("status", statuses, { name: "status", label: "Status", full: true }),
          ]}
          initial={{ status: picking === "reopen" ? "" : job.status }}
          validate={(v) => (v.status ? null : "Pick a status.")}
          onClose={() => setPicking(null)}
          onSubmit={(v) => {
            setPicking(null);
            void save(String(v.status));
          }}
        />
      )}
    </div>
  );
}
