import type { ContactListItem } from "../../contacts/Contact";
import type { ReminderRow } from "../../contacts/followUpFrom";
import type { InterviewEvent } from "../../interviews/InterviewEvent";
import type { OpportunityRow } from "../OpportunityRow";

/** What the overview reads. A null source is a tracker that's off, or a table this database doesn't have yet. */
export interface RecruitingOverviewData {
  opportunities: OpportunityRow[];
  /** The reminders set as opportunities' next actions, open or not, by id. */
  reminders: Map<string, ReminderRow>;
  events: InterviewEvent[] | null;
  contacts: ContactListItem[] | null;
  /** Live library documents (archived included). */
  documents: number | null;
}
