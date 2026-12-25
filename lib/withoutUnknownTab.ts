import type { dashboardDraftChanges } from "./dashboardDraftChanges";

type LayoutArgs = NonNullable<ReturnType<typeof dashboardDraftChanges>>;

/**
 * The save again without the tracker switch a database refused as unknown, or null when the error
 * is anything else. A database that hasn't had a newer switch's migration yet (Preparation,
 * Contacts and Resume came in 20261225180000) says "could not archive prep: invalid"; leaving that
 * switch as it was beats failing the whole save, which on onboarding's dashboard step would stop
 * sign-up.
 */
export function withoutUnknownTab(args: LayoutArgs, message: string | undefined): LayoutArgs | null {
  const tab = /could not (?:archive|restore) (\w+): invalid/.exec(message ?? "")?.[1];
  if (!tab || (!args.p_archive.includes(tab) && !args.p_unarchive.includes(tab))) return null;
  return { ...args, p_archive: args.p_archive.filter((t) => t !== tab), p_unarchive: args.p_unarchive.filter((t) => t !== tab) };
}
