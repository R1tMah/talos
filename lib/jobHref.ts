import type { JobTarget } from "./resumeData";

/** A job's page: an application's, or a to-apply item's. */
export const jobHref = (o: Pick<JobTarget, "kind" | "id">) =>
  o.kind === "application" ? `/tabs/applications/${o.id}` : `/tabs/applications/to-apply/${o.id}`;
