"use client";

import Link from "next/link";
import { useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader, StatusPill } from "@/components/ui";
import { fmtDay } from "@/lib/date";
import { useJobTarget, type JobTarget } from "@/lib/resumeData";
import { CopyPrompt } from "./CopyPrompt";
import { JobDescriptionEditor, JobDescriptionSection } from "./JobDescription";
import { ResumeFilesSection } from "./ResumeFiles";
import s from "./resume.module.css";

const LIST = "/tabs/recruiting?tab=applications";

/**
 * One application or "to apply" item: its job description, resume files (applications
 * only; a PDF is attached once it's been sent) and Copy as prompt. Works on a phone.
 */
export function JobPage({ kind, id }: { kind: JobTarget["kind"]; id: string }) {
  const { data, state, reload } = useJobTarget(kind, id);
  const [editing, setEditing] = useState(false);

  if (state === "missing" || state === "failed") {
    return (
      <main className="screen">
        <ScreenHeader title={kind === "application" ? "Application" : "To apply"} back={LIST} />
        <p className="faint">{state === "missing" ? "Not found." : "Failed."}</p>
      </main>
    );
  }
  if (!data) return <PageSkeleton />;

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

      {kind === "reminder" && data.applicationId && (
        <p className={s.note}>
          Applied since. <Link href={`/tabs/applications/${data.applicationId}`}>Open the application</Link>
        </p>
      )}

      <JobDescriptionSection target={data} onEdit={() => setEditing(true)} />
      <CopyPrompt target={data} />
      {kind === "application" ? (
        <ResumeFilesSection applicationId={data.id} />
      ) : (
        <p className={s.note}>Attach the resume PDF once you&apos;ve applied: mark it applied, then open the application.</p>
      )}
    </main>
  );
}
