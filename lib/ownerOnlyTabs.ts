import type { TabKey } from "./tabs";

/**
 * Tabs only the owner has: everyone else's are always archived (the database keeps them so,
 * 20261213150000_talos_owner_only, 20261213160000_learning_behavioral_owner_only and
 * 20261231120000_github_tab) and no
 * screen, chat, connector tool or export offers them. Talos Improvements is the owner's checklist
 * for the app; beta users send ideas through Settings > Help > Send feedback. Learning and
 * Behavioral Mocks are model-heavy and unfinished, so they stay the owner's for now. GitHub
 * reads the owner's own commits with the server's token.
 */
export const OWNER_ONLY_TABS: readonly TabKey[] = ["talos", "learning", "behavioral", "github"];
