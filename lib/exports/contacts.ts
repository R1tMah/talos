import { createClient } from "@/utils/supabase/client";
import { CONTACT_KINDS } from "../contacts/CONTACT_KINDS";
import { INTERACTION_KINDS } from "../contacts/INTERACTION_KINDS";
import { foldText } from "../contacts/foldText";
import { lastContactOn } from "../contacts/lastContactOn";
import { readFollowUpReminders } from "../contacts/readFollowUpReminders";
import { pageAll } from "../pageAll";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import { defineExport } from "./defineExport";
import { rowsOrThrow } from "./rowsOrThrow";

const s = (v: unknown) => (v == null ? "" : String(v));
const kindWord = (k: string | null) => CONTACT_KINDS.find((x) => x.key === k)?.label ?? "";
const whatWord = (k: string) => INTERACTION_KINDS.find((x) => x.key === k)?.label ?? k;

/**
 * Every contact not removed, by name (archived ones marked), with its jobs, open follow-up and
 * every live conversation, newest first. The user's own record: notes and summaries verbatim.
 * A database without contacts yet exports none rather than failing the combined export.
 */
export const contacts = defineExport({
  key: "contacts", label: "Contacts", group: "Recruiting", order: "by name", archive: "contacts",
  load: async () => {
    const db = createClient();
    const people = await db.from("contacts").select("*").is("deleted_at", null);
    if (isMissingDbObject(people.error)) return { table: { title: "Contacts", columns: [], rows: [] } };
    const list = rowsOrThrow(people);
    const [talkRows, linkRes, reminders] = await Promise.all([
      pageAll(
        (after, size) => {
          const q = db.from("contact_interactions").select("*").is("deleted_at", null).order("id").limit(size);
          return after ? q.gt("id", after) : q;
        },
        (r) => r.id,
      ),
      db.from("contact_opportunities").select("*").is("deleted_at", null).order("created_at"),
      readFollowUpReminders(db, list.map((c) => c.reminder_id)),
    ]);
    if (!talkRows) throw new Error("Couldn't read contact_interactions.");
    if (!reminders) throw new Error("Couldn't read reminders.");
    const talks = talkRows.sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at));
    const links = rowsOrThrow(linkRes);
    const stored = [...new Set(links.map((l) => l.opportunity_id))];
    const resolved = stored.length ? await db.rpc("resolve_opportunity_ids", { p_ids: stored }) : { data: [], error: null };
    const now = new Map(rowsOrThrow(resolved).map((x) => [x.stored_id, x.opportunity_id]));
    const ids = [...new Set(now.values())];
    const opps = ids.length ? rowsOrThrow(await db.from("opportunities_v1").select("id, organization, role").in("id", ids)) : [];
    const oppName = new Map(opps.map((o) => [o.id, `${s(o.organization)}, ${s(o.role)}`]));
    const openReminder = new Map([...reminders].filter(([, r]) => !r.done_at && !r.deleted_at));

    const rows = [...list]
      .sort((a, b) => foldText(a.name).localeCompare(foldText(b.name)) || a.id.localeCompare(b.id))
      .map((c) => {
        const mine = talks.filter((t) => t.contact_id === c.id);
        const jobs = links.filter((l) => l.contact_id === c.id).map((l) => oppName.get(now.get(l.opportunity_id) ?? ""))
          .filter((x): x is string => !!x);
        const f = c.reminder_id ? openReminder.get(c.reminder_id) : undefined;
        return {
          name: c.name, organization: s(c.organization), role: s(c.role), kind: kindWord(c.kind), email: s(c.email), phone: s(c.phone), link: s(c.link),
          last: s(lastContactOn(mine.map((t) => ({ occurredOn: t.occurred_on })))),
          followUp: f ? `${f.body}${f.due_date ? ` (due ${f.due_date})` : ""}` : "",
          jobs: jobs.join("; "), archived: c.archived_at ? "yes" : "",
          conversations: mine.map((t) => `${t.occurred_on} ${whatWord(t.kind)}${t.summary ? `: ${t.summary}` : ""}`).join("\n"),
          notes: s(c.notes),
        };
      });
    return {
      table: {
        title: "Contacts",
        columns: [
          { key: "name", label: "Name" }, { key: "organization", label: "Organization" }, { key: "role", label: "Role" }, { key: "kind", label: "Kind" },
          { key: "email", label: "Email" }, { key: "phone", label: "Phone" }, { key: "link", label: "Link" }, { key: "last", label: "Last contact" },
          { key: "followUp", label: "Follow-up" }, { key: "jobs", label: "Jobs" }, { key: "archived", label: "Archived" },
          { key: "conversations", label: "Conversations" }, { key: "notes", label: "Notes" },
        ],
        rows,
        entry: (r) => {
          const head = [r.organization, r.role, r.kind].filter(Boolean).join(", ");
          const lines = [
            `## ${r.name}${head ? ` (${head})` : ""}${r.archived ? " [archived]" : ""}`,
            ...[["Email", r.email], ["Phone", r.phone], ["Link", r.link], ["Last contact", r.last], ["Follow-up", r.followUp], ["Jobs", r.jobs]]
              .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
            ...(r.notes ? ["", r.notes] : []),
            ...(r.conversations ? ["", ...r.conversations.split("\n").map((l) => `- ${l}`)] : []),
          ];
          return lines.join("\n");
        },
      },
    };
  },
});
