// No "use client": pure, so it's unit tested.

import { normalizeCapture } from "./capture/normalizeCapture";
import { STATUS_FOR, type EmailKind, type PendingUpdate } from "./inbox";

export interface InboxEditInput {
  kind: EmailKind;
  company: string;
  role: string;
}

export type InboxEditPatch = { kind: EmailKind; proposed_status: string; company?: string; role?: string | null };

/**
 * What "Edit" writes to a pending inbox update before it's applied. What happened sets the status
 * (STATUS_FOR, by its starting name, as the scan stores it). Organization and role are only
 * editable on an update that would add an application, and go through the capture contract's
 * normalizer; a blank role stays blank (apply_inbox_update saves it as "Unknown role").
 */
export function inboxEdit(u: Pick<PendingUpdate, "application_id">, edit: InboxEditInput): { ok: true; patch: InboxEditPatch } | { ok: false; error: string } {
  const base = { kind: edit.kind, proposed_status: STATUS_FOR[edit.kind] };
  if (u.application_id) return { ok: true, patch: base };
  const role = edit.role.trim();
  const n = normalizeCapture({ employer: edit.company, role: role || "Unknown role" }, "inbox");
  if (!n.ok) return { ok: false, error: n.error };
  return { ok: true, patch: { ...base, company: n.capture.employer, role: role ? n.capture.role : null } };
}
