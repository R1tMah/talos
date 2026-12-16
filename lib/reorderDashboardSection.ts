// Keep hidden cards and other sections in their saved slots, including on partial loads.
export function reorderDashboardSection(order: string[], ids: string[]): string[] {
  const section = new Set(ids);
  const slots = [...new Set([...order, ...ids])];
  let index = 0;
  return slots.map(id => section.has(id) ? ids[index++] : id);
}
