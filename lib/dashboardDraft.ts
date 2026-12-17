import type { CardConfig } from "./homeCards";
import type { TrackerGroup } from "./trackerGroup";

/**
 * Everything one dashboard edit session can change, held on the client until Done saves it in one
 * call (save_dashboard_layout) and dropped on Cancel. `homeCards` is null when the picks couldn't be
 * read: the edit then leaves them alone. `archived` holds settings.archived_tabs keys.
 */
export interface DashboardDraft {
  order: string[];
  groups: TrackerGroup[];
  homeCards: CardConfig | null;
  archived: string[];
}
