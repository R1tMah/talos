import type { Outcome } from "./capture";
import type { ExtensionDb } from "./token";

/** The open to-apply items the popup offers to save a job onto: id, company, role and day noted only. */
export async function runOpenToApply(db: ExtensionDb): Promise<Outcome> {
  const { data, error } = await (db.rpc as unknown as (f: string) => Promise<{ data: unknown; error: { code?: string } | null }>)("extension_open_to_apply");
  if (error || !Array.isArray(data)) {
    console.error("extension open_to_apply:", error?.code ?? "no data");
    return { http: 500, body: { status: "error", error: "TALOS couldn't read your to-apply list. Try again." } };
  }
  return { http: 200, body: { status: "ok", items: data } };
}
