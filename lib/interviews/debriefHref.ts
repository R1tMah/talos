// No "use client": pure, so it's unit tested.

/** An existing event's page, opened straight into its debrief. */
export function debriefHref(callbackId: string): string {
  return `/tabs/callbacks/${encodeURIComponent(callbackId)}?debrief=1`;
}
