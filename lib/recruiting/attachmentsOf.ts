import type { AttachmentCounts } from "../jobAttachmentsData";
import type { OpportunityRow } from "./OpportunityRow";

/** An opportunity's paperclip count: its application's once applied, else its saved row's. */
export const attachmentsOf = (o: Pick<OpportunityRow, "applicationId" | "toApplyId">, counts: AttachmentCounts | null) =>
  o.applicationId ? counts?.applications[o.applicationId] : counts?.reminders[o.toApplyId!];
