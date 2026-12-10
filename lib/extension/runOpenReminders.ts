import type { Outcome } from "./capture";
import type { ExtensionDb } from "./token";

/** The open reminders the popup offers to link a job to: id, text and due date only. */
export async function runOpenReminders(db: ExtensionDb): Promise<Outcome> {
  const { data, error } = await (db.rpc as unknown as (f: string) => Promise<{ data: unknown; error: { code?: string } | null }>)("extension_open_reminders");
  if (error || !Array.isArray(data)) {
    console.error("extension open_reminders:", error?.code ?? "no data");
    return { http: 500, body: { status: "error", error: "TALOS couldn't read your reminders. Try again." } };
  }
  return { http: 200, body: { status: "ok", reminders: data } };
}
