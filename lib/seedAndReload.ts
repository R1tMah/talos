/**
 * The first-load grouping's run, then its results shown: the groups are read back before the
 * order with the marker is put in place. The marker is what ends `pending` (seedNeeded), so the
 * other way round there's a moment with the seeded order and the old groups, which is when
 * onboarding's dashboard step copies the layout into its draft: it then opened ungrouped.
 */
export async function seedAndReload({ run, reloadGroups, replaceOrder }: {
  run: () => Promise<string[] | null>;
  reloadGroups: () => Promise<boolean>;
  replaceOrder: (next: string[]) => void;
}): Promise<void> {
  const saved = await run();
  await reloadGroups().catch(() => false);
  if (saved) replaceOrder(saved);
}
