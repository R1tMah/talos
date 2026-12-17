/** `order` without these cards or their Once-in-a-while markers (a card inside a group has neither). */
export function removeFromOrder(order: string[], ids: string[]): string[] {
  const gone = new Set(ids.flatMap(id => [id, `@swap/${id}`]));
  return order.filter(id => !gone.has(id));
}
