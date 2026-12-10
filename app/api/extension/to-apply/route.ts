import { preflight } from "@/lib/extension/cors";
import { handleExtension } from "@/lib/extension/http";
import { runOpenToApply } from "@/lib/extension/runOpenToApply";

/** The popup's to-apply picker: the token's user's open to-apply items, after the token check. */
export async function POST(req: Request) {
  return handleExtension(req, (db) => runOpenToApply(db));
}

export async function OPTIONS(req: Request) {
  return preflight(req);
}
