import type { JobTarget } from "./resumeData";

/** What the job page's Edit sheet edits. Reminders have no status (null). */
export interface JobDetails {
  company: string;
  position: string;
  date: string;
  status: string | null;
  /** Not edited: carried so saving the sheet keeps it (see JobTarget.resumeName). */
  resumeName: string | null;
  link: string;
}

export const jobDetails = (t: JobTarget): JobDetails => ({
  company: t.company,
  position: t.position,
  date: t.date ?? "",
  status: t.status,
  resumeName: t.resumeName,
  link: t.postingUrl,
});
