/**
 * The link the phone's "Finish on your laptop" card copies or emails: the setup checklist,
 * through /login so a signed-out laptop signs in first and then lands on it.
 */
export const laptopLink = (origin: string) => `${origin}/login?next=${encodeURIComponent("/settings/setup")}`;
