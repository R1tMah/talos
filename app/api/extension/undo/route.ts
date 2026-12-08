import { runUndo } from "@/lib/extension/capture";
import { preflight } from "@/lib/extension/cors";
import { handleExtension } from "@/lib/extension/http";

/** The popup's Undo: reverts one extension capture by its action_id (extension_undo, built on chat's undo_action). */
export async function POST(req: Request) {
  return handleExtension(req, runUndo);
}

export async function OPTIONS(req: Request) {
  return preflight(req);
}
