import type { TabExport } from "../exportTab";
import type { Feature } from "../features/Feature";
import type { TabKey } from "../tabs";

/**
 * One tab's export, everything its sheet and Settings > Export need. Each lives in its own
 * file in lib/exports and is listed once in lib/exports/index.ts.
 */
export interface ExportDef<K extends string = string> {
  /** Also names the CSV: talos-<key>-<date>.csv. */
  key: K;
  /** The sheet's title ("Export Weight") and the row in Settings > Export. */
  label: string;
  /** Settings > Export's heading this tab sits under. */
  group: string;
  /** The ordering note under the sheet's buttons and above the tab's section in Settings. */
  order: string;
  /**
   * Reads the tab's whole history itself, never what a screen has on hand, and throws when a
   * read fails: an ExportError's message is shown as is. `text` replaces the rows' markdown
   * for Copy (Weight's week-by-week log); CSV always comes from `table`.
   */
  load(o: { option?: boolean; progress?: (text: string) => void }): Promise<{ table: TabExport; text?: string }>;
  /** A switch, off each time the sheet opens, that loads with `option: true` ("Include PGN" for "PGN"). */
  option?: string;
  /** Another export the sheet can include as a second section and a second CSV (Weight's Lifts). */
  addon?: ExportDef;
  /** Archived tabs are greyed out in Settings > Export. */
  archive?: TabKey;
  /** Left out of Settings > Export while this switch is known to be off. */
  feature?: Feature;
  /** Left out of Settings > Export for anyone except the owner. */
  ownerOnly?: boolean;
  /** Why no screen has an Export button for it; the guard test needs one or the other. */
  settingsOnly?: string;
}
