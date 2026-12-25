// No "use client": pure, so it's unit tested.

import { jobName } from "../contacts/jobName";

/** The Jobs fold's closed row: "Backend Engineer, Copperline +1", or "None linked". */
export function linkedJobsSummary(jobs: readonly { organization: string; role: string }[]) {
  if (!jobs.length) return "None linked";
  return jobs.length > 1 ? `${jobName(jobs[0])} +${jobs.length - 1}` : jobName(jobs[0]);
}
