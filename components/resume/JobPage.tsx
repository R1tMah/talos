"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader, StatusPill } from "@/components/ui";
import { fmtDay } from "@/lib/date";
import { useJobTarget, type JobTarget } from "@/lib/resumeData";
import { CopyPrompt } from "./CopyPrompt";
import { JobAttachmentsSection } from "./JobAttachments";
import { JobDescriptionEditor, JobDescriptionSection } from "./JobDescription";
import { ResumeFilesSection } from "./ResumeFiles";
import s from "./resume.module.css";

const LIST = "/tabs/recruiting?tab=applications";

/**
 * One application or "to apply" item: its job description, Copy as prompt, resume files and attachments.
 * A to-apply item's files and attachments move to the application when it's marked applied. Works on a phone.
 */
export function JobPage({ kind, id }: { kind: JobTarget["kind"]; id: string }) {
  const { data, state, reload } = useJobTarget(kind, id);
  const [editing, setEditing] = useState(false);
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
      <section className={`card pad ${s.head}`}>
        <span>
          <span className="cell-main">{data.position}</span>
          <span className="cell-sub" style={{ display: "block" }}>
            {kind === "application" ? `Applied ${data.date ? fmtDay(data.date) : ""}` : `To apply · noted ${data.date ? fmtDay(data.date) : ""}`}
          </span>
        </span>
        {data.status && <StatusPill status={data.status} />}
      </section>

      <JobDescriptionSection target={data} onEdit={() => setEditing(true)} />
      {/* Near the top: the quick place for an interview packet, a photo, a note or a link. */}
      <JobAttachmentsSection owner={data} />
      <CopyPrompt target={data} />
      <section className={`card pad ${s.section}`} aria-label="Tailor resume">
        <div className={s.head}>
          <span className="label">Tailor resume</span>
          <Link className="btn btn-sm" href={kind === "application" ? `/tabs/applications/${data.id}/resume` : `/tabs/applications/to-apply/${data.id}/resume`}>
            Tailor resume
          </Link>
        </div>
        <p className={s.note}>On a laptop: start from a base, change bullets, pull in bank entries, then Copy LaTeX for Overleaf.</p>
      </section>
      <ResumeFilesSection owner={data} />
    </main>
  );
}
