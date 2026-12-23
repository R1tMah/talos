"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FormSheet, Sheet, type Field } from "@/components/FormSheet";
import { ownerListField } from "@/components/ownerListField";
import { applicationsApi } from "@/lib/applicationsData";
import type { Json } from "@/lib/database.types";
import { jobDetails } from "@/lib/jobDetails";
import { jobLink } from "@/lib/jobLink";
import { jobsApi } from "@/lib/jobsApi";
import { EMPLOYMENT_TYPES } from "@/lib/recruiting/EMPLOYMENT_TYPES";
import { loadOpportunityDetails } from "@/lib/recruiting/loadOpportunityDetails";
import { saveOpportunityDetails } from "@/lib/recruiting/saveOpportunityDetails";
import { remindersApi } from "@/lib/remindersData";
import type { JobTarget } from "@/lib/resumeData";
import { announceWrite, dataChanged, showToast } from "@/lib/undo";
import { useOwnerList } from "@/lib/useOwnerList";

const LIST = "/tabs/applications";

type DetailsLoad = Awaited<ReturnType<typeof loadOpportunityDetails>> | { status: "loading" };

/**
 * Everything about a job but its job description, from its page: organization, role, date,
 * link, location and employment type, and for an application its status and resume. Delete
 * removes an application or dismisses a to-apply item, with Undo. Location and employment type
 * live in opportunity_details: on a database without it they're left out, and when they fail
 * to load the rest stays editable, with a retry.
 */
export function JobDetailsSheet({ target, onClose }: { target: JobTarget; onClose: () => void }) {
  const router = useRouter();
  const { list: statuses } = useOwnerList("status");
  const app = target.kind === "application";
  const before = jobDetails(target);
  const title = app ? "Edit application" : "Edit role";
  const [details, setDetails] = useState<DetailsLoad>({ status: "loading" });

  const load = useCallback(async () => {
    setDetails({ status: "loading" });
    setDetails(await loadOpportunityDetails(target.id));
  }, [target.id]);
  useEffect(() => {
    load();
  }, [load]);

  if (details.status === "loading") {
    return (
      <Sheet title={title} onClose={onClose}>
        <p className="muted" aria-live="polite">Loading…</p>
      </Sheet>
    );
  }
  const shown = details.status === "ready" ? details.details : null;

  const fields: Field[] = [
    { name: "company", label: "Organization" },
    { name: "position", label: "Role" },
    ...(app ? [ownerListField("status", statuses, { name: "status", label: "Status" })] : []),
    { name: "date", label: app ? "Date applied" : "Date noted", type: "date" },
    { name: "link", label: "Link", placeholder: "Optional", full: true },
    ...(shown
      ? [
          { name: "location", label: "Location", placeholder: "Optional" },
          { name: "employmentType", label: "Employment type", placeholder: "Optional", suggestions: EMPLOYMENT_TYPES },
        ]
      : []),
    ...(app ? [{ name: "resume", label: "Resume", placeholder: "Optional", full: true }] : []),
  ];

  return (
    <FormSheet
      key={details.status}
      title={title}
      fields={fields}
      initial={{ ...before, resume: before.resume ?? "", location: shown?.location ?? "", employmentType: shown?.employmentType ?? "" }}
      intro={
        details.status === "failed" ? (
          <>
            Couldn&rsquo;t load location and employment type.{" "}
            <button type="button" className="btn btn-sm btn-ghost" onClick={load}>
              Try again
            </button>
          </>
        ) : undefined
      }
      confirmDelete
      validate={(v) => {
        if (!String(v.company ?? "")) return "Organization is required.";
        if (!String(v.position ?? "")) return "Role is required.";
        if (!v.date) return "Date is required.";
        if (String(v.location ?? "").length > 200) return "Location is over 200 characters.";
        if (String(v.employmentType ?? "").length > 100) return "Employment type is over 100 characters.";
        const link = jobLink(String(v.link ?? ""));
        return "error" in link ? link.error : null;
      }}
      onClose={onClose}
      onDelete={async () => {
        onClose();
        const r = app ? await applicationsApi.remove(target.id) : await remindersApi.dismiss(target.id);
        if (r.status !== "saved") return showToast({ text: "Failed", tone: "error" });
        router.push(LIST);
      }}
      onSubmit={async (v) => {
        onClose();
        const link = jobLink(String(v.link ?? ""));
        const after = {
          company: String(v.company), position: String(v.position), date: String(v.date),
          status: app ? String(v.status) : null, resume: app ? String(v.resume ?? "") || null : null,
          link: "url" in link ? link.url : before.link,
        };
        const r = await jobsApi.edit(target, before, after, { quiet: true });
        const ids = [...(r.actionIds ?? [])];
        let row = r.status === "saved" ? r.row : undefined;
        let table: string = app ? "applications" : "application_reminders";
        let detailsFailed = false;

        const next = { location: String(v.location ?? ""), employmentType: String(v.employmentType ?? "") };
        if (r.status === "saved" && shown && (next.location !== (shown.location ?? "") || next.employmentType !== (shown.employmentType ?? ""))) {
          const d = await saveOpportunityDetails(target.id, next);
          if (d.status === "saved" && d.actionId) {
            ids.push(d.actionId);
            if (!row) [row, table] = [d.row ?? undefined, "opportunity_details"];
          } else if (d.status !== "saved") detailsFailed = true;
        }

        if (ids.length) {
          announceWrite(table, { row: row as Json, action_id: ids[ids.length - 1], action_ids: ids });
          dataChanged();
        }
        if (r.status === "conflict") showToast({ text: `${after.company} ${after.position} is already on your to-apply list.`, tone: "error" });
        else if (r.status === "invalid") showToast({ text: r.detail, tone: "error" });
        else if (r.status !== "saved") showToast({ text: "Failed", tone: "error" });
        else if (detailsFailed) showToast({ text: "Saved, but not the location and employment type. Try again.", tone: "error" });
      }}
    />
  );
}
