// The email a future letter arrives in: the owner's words, untouched, with when they
// were written. Plain text and a simple HTML version (paragraphs kept, nothing styled away).
// Pictures sit where they were in the letter: inline images (cid:) in the HTML, a
// "[picture]" line in the plain text, and "[picture unavailable]" for one that couldn't
// be attached.

import { letterParts } from "@/lib/letters";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const longDate = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date(iso));

const paragraphsHtml = (text: string) =>
  text
    .split(/\n{2,}/)
    .filter((p) => p !== "")
    .map((p) => `<p style="margin:0 0 16px;white-space:pre-wrap">${esc(p)}</p>`)
    .join("");

/**
 * `pictures` maps a picture's stored path to the Content-ID it's attached under. A picture
 * not in it (not attached, or not this letter's own) reads "[picture unavailable]".
 */
export function renderLetter(letter: { body: string; written_at: string }, timeZone: string, appUrl: string, pictures?: ReadonlyMap<string, string>) {
  const written = longDate(letter.written_at, timeZone);
  const subject = `A letter from you, written ${written}`;
  const parts = letterParts(letter.body);
  const body = parts
    .map((p) => (p.kind === "text" ? p.text : pictures?.has(p.path) ? "[picture]" : "[picture unavailable]"))
    .join("\n");
  const text = `Written ${written}\n\n${body}\n\n—\nOpen it in Talos: ${appUrl}/tabs/letters\n`;
  const content = parts
    .map((p) => {
      if (p.kind === "text") return paragraphsHtml(p.text);
      const cid = pictures?.get(p.path);
      return cid
        ? `<p style="margin:0 0 16px"><img src="cid:${esc(cid)}" alt="Picture" style="display:block;max-width:100%;height:auto;border-radius:8px"></p>`
        : `<p style="margin:0 0 16px;font-family:-apple-system,Segoe UI,sans-serif;font-size:13px;color:#726c8f">[picture unavailable]</p>`;
    })
    .join("");
  const html =
    `<div style="font-family:Georgia,'Times New Roman',serif;font-size:17px;line-height:1.6;color:#1f1a33;max-width:600px;margin:0 auto;padding:24px">` +
    `<p style="margin:0 0 24px;font-family:-apple-system,Segoe UI,sans-serif;font-size:13px;color:#726c8f">Written ${esc(written)}</p>` +
    content +
    `<p style="margin:32px 0 0;font-family:-apple-system,Segoe UI,sans-serif;font-size:13px"><a href="${esc(appUrl)}/tabs/letters" style="color:#c2477f">Open it in Talos</a></p>` +
    `</div>`;
  return { subject, text, html };
}
