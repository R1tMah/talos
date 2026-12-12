import type { TabKey } from "./tabs";

/**
 * Tabs only the owner has: everyone else's are always archived (the database keeps them so,
 * 20261213150000_talos_owner_only) and no screen offers them. Talos Improvements is the owner's
 * checklist for the app; beta users send ideas through Settings > Help > Send feedback.
 */
export const OWNER_ONLY_TABS: readonly TabKey[] = ["talos"];
