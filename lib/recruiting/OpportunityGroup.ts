/**
 * The Applications list's groups. In progress gathers the assessment, interview and offer
 * stages; Unclassified is a status with no stage (contract §3: null is not "applied").
 */
export type OpportunityGroup = "saved" | "applied" | "in_progress" | "unclassified" | "closed";
