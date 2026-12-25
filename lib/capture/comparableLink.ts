/**
 * A link reduced to what tells two postings apart: no scheme, "www.", fragment or trailing
 * slash, host in lower case. The path and query keep their case, since job ids live there.
 * Null for no link, or one that doesn't parse.
 */
export function comparableLink(link: string | null | undefined): string | null {
  const t = link?.trim();
  if (!t) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    return `${u.host.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return null;
  }
}
