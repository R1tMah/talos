"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { LinkedOpportunity } from "./Contact";
import type { ContactLoad } from "./ContactLoad";

/**
 * The jobs a contact is linked to, oldest link first, as opportunities_v1 has them now: stored
 * ids are resolved first, so a saved role that was applied for shows as the application. Links to
 * a removed job drop out (the link rows stay).
 */
export async function loadContactOpportunities(contactId: string, db: SupabaseClient<Database> = createClient()): Promise<ContactLoad<LinkedOpportunity[]>> {
  const links = await db.from("contact_opportunities").select("*").eq("contact_id", contactId).is("deleted_at", null).order("created_at").order("id");
  if (isMissingDbObject(links.error)) return { status: "unavailable" };
  if (links.error || !links.data) return { status: "failed", reason: "Couldn't read contact_opportunities." };
  if (!links.data.length) return { status: "ready", data: [] };

  const resolved = await db.rpc("resolve_opportunity_ids", { p_ids: links.data.map((l) => l.opportunity_id) });
  if (isMissingDbObject(resolved.error)) return { status: "unavailable" };
  if (resolved.error || !resolved.data) return { status: "failed", reason: "Couldn't read resolve_opportunity_ids." };
  const now = new Map(resolved.data.map((x) => [x.stored_id, x.opportunity_id]));

  const ids = [...new Set(now.values())];
  const opps = ids.length ? await db.from("opportunities_v1").select("id, organization, role, stage, application_id, to_apply_id").in("id", ids) : { data: [], error: null };
  if (opps.error || !opps.data) return { status: "failed", reason: "Couldn't read opportunities_v1." };
  const byId = new Map(opps.data.map((o) => [o.id, o]));

  const out: LinkedOpportunity[] = [];
  for (const l of links.data) {
    const id = now.get(l.opportunity_id);
    const o = id ? byId.get(id) : undefined;
    if (!id || !o) continue;
    out.push({
      linkId: l.id, relationship: l.relationship, opportunityId: id, organization: o.organization ?? "", role: o.role ?? "",
      stage: o.stage, applicationId: o.application_id, toApplyId: o.to_apply_id,
    });
  }
  return { status: "ready", data: out };
}
