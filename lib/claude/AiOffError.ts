/**
 * A Claude call refused because the owner switched this user's AI off (account_access.ai_enabled,
 * Settings > People). Thrown before any network call. Routes answer it with 403 and `message`;
 * crons skip the user.
 */
export class AiOffError extends Error {
  readonly status = 403;

  constructor() {
    super("AI features are off for this account.");
    this.name = "AiOffError";
  }
}
