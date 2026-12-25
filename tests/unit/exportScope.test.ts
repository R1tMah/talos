// Exports and Download backup read only the caller's rows because they read through the
// signed-in user's own session, where RLS applies (scripts/check-user-isolation.mjs proves the
// policies). A service-key or signed-as-user client here would make that the code's job.
// And every table Phase 9 added that holds what a user wrote is in the backup.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BACKUP_TABLES } from "@/lib/backupTables";

const ROOT = join(__dirname, "../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

const PHASE9_TABLES = [
  "application_status_stages", "opportunity_details", "documents", "document_versions", "opportunity_documents",
  "interview_events", "interview_event_changes", "prep_activity_types", "prep_entries",
  "contacts", "contact_opportunities", "contact_interactions", "resume_templates", "resume_entries", "inbox_scan",
];

describe("exports are the caller's own", () => {
  it("no export or the backup reads with the service key or a minted user token", () => {
    const files = [...readdirSync(join(ROOT, "lib/exports")).map((f) => `lib/exports/${f}`), "lib/backup.ts", "lib/screenExports.ts"];
    const offenders = files.filter((f) => /createAdminClient|serviceClientFor|userClient|utils\/supabase\/admin/.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it("Download backup carries every Phase 9 table", () => {
    expect(PHASE9_TABLES.filter((t) => !(BACKUP_TABLES as readonly string[]).includes(t))).toEqual([]);
  });
});
