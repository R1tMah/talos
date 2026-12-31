import type { Feature } from "@/lib/features/Feature";
import type { SpendCategoryRow } from "@/lib/spending";
import type { ListRow } from "@/lib/ownerLists";
import type { CustomJournal } from "@/lib/journals";
import type { Db } from "./Db";
import type { LibFood } from "./food/LibFood";
import type { SavedMeal } from "./food/SavedMeal";
import type { SavedSpendRow } from "./spending/SavedSpendRow";

export interface Ctx {
  db: Db;
  text: string; // the owner's message, exactly as sent
  today: string; // logical date in the owner's timezone
  /** The owner's wall clock ("HH:MM") when the message came in; used to read "at 3" as the next 3. */
  clock?: string;
  meals: SavedMeal[];
  foods: LibFood[];
  /** Archived tab keys (settings.archived_tabs). Chat refuses to write to these. */
  archived?: ReadonlySet<string>;
  /** Whether this is the owner (is_owner()), for what an archived owner-only tab's refusal says. */
  owner?: boolean;
  /** The tab chip the owner picked for this message, if any: only its tools apply. */
  tab?: import("@/lib/tabs").ChatTab;
  /** Saved spendings (Finances > Spending), for log_saved_spend. */
  savedSpends?: SavedSpendRow[];
  /** The owner's spending categories (removed ones too), for log_spending. The starting list when unset. */
  spendCategories?: SpendCategoryRow[];
  /** The owner's application statuses (removed ones too). The starting list when unset. */
  statuses?: ListRow[];
  /** The owner's Recommendations categories (removed ones too). The starting list when unset. */
  experienceCategories?: ListRow[];
  /** The switches that are on (user_features). Tools in TOOL_FEATURE are offered only while theirs is; none when unset. */
  features?: ReadonlySet<Feature>;
  /** User-created custom journals (public.journals), for prefix routing and add_note. */
  customJournals?: CustomJournal[];
  /**
   * Told each journal entry's words a reading would save, so /api/chat can keep them out of
   * Chat history for an account with private journals on.
   */
  onJournalText?: (body: string) => void;
  /** The answer to Chat's "Which journal?" card: a destination key (lib/agent/journalDestinations.ts). */
  journal?: string;
  /** The day that card was asked on, so an entry picked after the 4am change keeps its day. */
  journalDate?: string;
}
