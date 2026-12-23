/** What the library shows for a job a version was used for: its name now, and where its page is. */
export interface JobName {
  organization: string | null;
  role: string | null;
  applicationId: string | null;
  toApplyId: string | null;
}
