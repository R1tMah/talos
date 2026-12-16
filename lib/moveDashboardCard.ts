export function moveDashboardCard(ids: string[], from: number, to: number): string[] {
  if (from === to || !ids[from] || !ids[to]) return ids;
  const next = [...ids];
  const [card] = next.splice(from, 1);
  next.splice(to, 0, card);
  return next;
}
