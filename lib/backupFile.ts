import { BACKUP_EXCLUDED } from "./backupExcluded";
import { BACKUP_TABLES } from "./backupTables";

type Rows = ReadonlyMap<string, readonly Record<string, unknown>[] | null>;

/**
 * The backup file: its metadata, then every table read. Says in the file itself what isn't
 * in it: excluded tables with why, tables left out because their read failed, sealed
 * letters' bodies, and Storage files. The caller decides whether to download with failures.
 */
export function backupFile(rows: Rows, exportedAt: Date, latestMigration: string | undefined) {
  const read = BACKUP_TABLES.flatMap((t) => {
    const r = rows.get(t);
    return r ? [[t, r] as const] : [];
  });
  const failed = BACKUP_TABLES.filter((t) => !rows.get(t));
  const letters = rows.get("future_letters");
  const sealed = letters ? letters.filter((l) => l.body == null).length : 0;
  return {
    app: "talos",
    format: 2,
    exported_at: exportedAt.toISOString(),
    latest_migration: latestMigration ?? null,
    restore: "TALOS has no restore. Nothing in the app reads this file back; it is a copy to keep, read, or load by hand.",
    counts: Object.fromEntries(read.map(([t, r]) => [t, r.length])),
    failed: failed.map((t) => ({ table: t, why: "Its read failed when this backup was made, and it was downloaded without it." })),
    excluded: Object.entries(BACKUP_EXCLUDED).map(([table, why]) => ({ table, why })),
    left_out: [
      ...(sealed
        ? [`future_letters.body of ${sealed} sealed ${sealed === 1 ? "letter" : "letters"}: a sealed letter's text can't be read by the app until it opens, by design. Their dates are here; body is null.`]
        : []),
      "Files in Storage (resume PDFs, job attachments, letter pictures): the rows that point to them are here, the files aren't.",
    ],
    tables: Object.fromEntries(read),
  };
}
