import { ARCHIVABLE } from "@/lib/tabs";

/**
 * The tracker picks that match an archive: every archivable tab not in it. Remembered after the
 * dashboard screen's Continue, so a return there (Back, or a reload) opens on what was saved and the
 * first-log examples start from the trackers left on.
 */
export function tabsOn(archived: readonly string[]): string[] {
  return ARCHIVABLE.map((t) => t.key as string).filter((k) => !archived.includes(k));
}
