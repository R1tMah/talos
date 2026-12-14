import { EXPORTS } from "./exports";
import type { ExportDef } from "./exports/ExportDef";
import type { Feature } from "./features/Feature";
import { shownUnlessOff } from "./features/shownUnlessOff";
import { OWNER_ONLY_TABS } from "./ownerOnlyTabs";

/**
 * The exports Settings > Export lists: not one whose switch is known to be off, and not the
 * owner's own tabs (lib/ownerOnlyTabs.ts) until is_owner() says this is the owner.
 */
export function shownExports(features: ReadonlySet<Feature> | null, owner: boolean | null): (typeof EXPORTS)[number][] {
  return EXPORTS.filter(
    (e: ExportDef) =>
      (!e.feature || shownUnlessOff(features, e.feature)) &&
      (owner || (!e.ownerOnly && !(e.archive && OWNER_ONLY_TABS.includes(e.archive)))),
  );
}
