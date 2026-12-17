/** A custom journal's card id on Home and in groups: one card per journal. */
export const customJournalCard = (journalId: string) => `journal:${journalId}`;

/** The journal behind a card id, or null for any other card. */
export const customJournalOf = (card: string): string | null => (card.startsWith("journal:") ? card.slice(8) : null);
