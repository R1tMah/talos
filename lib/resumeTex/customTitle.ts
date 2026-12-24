/** A custom section entry's section title (`custom:Publications` → "Publications"), or null for any other kind. */
export function customTitle(kind: string): string | null {
  return kind.startsWith("custom:") ? kind.slice("custom:".length) : null;
}
