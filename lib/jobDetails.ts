import type { JobTarget } from "./resumeData";

/** What the job page's Edit sheet edits. Reminders have no status or resume (null). */
export interface JobDetails {
  company: string;
  position: string;
  date: string;
  status: string | null;
  resume: string | null;
  link: string;
}

export const jobDetails = (t: JobTarget): JobDetails => ({
  company: t.company,
  position: t.position,
  date: t.date ?? "",
  status: t.status,
  resume: t.resume,
  link: t.postingUrl,
});
