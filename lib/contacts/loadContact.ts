"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { ContactDetail } from "./Contact";
import type { ContactLoad } from "./ContactLoad";
import { contactFrom } from "./contactFrom";
import { followUpFrom } from "./followUpFrom";
import { interactionFrom } from "./interactionFrom";
import { lastContactOn } from "./lastContactOn";
import { loadContactOpportunities } from "./loadContactOpportunities";
import { readFollowUpReminders } from "./readFollowUpReminders";

/** One contact's page: the contact, its live interactions newest first, open follow-up and live jobs. not_found when removed or not the caller's. */
export async function loadContact(contactId: string, db: SupabaseClient<Database> = createClient()): Promise<ContactLoad<ContactDetail>> {
  const c = await db.from("contacts").select("*").eq("id", contactId).is("deleted_at", null).maybeSingle();
  if (isMissingDbObject(c.error)) return { status: "unavailable" };
  if (c.error) return { status: "failed", reason: "Couldn't read contacts." };
  if (!c.data) return { status: "not_found" };

  const [interactions, reminders, opportunities] = await Promise.all([
    db.from("contact_interactions").select("*").eq("contact_id", contactId).is("deleted_at", null)
      .order("occurred_on", { ascending: false }).order("created_at", { ascending: false }),
    readFollowUpReminders(db, [c.data.reminder_id]),
    loadContactOpportunities(contactId, db),
  ]);
  if (interactions.error || !interactions.data) return { status: "failed", reason: "Couldn't read contact_interactions." };
  if (!reminders) return { status: "failed", reason: "Couldn't read reminders." };
  if (opportunities.status === "unavailable") return opportunities;
  if (opportunities.status !== "ready") return { status: "failed", reason: opportunities.status === "failed" ? opportunities.reason : "Couldn't read contact_opportunities." };

  const list = interactions.data.map(interactionFrom);
  return {
    status: "ready",
    data: { contact: contactFrom(c.data), interactions: list, lastContactOn: lastContactOn(list), followUp: followUpFrom(c.data.reminder_id, reminders), opportunities: opportunities.data },
  };
}
