import type { Change } from "@/lib/types";
import type { MissingField } from "../cards";
import type { JournalReceipt } from "../JournalReceipt";
import type { SavedView } from "../SavedView";
import type { AlsoSaved } from "./AlsoSaved";
import type { Resolved } from "./Resolved";

export type Commit =
  | {
      status: "saved";
      label: string;
      actionId: string | null;
      /** A follow-up the owner can take, shown as its own card (e.g. add the missing application). */
      offer?: { tool: string; resolved: Resolved; title: string; missing: MissingField[] };
      /** Further writes made by the same commit, each shown as its own saved card with its own Undo. */
      also?: AlsoSaved[];
      /** A Google Calendar event this commit created: Undo deletes it there (it isn't in the actions log). */
      googleEvent?: { calendarId: string; eventId: string };
      /**
       * Writes to make after this one, each through the normal commit path (its own Undo,
       * confirm card or failure). Save EOD uses it for tab entries (a run, a weigh-in).
       */
      then?: { tool: string; resolved: Resolved }[];
      /** A journal entry's receipt: destination and date, never the words. */
      journal?: JournalReceipt;
      /** How the saved card reads (lib/agent/SavedView.ts). */
      view?: SavedView;
    }
  | { status: "confirm"; title: string; changes: Change[]; tool: string; resolved: Resolved }
  /** Nothing written yet: a value is still needed (asked on a card, then committed again). */
  | { status: "missing"; title: string; missing: MissingField[]; tool: string; resolved: Resolved }
  | { status: "failed"; detail?: string };
