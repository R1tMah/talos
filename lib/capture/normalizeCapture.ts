// No "use client": pure, so it's unit tested.

import type { Capture } from "./Capture";
import type { CaptureSource } from "./CaptureSource";
import { CAPTURE_LIMITS } from "./CAPTURE_LIMITS";
import { captureLink } from "./captureLink";
import { documentRefOf } from "./documentRefOf";

/** What a path hands over before normalizing. Missing fields are blank. */
export interface RawCapture {
  employer?: unknown;
  role?: unknown;
  url?: unknown;
  description?: unknown;
  location?: unknown;
  employmentType?: unknown;
  /** A library version picked for this job (9G-05); none for every path that doesn't offer one. */
  documentRef?: unknown;
}

export type CaptureField = "employer" | "role" | "url" | "description" | "location" | "employmentType" | "documentRef";

export type Normalized = { ok: true; capture: Capture } | { ok: false; field: CaptureField; error: string };

/**
 * The one way to make a capture (contract §2): short fields trimmed and otherwise kept as given,
 * the link through captureLink, the description verbatim. The first problem found is returned,
 * in the order of the fields.
 */
export function normalizeCapture(raw: RawCapture, source: CaptureSource): Normalized {
  const bad = (field: CaptureField, error: string): Normalized => ({ ok: false, field, error });
  for (const f of ["employer", "role", "url", "description", "location", "employmentType"] as const) {
    if (raw[f] != null && typeof raw[f] !== "string") return bad(f, `${f} must be text.`);
  }
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const employer = text(raw.employer).trim();
  const role = text(raw.role).trim();
  if (!employer) return bad("employer", "Organization is required.");
  if (!role) return bad("role", "Role is required.");
  if (employer.length > CAPTURE_LIMITS.name) return bad("employer", `Organization must be ${CAPTURE_LIMITS.name} characters or fewer.`);
  if (role.length > CAPTURE_LIMITS.name) return bad("role", `Role must be ${CAPTURE_LIMITS.name} characters or fewer.`);
  const link = captureLink(text(raw.url));
  if ("error" in link) return bad("url", link.error);
  const description = text(raw.description);
  if (description.length > CAPTURE_LIMITS.description) return bad("description", "The job description is over 200,000 characters.");
  const location = text(raw.location).trim();
  if (location.length > CAPTURE_LIMITS.location) return bad("location", "Location is over 200 characters.");
  const employmentType = text(raw.employmentType).trim();
  if (employmentType.length > CAPTURE_LIMITS.employmentType) return bad("employmentType", "Employment type is over 100 characters.");
  const doc = documentRefOf(raw.documentRef);
  if (!doc.ok) return bad("documentRef", "That document isn't one from your library.");
  return { ok: true, capture: { employer, role, url: link.url, description, location, employmentType, source, documentRef: doc.ref } };
}
