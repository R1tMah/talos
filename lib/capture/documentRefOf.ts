// No "use client": pure, so it's unit tested.

import type { DocumentRef } from "./Capture";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A path's document reference, checked (contract §1): absent is null; anything but a version id
 * of the right shape is refused. Whether the version is the user's and live is the database's
 * to say when it's linked (not_found), never assumed here.
 */
export function documentRefOf(raw: unknown): { ok: true; ref: DocumentRef | null } | { ok: false } {
  if (raw == null) return { ok: true, ref: null };
  if (typeof raw !== "object") return { ok: false };
  const { kind, id } = raw as { kind?: unknown; id?: unknown };
  if (kind !== "document_version" || typeof id !== "string" || !UUID.test(id)) return { ok: false };
  return { ok: true, ref: { kind, id: id.toLowerCase() } };
}
