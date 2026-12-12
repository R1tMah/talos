import type { WatchKind } from "@/lib/watch/types";
import { DEFAULTS } from "./SourceForm";

/** A blank source of `kind` for the add form, its timezone the user's own; null for a kind that can't be added. */
export function newSource(kind: WatchKind, timezone: string) {
  const d = DEFAULTS[kind];
  if (!d) return null;
  const config: Record<string, unknown> = { ...d.config };
  if (config.timezone === "") config.timezone = timezone;
  return { kind, title: d.title, config, enabled: true, everyMinutes: d.every };
}
