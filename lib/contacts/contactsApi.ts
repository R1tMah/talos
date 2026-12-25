"use client";

// Contacts' writes (20261224220000_contacts). Each calls one database function, which logs
// public.actions; a saved write that changed something gets an Undo toast (announceWrite: a write
// of several rows is undone as one, newest first) and tells screens to reload. Rules and results
// are in docs/recruiting/contacts-contract.md. Toasts name kinds, never a person (lib/actionText.ts).

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database, Json } from "../database.types";
import { generalRemindersApi } from "../generalReminders";
import { announceWrite, dataChanged } from "../undo";
import type { ContactFollowUp, ContactKind, InteractionKind } from "./Contact";
import { parseContactWrite, type ContactWrite } from "./parseContactWrite";

type Db = SupabaseClient<Database>;

/** What the add/edit sheet sends. Blank optional fields are saved as none. */
export interface ContactFields {
  name: string;
  organization?: string | null;
  role?: string | null;
  kind?: ContactKind | null;
  email?: string | null;
  phone?: string | null;
  link?: string | null;
  notes?: string | null;
}

export interface InteractionFields {
  occurredOn: string;
  kind: InteractionKind;
  summary?: string | null;
  /** Any application or to-apply id of the job it was about, or null. */
  recordId?: string | null;
}

// The functions accept null for optional values; generated arg types say so only for some.
const orNull = (v: string | null | undefined) => (v ?? null) as string;

function settle(res: { data: Json | null; error: { code?: string } | null }, table: string, toast?: { table: string; row: Json | null }): ContactWrite {
  const w = parseContactWrite(res);
  if (w.status === "saved" && w.actionId) {
    announceWrite(toast?.table ?? table, { row: (toast ? toast.row : w.row) ?? undefined, action_id: w.actionId, action_ids: w.actionIds });
    dataChanged();
  }
  return w;
}

export const contactsApi = {
  add: async (f: ContactFields, db: Db = createClient()) => settle(await db.rpc("add_contact", {
    p_name: f.name, p_organization: orNull(f.organization), p_role: orNull(f.role), p_kind: orNull(f.kind),
    p_email: orNull(f.email), p_phone: orNull(f.phone), p_link: orNull(f.link), p_notes: orNull(f.notes),
  }), "contacts"),
  /** Saves every field as given: pass the ones not edited back unchanged. */
  update: async (contactId: string, f: ContactFields, db: Db = createClient()) => settle(await db.rpc("update_contact", {
    p_contact_id: contactId, p_name: f.name, p_organization: orNull(f.organization), p_role: orNull(f.role), p_kind: orNull(f.kind),
    p_email: orNull(f.email), p_phone: orNull(f.phone), p_link: orNull(f.link), p_notes: orNull(f.notes),
  }), "contacts"),
  /** Archived contacts leave the default list and pickers; links, conversations and an open follow-up stay. */
  archive: async (contactId: string, archived = true, db: Db = createClient()) =>
    settle(await db.rpc("archive_contact", { p_contact_id: contactId, p_archived: archived }), "contacts"),
  /** Soft delete; an open follow-up is dismissed in the same write, and one Undo brings back both. */
  remove: async (contactId: string, db: Db = createClient()) => settle(await db.rpc("remove_contact", { p_contact_id: contactId }), "contacts"),

  /**
   * A follow-up in the user's words, due when they pick (or undated): an ordinary reminder on
   * the Reminders screen, set as the contact's next planned action. `today` is the logical date.
   * Refused (invalid) while the contact has an open one: change it with `changeFollowUp`.
   */
  setFollowUp: async (contactId: string, body: string, due: string | null, today: string, db: Db = createClient()) => {
    const res = await db.rpc("set_contact_follow_up", { p_contact_id: contactId, p_body: body, p_due: orNull(due), p_date: today });
    const reminder = (res.data as { reminder?: Json } | null)?.reminder ?? null;
    return settle(res, "contacts", { table: "reminders", row: reminder });
  },
  /** Changes the follow-up's words or date (update_reminder, its own Undo); a long-term one keeps its "show from" day. */
  changeFollowUp: (f: ContactFollowUp, body: string, due: string | null) => generalRemindersApi.update(f.id, body, due, f.surface),
  /** Done, as on the Reminders screen: the contact then has no next action. No conversation is recorded for it. */
  completeFollowUp: (f: ContactFollowUp) => generalRemindersApi.complete(f.id),
  /** Dismisses the open follow-up (if any) and clears it from the contact; one Undo for both. */
  clearFollowUp: async (contactId: string, db: Db = createClient()) => settle(await db.rpc("clear_contact_follow_up", { p_contact_id: contactId }), "contacts"),

  /** Links to the job of any application or to-apply id. Already linked: `already_linked`, nothing written. */
  link: async (contactId: string, recordId: string, relationship: string | null = null, db: Db = createClient()) =>
    settle(await db.rpc("link_contact_opportunity", { p_contact_id: contactId, p_record_id: recordId, p_relationship: orNull(relationship) }), "contact_opportunities"),
  setRelationship: async (linkId: string, relationship: string | null, db: Db = createClient()) =>
    settle(await db.rpc("set_contact_link_relationship", { p_link_id: linkId, p_relationship: orNull(relationship) }), "contact_opportunities"),
  unlink: async (linkId: string, db: Db = createClient()) => settle(await db.rpc("unlink_contact_opportunity", { p_link_id: linkId }), "contact_opportunities"),

  /** Records a conversation. Never made for the user (not by completing a follow-up either). */
  addInteraction: async (contactId: string, f: InteractionFields, db: Db = createClient()) => settle(await db.rpc("add_contact_interaction", {
    p_contact_id: contactId, p_occurred_on: f.occurredOn, p_kind: f.kind, p_summary: orNull(f.summary), p_record_id: orNull(f.recordId),
  }), "contact_interactions"),
  /** Saves every field as given; recordId null unlinks the job. */
  updateInteraction: async (interactionId: string, f: InteractionFields, db: Db = createClient()) => settle(await db.rpc("update_contact_interaction", {
    p_interaction_id: interactionId, p_occurred_on: f.occurredOn, p_kind: f.kind, p_summary: orNull(f.summary), p_record_id: orNull(f.recordId),
  }), "contact_interactions"),
  removeInteraction: async (interactionId: string, db: Db = createClient()) =>
    settle(await db.rpc("remove_contact_interaction", { p_interaction_id: interactionId }), "contact_interactions"),
};
