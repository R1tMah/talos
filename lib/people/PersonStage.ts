/**
 * Where a person is in the beta, for display: derived from their stored status, invite and
 * account (`deriveStage`), never written back.
 */
export type PersonStage = "candidate" | "invited" | "signed_up" | "passed" | "disabled";

export const PERSON_STAGES: PersonStage[] = ["candidate", "invited", "signed_up", "passed", "disabled"];

export const PERSON_STAGE_LABELS: Record<PersonStage, string> = {
  candidate: "Candidate",
  invited: "Invited",
  signed_up: "Signed up",
  passed: "Passed",
  disabled: "Disabled",
};

export const PERSON_STAGE_TONE: Record<PersonStage, string> = {
  candidate: "",
  invited: "tag-2",
  signed_up: "tag-1",
  passed: "tag-outline",
  disabled: "tag-outline",
};
