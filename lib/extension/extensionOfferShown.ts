import type { DeviceKind } from "@/lib/onboarding/types";

/**
 * Whether the Applications screen offers the Chrome add-on: only on a computer (a phone can't run
 * it), while the Applications tracker is on, with no live token, and until it's dismissed on this
 * browser. Every fact must be known first (null is unknown), so it never flashes in and out.
 */
export function extensionOfferShown(f: {
  kind: DeviceKind | null;
  applicationsArchived: boolean | null;
  extensionToken: boolean | null;
  dismissed: boolean | null;
}): boolean {
  return f.kind === "computer" && f.applicationsArchived === false && f.extensionToken === false && f.dismissed === false;
}
