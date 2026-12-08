import type { JobDetails } from "./jobDetails";

/**
 * Which writes an application's edit needs: update_application for its own fields, and
 * set_application_link for the link. Only what changed, so editing one thing logs one action.
 */
export function jobWrites(before: JobDetails, after: JobDetails): { details: boolean; link: boolean } {
  const blank = (v: string | null) => v || "";
  return {
    details:
      before.company !== after.company || before.position !== after.position || before.date !== after.date ||
      before.status !== after.status || blank(before.resume) !== blank(after.resume),
    link: before.link !== after.link,
  };
}
