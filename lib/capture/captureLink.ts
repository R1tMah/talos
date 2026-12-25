// No "use client": pure, so it's unit tested.

import { CAPTURE_LIMITS } from "./CAPTURE_LIMITS";

/**
 * A posting's link as typed, pasted or read from a tab, ready to save: trimmed, '' for none, and
 * "https://" put in front of a bare "jobs.example.com/…" (what a phone's share sheet often
 * gives). Only http(s) links up to 2,048 characters are taken.
 */
export function captureLink(text: string): { url: string } | { error: string } {
  const t = text.trim();
  if (!t) return { url: "" };
  const url = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : /^[^\s/]+\.[^\s/]+/.test(t) ? `https://${t}` : null;
  if (!url || !/^https?:\/\/\S+$/i.test(url)) return { error: "The link must be a web address (https://…)." };
  if (url.length > CAPTURE_LIMITS.url) return { error: "The link is over 2,048 characters." };
  return { url };
}
