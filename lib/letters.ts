// Future Letters: the dates. A letter unlocks on its delivery date at the time of day
// it was sealed (sealed at 10:32 PM, it opens at 10:32 PM that day). Device clock.

import { fromISO, todayISO } from "./date";

/** `date` (YYYY-MM-DD) at `at`'s time of day. */
export function atTimeOf(date: string, at: Date): Date {
  const d = fromISO(date);
  d.setHours(at.getHours(), at.getMinutes(), at.getSeconds(), 0);
  return d;
}

/** When a letter sealed at `sealedAt` for `date` unlocks. */
export const unlockAt = (date: string, sealedAt = new Date()) => atTimeOf(date, sealedAt);

/** When an imported letter was written: its date at this time of day, never later than now. */
export function writtenAt(date: string | null, now = new Date()): Date {
  if (!date) return now;
  const d = atTimeOf(date, now);
  return d > now ? now : d;
}

/**
 * A Ctrl+A copy of a FutureMe letter page also picks up the page around the letter: the
 * site menu and the letter's details above it (dates, word count, recipients, ending in
 * "Visibility: Private"), and the "Share letter" / privacy panel and footer below it.
 * Both are cut, so only the letter is sealed. Text without them is returned unchanged.
 */
export function stripFutureMeChrome(text: string): string {
  let out = text;
  const tail = out.match(/\n[ \t]*Share letter[ \t]*\n[\s\S]*?Generate a unique URL where your friends and family can read your letter/);
  if (tail?.index != null) out = out.slice(0, tail.index);
  // The header only counts near the top, and only with FutureMe's own labels.
  const head = out.slice(0, 1500).match(/Recipients:[\s\S]*?\n[ \t]*Visibility:[ \t]*\n?[ \t]*(?:Private|Public)[ \t]*\n/);
  if (head?.index != null) out = out.slice(head.index + head[0].length);
  return out === text ? text : out.trim();
}

export interface SealInput {
  body: string;
  deliverDate: string;
  writtenDate: string | null;
}

/** Why a letter can't be sealed yet, or null. */
export function sealProblem(v: SealInput, now = new Date()): string | null {
  if (!v.body.trim()) return "The letter is empty.";
  if (!v.deliverDate) return "Pick when it unlocks.";
  if (v.writtenDate && v.writtenDate > todayISO()) return "The written date can't be in the future.";
  if (unlockAt(v.deliverDate, now) <= now) return "Pick a later date: it has to unlock in the future.";
  return null;
}

/** Why a sealed letter can't move to `date`, or null. Later only: no early peeks. */
export function postponeProblem(current: Date, date: string): string | null {
  if (!date) return "Pick a date.";
  return atTimeOf(date, current) <= current ? "A sealed letter can only be pushed later." : null;
}

/** "in 3 days", "in 2 months", "in 4 years", "today". */
export function untilText(when: Date, now = new Date()): string {
  const days = Math.round((when.getTime() - now.getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  if (days < 60) return `in ${days} days`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `in ${months} months`;
  return `in ${Math.round(days / 365.25)} years`;
}

// ---- Pictures ---------------------------------------------------------------------------
//
// A picture sits in a letter's body as a line of its own: [[picture:<path>]] once sealed, the
// path of its file in the private letter-pictures bucket, readable only once the letter is open
// (migrations 20261127100000, 20261212100000). The path is <user id>/<letter id>/<file>.jpg,
// or <letter id>/<file>.jpg for pictures sealed before folders were per user. While it's being
// written it's [[picture:<n>]], n numbering the writer's pictures 1, 2, … for display only.

export const LETTER_PICTURES_BUCKET = "letter-pictures";
export const MAX_PICTURES = 10;
export const MAX_PICTURE_BYTES = 10 * 1024 * 1024; // before downscaling

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** A stored marker. Same shape as the migration's insert policy and picture count. */
const STORED = new RegExp(`\\[\\[picture:((?:${UUID}/)?${UUID}/[A-Za-z0-9_-]{1,64}\\.jpg)\\]\\]`, "g");
/** A marker in the writer, before sealing. */
const DRAFT = /\[\[picture:(\d{1,4})\]\]/g;

export type LetterPart = { kind: "text"; text: string } | { kind: "picture"; path: string };

/**
 * A body as text and pictures, in order. Anything that isn't a well-formed stored marker
 * stays text. The line break on either side of a picture belongs to the picture's own
 * line, so it isn't kept in the text around it.
 */
export function letterParts(body: string): LetterPart[] {
  const raw: LetterPart[] = [];
  let at = 0;
  for (const m of body.matchAll(STORED)) {
    raw.push({ kind: "text", text: body.slice(at, m.index) });
    raw.push({ kind: "picture", path: m[1] });
    at = m.index + m[0].length;
  }
  raw.push({ kind: "text", text: body.slice(at) });
  return raw
    .map((p, i) => {
      if (p.kind !== "text") return p;
      let text = p.text;
      if (raw[i - 1]?.kind === "picture") text = text.replace(/^\r?\n/, "");
      if (raw[i + 1]?.kind === "picture") text = text.replace(/\r?\n$/, "");
      return { kind: "text" as const, text };
    })
    .filter((p) => p.kind === "picture" || p.text !== "");
}

/** Where a new picture is uploaded: the writer's folder, then the letter's (storage policies require both). */
export const picturePath = (userId: string, letterId: string, fileId: string) => `${userId}/${letterId}/${fileId}.jpg`;

/**
 * True when a picture's path is in this letter's own folder (only those are shown): its old
 * path, or a user's folder for it. With `userId`, only that user's folder: the server, which
 * reads with the service role, passes the letter's writer.
 */
export function ownPicture(letterId: string, path: string, userId?: string): boolean {
  const parts = path.split("/");
  if (parts.length === 2) return parts[0] === letterId;
  return parts.length === 3 && parts[1] === letterId && (userId === undefined || parts[0] === userId);
}

/** A body for places that only show text: each picture becomes "[picture]". */
export const letterPlainText = (body: string) => body.replace(STORED, "[picture]");

/** The writer: puts [[picture:n]] on its own line at the cursor. Returns the new body and cursor. */
export function insertPictureMarker(body: string, cursor: number, n: number): { body: string; cursor: number } {
  const at = cursor < 0 || cursor > body.length ? body.length : cursor;
  const before = body.slice(0, at);
  const after = body.slice(at);
  const lead = before === "" || before.endsWith("\n") ? "" : "\n";
  const trail = after.startsWith("\n") ? "" : "\n";
  const inserted = `${lead}[[picture:${n}]]${trail}`;
  // The caret goes to the start of the line after the picture.
  return { body: before + inserted + after, cursor: at + inserted.length + (trail ? 0 : 1) };
}

/**
 * Sealing strips a pasted FutureMe page (stripFutureMeChrome), which could cut a picture
 * added in the part that goes (say, at the end, after the page's footer). Pictures the
 * strip took out are put back: before the kept text if they were above it, after it if
 * they were below.
 */
export function keepPictureMarkers(original: string, stripped: string): string {
  if (stripped === original) return original;
  const kept = draftPictureNumbers(stripped);
  const start = original.indexOf(stripped);
  const end = start < 0 ? original.length : start + stripped.length;
  const above: string[] = [];
  const below: string[] = [];
  for (const m of original.matchAll(DRAFT)) {
    if (kept.has(Number(m[1]))) continue;
    (start >= 0 && m.index < start ? above : m.index >= end || start < 0 ? below : above).push(m[0]);
  }
  return [...above, stripped, ...below].filter((s) => s !== "").join("\n");
}

/** The writer: takes picture n's marker out, and the line it sat on when it had one to itself. */
export function removePictureMarker(body: string, n: number): string {
  const marker = `[[picture:${n}]]`;
  let out = body;
  for (let i = out.indexOf(marker); i >= 0; i = out.indexOf(marker)) {
    const end = i + marker.length;
    const ownLine = (i === 0 || out[i - 1] === "\n") && (end === out.length || out[end] === "\n");
    if (!ownLine) out = out.slice(0, i) + out.slice(end);
    else if (end < out.length) out = out.slice(0, i) + out.slice(end + 1); // the line and its break
    else out = out.slice(0, Math.max(0, i - 1)); // the last line: the break before it
  }
  return out;
}

/** The writer's picture numbers still in the text (a marker deleted by hand drops its picture). */
export function draftPictureNumbers(body: string): Set<number> {
  return new Set([...body.matchAll(DRAFT)].map((m) => Number(m[1])));
}

/** On sealing: each [[picture:n]] becomes its stored [[picture:<path>]]. Unknown numbers stay as typed. */
export function bindPictureMarkers(body: string, paths: Map<number, string>): string {
  return body.replace(DRAFT, (whole, n: string) => {
    const path = paths.get(Number(n));
    return path ? `[[picture:${path}]]` : whole;
  });
}
