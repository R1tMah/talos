// No "use client": pure, so it's unit tested.

/**
 * The page that writes a debrief and creates its callback on Done. From a job page: `job` is the
 * job's record id (application or to-apply row), `org` its organization, `from` the page to go
 * back to.
 */
export function newDebriefHref(job?: { record: string; org: string; from: string }): string {
  if (!job) return "/tabs/callbacks/debrief";
  return `/tabs/callbacks/debrief?${new URLSearchParams({ job: job.record, org: job.org, from: job.from })}`;
}
