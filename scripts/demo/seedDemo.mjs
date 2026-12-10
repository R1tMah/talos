const CHUNK = 500;

/**
 * Inserts the demo data, table by table in the order given, through `db.insert(table, rows)`.
 * Returns the rows written per table.
 */
export async function seedDemo(db, { tables }) {
  const written = {};
  for (const [table, rows] of tables) {
    for (let i = 0; i < rows.length; i += CHUNK) await db.insert(table, rows.slice(i, i + CHUNK));
    written[table] = rows.length;
  }
  return written;
}
