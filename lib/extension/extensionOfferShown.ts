import type { DeviceKind } from "@/lib/onboarding/types";

/**
 * Whether the Applications screen links to the Chrome add-on: only on a computer (a phone can't
 * run it), while the Applications tracker is on, and with no live token (once connected, it's in
 * Settings). Every fact must be known first (null is unknown), so it never flashes in and out.
 */
export function extensionOfferShown(f: { kind: DeviceKind | null; applicationsArchived: boolean | null; extensionToken: boolean | null }): boolean {
  return f.kind === "computer" && f.applicationsArchived === false && f.extensionToken === false;
}
