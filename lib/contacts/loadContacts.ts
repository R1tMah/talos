"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { ContactListItem } from "./Contact";
import type { ContactLoad } from "./ContactLoad";
import { contactFrom } from "./contactFrom";
import { foldText } from "./foldText";
import { followUpFrom } from "./followUpFrom";
import { readFollowUpReminders } from "./readFollowUpReminders";
import { readLastContacts } from "./readLastContacts";

/**
 * Every contact not removed (archived ones flagged: the default list hides them), by name,
 * each with its last contact date and open follow-up.
 */
export async function loadContacts(db: SupabaseClient<Database> = createClient()): Promise<ContactLoad<ContactListItem[]>> {
  const { data, error } = await db.from("contacts").select("*").is("deleted_at", null);
  if (isMissingDbObject(error)) return { status: "unavailable" };
  if (error || !data) return { status: "failed", reason: "Couldn't read contacts." };
  const [last, reminders] = await Promise.all([readLastContacts(db), readFollowUpReminders(db, data.map((c) => c.reminder_id))]);
  if (last === "missing") return { status: "unavailable" };
  if (!last) return { status: "failed", reason: "Couldn't read contact_interactions." };
  if (!reminders) return { status: "failed", reason: "Couldn't read reminders." };
  const items = data.map((r) => ({ contact: contactFrom(r), lastContactOn: last.get(r.id) ?? null, followUp: followUpFrom(r.reminder_id, reminders) }));
  return { status: "ready", data: items.sort((a, b) => foldText(a.contact.name).localeCompare(foldText(b.contact.name)) || a.contact.id.localeCompare(b.contact.id)) };
}
