"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { OpportunityContact } from "./Contact";
import type { ContactLoad } from "./ContactLoad";
import { contactFrom } from "./contactFrom";
import { followUpFrom } from "./followUpFrom";
import { readFollowUpReminders } from "./readFollowUpReminders";
import { readLastContacts } from "./readLastContacts";

/**
 * The contacts linked to a job, oldest link first, from either of its application or to-apply
 * ids (applying changes nothing here), each with its last contact and open follow-up. Archived
 * contacts are included and flagged; removed ones aren't. Empty for an id that isn't the caller's.
 */
export async function loadOpportunityContacts(recordId: string, db: SupabaseClient<Database> = createClient()): Promise<ContactLoad<OpportunityContact[]>> {
  const links = await db.rpc("list_opportunity_contacts", { p_record_id: recordId });
  if (isMissingDbObject(links.error)) return { status: "unavailable" };
  if (links.error || !links.data) return { status: "failed", reason: "Couldn't read list_opportunity_contacts." };
  if (!links.data.length) return { status: "ready", data: [] };

  const ids = [...new Set(links.data.map((l) => l.contact_id))];
  const contacts = await db.from("contacts").select("*").in("id", ids).is("deleted_at", null);
  if (isMissingDbObject(contacts.error)) return { status: "unavailable" };
  if (contacts.error || !contacts.data) return { status: "failed", reason: "Couldn't read contacts." };
  const [last, reminders] = await Promise.all([readLastContacts(db, ids), readFollowUpReminders(db, contacts.data.map((c) => c.reminder_id))]);
  if (last === "missing") return { status: "unavailable" };
  if (!last) return { status: "failed", reason: "Couldn't read contact_interactions." };
  if (!reminders) return { status: "failed", reason: "Couldn't read reminders." };

  const byId = new Map(contacts.data.map((c) => [c.id, c]));
  const out: OpportunityContact[] = [];
  for (const l of links.data) {
    const c = byId.get(l.contact_id);
    if (!c) continue;
    out.push({ linkId: l.id, relationship: l.relationship, contact: contactFrom(c), lastContactOn: last.get(c.id) ?? null, followUp: followUpFrom(c.reminder_id, reminders) });
  }
  return { status: "ready", data: out };
}
