// No "use client": pure, so it's unit tested.

/** A contact's link as an href: a bare "linkedin.com/in/…" opens over https. Anything that isn't http(s) isn't linked (null). */
export function contactLinkHref(link: string): string | null {
  if (/^https?:\/\//i.test(link)) return link;
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return null;
  return `https://${link}`;
}
