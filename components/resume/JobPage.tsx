"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader, StatusPill } from "@/components/ui";
import { MarkAppliedSheet } from "@/components/MarkAppliedSheet";
import { fmtDay } from "@/lib/date";
import { linkHost } from "@/lib/linkHost";
import { useJobTarget, type JobTarget } from "@/lib/resumeData";
import { statusColor } from "@/lib/statusColor";
import { tailorHref } from "@/lib/tailorHref";
import { useOwnerList } from "@/lib/useOwnerList";
import { CopyPrompt } from "./CopyPrompt";
import { JobAttachmentsSection } from "./JobAttachments";
import { JobDescriptionEditor, JobDescriptionSection } from "./JobDescription";
import { JobDetailsSheet } from "./JobDetailsSheet";
import { ResumeFilesSection } from "./ResumeFiles";
import s from "./resume.module.css";

const LIST = "/tabs/recruiting?tab=applications";

/**
 * One application or "to apply" item: its details (Edit changes any of them), Tailor resume,
 * the job description, Copy as prompt, resume files and attachments. A to-apply item's files
 * and attachments move to the application when it's marked applied. Works on a phone.
 */
export function JobPage({ kind, id }: { kind: JobTarget["kind"]; id: string }) {
  const { data, state, reload } = useJobTarget(kind, id);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<"details" | "applied" | null>(null);
  const { list: statuses } = useOwnerList("status");
  const router = useRouter();
  // A reminder that's been applied lives on as its application (which took its job
  // description): go there, so edits never land on the closed reminder's copy.
  const appliedAs = kind === "reminder" ? data?.applicationId : null;
  useEffect(() => {
    if (appliedAs) router.replace(`/tabs/applications/${appliedAs}`);
  }, [appliedAs, router]);

  if (state === "missing" || state === "failed") {
    return (
      <main className="screen">
        <ScreenHeader title={kind === "application" ? "Application" : "To apply"} back={LIST} />
        <p className="faint">{state === "missing" ? "Not found." : "Failed."}</p>
      </main>
    );
  }
  if (!data || appliedAs) return <PageSkeleton />;

  if (editing) return <JobDescriptionEditor target={data} onDone={() => (setEditing(false), reload())} />;

  return (
    <main className="screen">
      <ScreenHeader title={data.company} back={LIST} />
      <section className={`card pad ${s.section}`} aria-label="Job">
        <div className={s.head}>
          <span style={{ minWidth: 0 }}>
            <span className="cell-main">{data.position}</span>
            <span className="cell-sub" style={{ display: "block" }}>
              {kind === "application" ? `Applied ${data.date ? fmtDay(data.date) : ""}` : `To apply · noted ${data.date ? fmtDay(data.date) : ""}`}
              {data.resume ? ` · ${data.resume}` : ""}
            </span>
          </span>
          {data.status && <StatusPill status={data.status} color={statusColor(statuses, data.status)} />}
        </div>
        {data.postingUrl && (
          <a className={s.link} href={data.postingUrl} target="_blank" rel="noopener noreferrer">
            {linkHost(data.postingUrl)}
          </a>
        )}
        <div className={s.actions}>
          <Link className="btn btn-sm btn-primary" href={tailorHref(data)}>
            Tailor resume
          </Link>
          {kind === "reminder" && (
            <button type="button" className="btn btn-sm" onClick={() => setSheet("applied")}>
              Mark applied
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => setSheet("details")}>
            Edit
          </button>
        </div>
      </section>
      {sheet === "details" && <JobDetailsSheet target={data} onClose={() => setSheet(null)} />}
      {/* Once applied, the page follows the item to its application (appliedAs above). */}
      {sheet === "applied" && <MarkAppliedSheet item={data} onClose={() => setSheet(null)} />}

      <JobDescriptionSection target={data} onEdit={() => setEditing(true)} />
      {/* Near the top: the quick place for an interview packet, a photo, a note or a link. */}
      <JobAttachmentsSection owner={data} />
      <CopyPrompt target={data} />
      <ResumeFilesSection owner={data} />
    </main>
  );
}
