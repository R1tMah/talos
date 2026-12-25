const OWNER_ID = "440421a2-aa8b-4990-875e-f1433dd8be01";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Deletes a persona's account the way Settings > Delete account does: its files, every row it
 * owns (`delete_account_rows`, which refuses the owner too), then its sign-in. Making it again
 * runs sign-up provisioning afresh, the only way back to a new account: `provision_user` can't be
 * called directly. Refuses the owner's id and anything that isn't one before touching anything.
 * @param {{
 *   storagePaths: (userId: string) => Promise<{ bucket: string, path: string }[]>,
 *   removeFiles: (bucket: string, paths: string[]) => Promise<void>,
 *   deleteAccountRows: (userId: string, files: number) => Promise<Record<string, number>>,
 *   deleteUser: (userId: string) => Promise<void>,
 * }} db
 * @returns {Promise<{ rows: number, files: number }>}
 */
export async function resetPersonaAccount(db, userId) {
  if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("Refusing to reset: no persona id.");
  if (userId.toLowerCase() === OWNER_ID) throw new Error("Refusing to reset: that id is the owner's.");
  const files = await db.storagePaths(userId);
  const byBucket = Map.groupBy(files, (f) => f.bucket);
  for (const [bucket, list] of byBucket) {
    for (let i = 0; i < list.length; i += 100) await db.removeFiles(bucket, list.slice(i, i + 100).map((f) => f.path));
  }
  const counts = await db.deleteAccountRows(userId, files.length);
  await db.deleteUser(userId);
  return { rows: Object.values(counts).reduce((a, n) => a + Number(n), 0), files: files.length };
}
