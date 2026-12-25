"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { JobContactsSection } from "@/components/contacts/job/JobContactsSection";
import { JobDocumentsSection } from "@/components/documents/job/JobDocumentsSection";
import { LoadFailed } from "@/components/LoadFailed";
import { JobPrepSection } from "@/components/prep/JobPrepSection";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { useOpportunityDetail } from "@/lib/recruiting/useOpportunityDetail";
import { useJobTarget, type JobTarget } from "@/lib/resumeData";
import { useOwnerList } from "@/lib/useOwnerList";
import { JobAttachmentsSection } from "./JobAttachments";
import { JobDescriptionEditor, JobDescriptionSection } from "./JobDescription";
import { JobDetailsSheet } from "./JobDetailsSheet";
import { JobEventsSection } from "./JobEventsSection";
import { JobHeader } from "./JobHeader";
import { JobStageActions } from "./JobStageActions";
import { NextActionSection } from "./NextActionSection";
import { RemoveJobButton } from "./RemoveJobButton";
import { ResumeFilesSection } from "./ResumeFiles";
import { ResumeToolsSection } from "./ResumeToolsSection";
import { StatusHistorySection } from "./StatusHistorySection";
import s from "./resume.module.css";

const LIST = "/tabs/applications";

/**
 * One opportunity, saved or applied: where it stands and what to do next first, then what
 * happened, then the posting and materials, with resume tools folded away at the end. A
 * to-apply item's files and attachments move to the application when it's marked applied.
 */
export function JobPage({ kind, id }: { kind: JobTarget["kind"]; id: string }) {
  const { data, state, reload } = useJobTarget(kind, id);
  const detail = useOpportunityDetail(data);
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState(false);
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
        <ScreenHeader title={kind === "application" ? "Application" : "Saved role"} back={LIST} />
        {state === "missing" ? <p className="faint">Not found. It may have been deleted.</p> : <LoadFailed onRetry={reload} />}
      </main>
    );
  }
  if (!data || appliedAs) return <PageSkeleton />;

  if (editing) return <JobDescriptionEditor target={data} onDone={() => (setEditing(false), reload())} />;

  return (
    <main className="screen">
      <ScreenHeader title={data.company} back={LIST} />
      <section className={`card pad ${s.section}`} aria-label="Where it stands">
        <JobHeader job={data} detail={detail.data} statuses={statuses} />
        {detail.failed && <LoadFailed message="Couldn’t load its stage and history." onRetry={detail.reload} />}
        <JobStageActions job={data} detail={detail.data} statuses={statuses} onEdit={() => setDetails(true)} />
      </section>
      {details && <JobDetailsSheet target={data} onClose={() => setDetails(false)} />}

      {/* Not while its link is unknown: "None set" there would invite a second next action. */}
      {!detail.failed && <NextActionSection job={data} reminderId={detail.data ? detail.data.nextActionId : undefined} />}
      {kind === "application" && <JobEventsSection applicationId={data.id} />}
      <JobPrepSection job={data} />
      {detail.data && <StatusHistorySection history={detail.data.history} />}

      <JobDescriptionSection target={data} onEdit={() => setEditing(true)} />
      <JobContactsSection job={data} />
      <JobDocumentsSection job={data} />
      <JobAttachmentsSection owner={data} />
      <ResumeFilesSection owner={data} />
      <ResumeToolsSection job={data} />
      <RemoveJobButton job={data} fromSaved={!!detail.data?.savedOn} />
    </main>
  );
}
