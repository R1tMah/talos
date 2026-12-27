import type { CardNameChange } from "./CardNameChange";
import type { DashboardDraft } from "./dashboardDraft";
import type { CardConfig } from "./homeCards";
import { oneShotGroupChange } from "./oneShotGroupChange";
import type { TrackerGroup } from "./trackerGroup";
import { withCardNames } from "./withCardNames";

type Args = NonNullable<ReturnType<typeof oneShotGroupChange>>["args"];

/**
 * A group change away from Home, with any names given in the same sheet, as one
 * save_dashboard_layout call so both save or neither does. The names go on top of the picks as
 * `readHomeCards` reads them now, not as some screen last saw them, so nothing else in them is
 * lost; a read that throws saves nothing. Answers null when nothing saved, otherwise the saved
 * order and, when the names changed them, the saved picks.
 */
export async function saveOneShotGroup({ order, groups, change, names, readHomeCards, write }: {
  order: string[];
  groups: TrackerGroup[];
  change: (draft: DashboardDraft) => DashboardDraft;
  names: readonly CardNameChange[];
  readHomeCards: () => Promise<CardConfig>;
  write: (args: Args) => Promise<boolean>;
}): Promise<{ order: string[]; homeCards: CardConfig | null } | null> {
  let saved: CardConfig | null = null;
  if (names.length) {
    try {
      saved = await readHomeCards();
    } catch {
      return null;
    }
  }
  const named = saved && withCardNames(saved, names);
  const next = oneShotGroupChange(order, groups, (d) => ({ ...change(d), homeCards: named }), saved);
  if (!next) return { order, homeCards: null };
  try {
    if (!await write(next.args)) return null;
  } catch {
    return null;
  }
  return { order: next.order, homeCards: next.homeCards };
}
