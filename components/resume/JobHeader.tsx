"use client";

import { StatusPill } from "@/components/ui";
import { fmtFullDay } from "@/lib/date";
import { linkHost } from "@/lib/linkHost";
import type { OpportunityDetail } from "@/lib/recruiting/useOpportunityDetail";
import { stageWords } from "@/lib/recruiting/stageWords";
import type { JobTarget } from "@/lib/resumeData";
import type { ListRow } from "@/lib/ownerLists";
import { statusColor } from "@/lib/statusColor";
import s from "./resume.module.css";

/**
 * The top of a job's page: role, link, where it stands (the user's own status as typed, and its
 * stage in plain words) and the dates it was saved and applied. The organization is the screen title.
 */
export function JobHeader({ job, detail, statuses }: { job: JobTarget; detail: OpportunityDetail | null; statuses: ListRow[] }) {
  const applied = job.kind === "application";
  const savedOn = applied ? detail?.savedOn : job.date;
  const dates = [savedOn && `Saved on ${fmtFullDay(savedOn)}`, applied && job.date && `Applied on ${fmtFullDay(job.date)}`].filter(Boolean);
  return (
    <div className={s.section}>
      <div className={s.head}>
        <span className="cell-main" style={{ minWidth: 0 }}>{job.position}</span>
        {job.status && <StatusPill status={job.status} color={statusColor(statuses, job.status)} />}
      </div>
      {detail && <span className={s.stage}>{stageWords(detail.stage, detail.closureReason)}</span>}
      {dates.length > 0 && <span className="cell-sub">{dates.join(" · ")}</span>}
      {job.resume && <span className="cell-sub">Resume: {job.resume}</span>}
      {/* Location and employment type go here once 9b-capture's loadOpportunityDetails lands. */}
      {job.postingUrl && (
        <a className={s.link} href={job.postingUrl} target="_blank" rel="noopener noreferrer">
          {linkHost(job.postingUrl)}
        </a>
      )}
    </div>
  );
}
