"use client";

import { createClient } from "@/utils/supabase/client";
import { loadContacts } from "../../contacts/loadContacts";
import { readFollowUpReminders } from "../../contacts/readFollowUpReminders";
import { loadInterviewEvents } from "../../interviews/loadInterviewEvents";
import { isMissingDbObject } from "../isMissingDbObject";
import { loadOpportunities } from "../loadOpportunities";
import type { RecruitingOverviewData } from "./RecruitingOverviewData";

/**
 * Everything the overview shows, read at once, each source only when its tracker is among the
 * entry points. Null when any read fails: the screen offers Retry rather than a partial list
 * that could look like nothing is due.
 */
export async function loadRecruitingOverview(entries: readonly string[], today: string): Promise<RecruitingOverviewData | null> {
  const db = createClient();
  const none = Promise.resolve(null);
  const [opps, events, contacts, documents] = await Promise.all([
    loadOpportunities(),
    entries.includes("callbacks") ? loadInterviewEvents({ today }, db) : none,
    entries.includes("contacts") ? loadContacts(db) : none,
    entries.includes("resume") ? db.from("documents").select("id", { count: "exact", head: true }).is("deleted_at", null) : none,
  ]);
  if (!opps) return null;
  if (events?.status === "failed" || contacts?.status === "failed") return null;
  if (documents?.error && !isMissingDbObject(documents.error)) return null;
  const reminders = await readFollowUpReminders(db, opps.rows.map((o) => o.nextActionReminderId));
  if (!reminders) return null;
  return {
    opportunities: opps.rows,
    reminders,
    events: events?.status === "ready" ? events.data : null,
    contacts: contacts?.status === "ready" ? contacts.data : null,
    documents: documents && !documents.error ? documents.count ?? 0 : null,
  };
}
