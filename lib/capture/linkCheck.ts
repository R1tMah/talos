// No "use client": pure, so it's unit tested.

import { captureLink } from "./captureLink";
import type { DuplicateCandidate } from "./DuplicateCandidate";
import { findCaptureDuplicates, type DuplicateMatch } from "./findCaptureDuplicates";

export type LinkCheck =
  | { state: "empty" }
  | { state: "invalid"; error: string }
  /** `url` is what will be saved; `matches` are live jobs with the same link (contract §3, exact). */
  | { state: "ok"; url: string; changed: boolean; matches: DuplicateMatch[] };

/**
 * The Add opportunity sheet's Link checked on its own, before an organization or role is typed:
 * how it will be saved, and which jobs already have it. Null candidates (not loaded, or the read
 * failed) give no matches; the save still runs the full check.
 */
export function linkCheck(text: string, candidates: readonly DuplicateCandidate[] | null): LinkCheck {
  const link = captureLink(text);
  if ("error" in link) return { state: "invalid", error: link.error };
  if (!link.url) return { state: "empty" };
  const matches = candidates ? findCaptureDuplicates({ employer: "", role: "", url: link.url }, candidates) : [];
  return { state: "ok", url: link.url, changed: link.url !== text.trim(), matches };
}
