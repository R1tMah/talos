/** What the Resume page's closed rows say about each tool. A part whose read failed is null. */
export interface ResumeSummary {
  templates: { count: number; updated: string | null } | null;
  bank: { entries: number; bullets: number; updated: string | null } | null;
  prompt: { custom: boolean } | null;
}
