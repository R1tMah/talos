import { runCapture, validateCapture } from "@/lib/extension/capture";
import { preflight } from "@/lib/extension/cors";
import { handleExtension } from "@/lib/extension/http";

/**
 * The Chrome extension's save (spec: "Send this job to TALOS"). The proxy lets
 * /api/extension/* through without a session; the bearer token checked in handleExtension
 * guards the data, since the writes run with the service key.
 */
export async function POST(req: Request) {
  return handleExtension(req, (db, body) => {
    const v = validateCapture(body);
    return v.ok ? runCapture(db, v.input) : Promise.resolve({ http: 400, body: { status: "invalid", error: v.error } });
  });
}

export async function OPTIONS(req: Request) {
  return preflight(req);
}
