/**
 * The per-user feature switches, in Settings' order (public.feature_names(), migration
 * 20261212110000_user_features). All four (google, plaid, portfolio, custom_tools) are
 * only ever on for the owner (the database refuses them for anyone else,
 * feature_owner_only()).
 */
export const FEATURES = ["google", "plaid", "portfolio", "custom_tools"] as const;
export type Feature = (typeof FEATURES)[number];
export const OWNER_ONLY_FEATURES: readonly Feature[] = ["google", "plaid", "portfolio", "custom_tools"];
