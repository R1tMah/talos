// No "use client": pure, so it's unit tested.

/**
 * A posting's link as the owner typed or pasted it, ready to save: trimmed, '' for none, and
 * "https://" put in front of a bare "jobs.example.com/…" (what a phone's share sheet often
 * gives). The database takes only http(s) links up to 2,048 characters.
 */
export function jobLink(text: string): { url: string } | { error: string } {
  const t = text.trim();
  if (!t) return { url: "" };
  const url = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : /^[^\s/]+\.[^\s/]+/.test(t) ? `https://${t}` : null;
  if (!url || !/^https?:\/\/\S+$/i.test(url)) return { error: "The link must be a web address (https://…)." };
  if (url.length > 2048) return { error: "The link is over 2,048 characters." };
  return { url };
}
