import type { ContactKind } from "./Contact";

/** The kinds, in picker order, with the word the screens show. Mirrors the migration's check. Optional on a contact. */
export const CONTACT_KINDS: readonly { key: ContactKind; label: string }[] = [
  { key: "recruiter", label: "Recruiter" },
  { key: "referral", label: "Referral" },
  { key: "alumni", label: "Alum" },
  { key: "hiring_manager", label: "Hiring manager" },
  { key: "other", label: "Other" },
];
