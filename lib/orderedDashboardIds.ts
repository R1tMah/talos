export function orderedDashboardIds(ids: string[], order: string[]): string[] {
  const remaining = new Set(ids);
  const saved = order.filter((id) => remaining.delete(id));
  return [...saved, ...remaining];
}
