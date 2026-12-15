/**
 * Built-in Work and Content journals kept live for the owner alone beside Personal and
 * custom journals (new accounts only see Personal + custom journals in Journals and Settings).
 */
export const OWNER_JOURNALS = [
  { tab: "work", key: "journal", label: "Work" },
  { tab: "content", key: "content", label: "Content" },
] as const;
