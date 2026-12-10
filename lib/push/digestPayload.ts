import { clip } from "./clip";
import type { PushPayload } from "./types";

const SHOWN = 6;

/** The to-apply digest, one line per posting by company and role. Null when there's nothing to apply to. */
export function digestPayload(rows: { company: string; position: string }[]): PushPayload | null {
  if (!rows.length) return null;
  const lines = rows.slice(0, SHOWN).map((r) => clip(`${r.company} · ${r.position}`, 60));
  if (rows.length > SHOWN) lines.push(`and ${rows.length - SHOWN} more`);
  return {
    title: rows.length === 1 ? "1 job to apply to" : `${rows.length} jobs to apply to`,
    body: lines.join("\n"),
    tag: "digest",
    url: "/tabs/recruiting?tab=applications",
  };
}
