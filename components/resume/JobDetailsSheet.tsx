"use client";

import { useRouter } from "next/navigation";
import { FormSheet, type Field } from "@/components/FormSheet";
import { ownerListField } from "@/components/ownerListField";
import { applicationsApi } from "@/lib/applicationsData";
import { jobDetails } from "@/lib/jobDetails";
import { jobLink } from "@/lib/jobLink";
import { jobsApi } from "@/lib/jobsApi";
import { remindersApi } from "@/lib/remindersData";
import type { JobTarget } from "@/lib/resumeData";
import { showToast } from "@/lib/undo";
import { useOwnerList } from "@/lib/useOwnerList";

const LIST = "/tabs/recruiting?tab=applications";

/**
 * Everything about a job but its job description, from its page: company, position, date,
 * link, and for an application its status and resume. Delete removes an application or
 * dismisses a to-apply item, with Undo.
 */
export function JobDetailsSheet({ target, onClose }: { target: JobTarget; onClose: () => void }) {
  const router = useRouter();
  const { list: statuses } = useOwnerList("status");
  const app = target.kind === "application";
  const before = jobDetails(target);

  const fields: Field[] = [
    { name: "company", label: "Company" },
    { name: "position", label: "Position" },
    ...(app ? [ownerListField("status", statuses, { name: "status", label: "Status" })] : []),
    { name: "date", label: app ? "Date applied" : "Date noted", type: "date" },
    { name: "link", label: "Link", placeholder: "Optional", full: true },
    ...(app ? [{ name: "resume", label: "Resume", placeholder: "Optional", full: true }] : []),
  ];

  return (
    <FormSheet
      title={app ? "Edit application" : "Edit role"}
      fields={fields}
      initial={{ ...before, resume: before.resume ?? "" }}
      confirmDelete
      validate={(v) => {
        if (!String(v.company ?? "")) return "Company is required.";
        if (!String(v.position ?? "")) return "Position is required.";
        if (!v.date) return "Date is required.";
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
        const r = await jobsApi.edit(target, before, after);
        if (r.status === "conflict") showToast({ text: `${after.company} ${after.position} is already on your to-apply list.`, tone: "error" });
        else if (r.status === "invalid") showToast({ text: r.detail, tone: "error" });
        else if (r.status !== "saved") showToast({ text: "Failed", tone: "error" });
      }}
    />
  );
}
