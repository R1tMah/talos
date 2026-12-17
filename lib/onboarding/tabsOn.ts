import { ARCHIVABLE } from "@/lib/tabs";

/**
 * The tab picker's picks that match an archive: every archivable tab not in it. Saved after the
 * dashboard step so a return to the picker (Back, or a reload) shows what the editor left on, and
 * its Continue doesn't undo an archive or a restore made in the editor.
 */
export function tabsOn(archived: readonly string[]): string[] {
  return ARCHIVABLE.map((t) => t.key as string).filter((k) => !archived.includes(k));
}
