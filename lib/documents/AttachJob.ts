/** A job "Use for jobs" offers for one version: who it is, and what it has of that kind already. */
export interface AttachJob {
  opportunityId: string;
  /** The application's id once applied, else the to-apply row's: what linking takes. */
  recordId: string;
  kind: "application" | "reminder";
  organization: string;
  role: string;
  stage: string | null;
  capturedOn: string | null;
  /** This exact version is linked to it already. */
  linkedHere: boolean;
  /** Names of its other documents of the same kind (the snapshot names), oldest first. */
  alsoHas: string[];
}
