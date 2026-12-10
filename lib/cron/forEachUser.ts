export type UserOutcome<T> = { userId: string; ok: true; result: T } | { userId: string; ok: false; error: string };

/**
 * Runs a cron's work for each user in turn. A user whose run throws is reported and the
 * next one still runs: one person's broken settings never stop everyone's notifications.
 */
export async function forEachUser<T>(userIds: string[], run: (userId: string) => Promise<T>): Promise<UserOutcome<T>[]> {
  const out: UserOutcome<T>[] = [];
  for (const userId of userIds) {
    try {
      out.push({ userId, ok: true, result: await run(userId) });
    } catch (e) {
      out.push({ userId, ok: false, error: String((e as Error)?.message ?? e).slice(0, 300) });
    }
  }
  return out;
}
