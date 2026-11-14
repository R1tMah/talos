"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
      <CopyPrompt target={data} />
      {kind === "application" ? (
        <ResumeFilesSection applicationId={data.id} />
      ) : (
        <p className={s.note}>Attach the resume PDF once you&apos;ve applied: mark it applied, then open the application.</p>
      )}
    </main>
  );
}
