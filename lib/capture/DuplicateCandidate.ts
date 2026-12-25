/** A live application or an open to-apply row, as the duplicate rule reads it. */
export interface DuplicateCandidate {
  kind: "application" | "reminder";
  id: string;
  company: string;
  position: string;
  link: string | null;
}
