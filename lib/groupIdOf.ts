/** The group's uuid behind a dashboard card id, or null for an ordinary card. */
export const groupIdOf = (cardId: string): string | null => (cardId.startsWith("group:") ? cardId.slice(6) : null);
