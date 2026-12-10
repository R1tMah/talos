import { preflight } from "@/lib/extension/cors";
import { handleExtension } from "@/lib/extension/http";
import { runOpenReminders } from "@/lib/extension/runOpenReminders";

/** The popup's reminder picker: the owner's open reminders, after the token check. */
export async function POST(req: Request) {
  return handleExtension(req, (db) => runOpenReminders(db));
}

export async function OPTIONS(req: Request) {
  return preflight(req);
}
