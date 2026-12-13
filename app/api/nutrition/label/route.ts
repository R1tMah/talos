import Anthropic from "@anthropic-ai/sdk";
import { userDb } from "@/lib/agent/server";
import { checkLabelReply } from "@/lib/labelScan/labelReading";
import { LABEL_MODEL, LABEL_PROMPT, LABEL_SCHEMA } from "@/lib/labelScan/labelPrompt";
import type { LabelResult } from "@/lib/labelScan/labelResult";
import { logCaught } from "@/lib/errors/logCaught";
import { callClaude } from "@/lib/claude/callClaude";
import { isClaudeRefused } from "@/lib/claude/isClaudeRefused";

export const maxDuration = 30;

const PER_HOUR = 30;
// The client sends ~200 KB; anything far past that didn't come from the sheet.
const MAX_BYTES = 3_000_000;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

// Scans leave no row of their own (images aren't stored, and api_usage can't tell a scan
// from a chat call without a schema change), so the cap counts in memory. It resets when
// the server process does, which is fine for a cost guard against a stuck retry loop.
const recent: number[] = [];
function capped(now: number) {
  while (recent.length && recent[0] <= now - 3_600_000) recent.shift();
  if (recent.length >= PER_HOUR) return true;
  recent.push(now);
  return false;
}

const reply = (status: number, body: LabelResult) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const error = (status: number, message: string) => reply(status, { status: "error", message });

/**
 * A photo of a nutrition label in (multipart, field "photo"), its per-serving values out.
 * Nothing is written but the usage row: the owner confirms on the sheet, which logs through
 * the same database functions as typed food. The photo goes to the model and is dropped.
 */
export async function POST(req: Request) {
  const db = await userDb();
  if (!db) return error(401, "Not signed in.");

  let photo: FormDataEntryValue | null;
  try {
    photo = (await req.formData()).get("photo");
  } catch {
    return error(400, "Bad request.");
  }
  if (!(photo instanceof Blob) || photo.size === 0) return error(400, "No photo was sent.");
  if (photo.size > MAX_BYTES) return error(413, "That photo is too large.");
  const type = TYPES.find((t) => t === photo.type);
  if (!type) return error(415, "That file isn't a photo.");
  if (capped(Date.now())) return error(429, `That's ${PER_HOUR} label scans in the last hour. Try again later, or enter it by hand.`);

  let message: Anthropic.Message;
  try {
    const data = Buffer.from(await photo.arrayBuffer()).toString("base64");
    message = await callClaude(db, 25_000, (c) => c.messages.create({
      model: LABEL_MODEL,
      max_tokens: 2000,
      output_config: { effort: "low", format: { type: "json_schema", schema: LABEL_SCHEMA } },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: type, data } },
          { type: "text", text: LABEL_PROMPT },
        ],
      }],
    }));
  } catch (e) {
    if (isClaudeRefused(e)) return error(e.status, e.message);
    await logCaught(req, e);
    return error(502, e instanceof Anthropic.RateLimitError ? "The label reader is busy. Try again in a moment." : "Couldn't reach the label reader. Try again.");
  }

  const text = message.stop_reason === "end_turn" ? message.content.find((b) => b.type === "text")?.text : undefined;
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // Treated like any other reply that isn't a reading.
  }
  const check = checkLabelReply(parsed);
  if (check.ok) return reply(200, { status: "read", reading: check.reading });
  if (check.reason === "malformed") console.error(`[label] unusable reply (${message.stop_reason}): ${String(text).slice(0, 200)}`);
  return reply(check.reason === "not_label" ? 200 : 502, { status: "unreadable" });
}
