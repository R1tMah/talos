import { randomUUID } from "node:crypto";
import { addDays } from "../../lib/date.ts";

// A one-page PDF with the persona's words on it, small enough to upload in a blink. Storage
// records its size and type, which the attach functions check.
const pdf = (text) => {
  const body = `BT /F1 14 Tf 72 720 Td (${text.replace(/[()\\]/g, "")}) Tj ET`;
  return new TextEncoder().encode(`%PDF-1.4
1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj
2 0 obj <</Type/Pages/Kids[3 0 R]/Count 1>> endobj
3 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>> endobj
4 0 obj <</Length ${body.length}>> stream
${body}
endstream endobj
5 0 obj <</Type/Font/Subtype/Type1/BaseFont/Helvetica>> endobj
trailer <</Root 1 0 R>>
%%EOF
`);
};

/**
 * What a persona's seed writes with, signed in as the persona: `save(fn, args)` calls one of the
 * app's own write functions and throws unless it answered `saved` (or one of `ok`), so a seed
 * never goes on past a refusal. `upload(bucket, folder, text)` puts a small PDF in the persona's
 * own folder the way the app's uploads do and returns its path. `rows(table)` reads what the
 * persona can see of a table. `day(n)` is n days from the
 * persona's today. `calls` counts the writes, per function.
 * @param {{ rpc: (fn: string, args: object) => Promise<any>, rows: (table: string) => Promise<object[]>, upload: (bucket: string, path: string, bytes: Uint8Array, type: string) => Promise<void> }} db
 * @param {{ userId: string, today: string }} who
 */
export function personaWriter(db, { userId, today }) {
  const calls = {};
  return {
    userId,
    today,
    calls,
    day: (n) => addDays(today, n),
    async save(fn, args, ok = ["saved"]) {
      const r = await db.rpc(fn, args);
      if (!ok.includes(r?.status)) throw new Error(`${fn} answered ${r?.status ?? JSON.stringify(r)}${r?.detail ? `: ${r.detail}` : ""}`);
      calls[fn] = (calls[fn] ?? 0) + 1;
      return r;
    },
    rows: (table) => db.rows(table),
    async upload(bucket, folder, text) {
      const path = `${userId}/${folder}/${randomUUID()}`;
      await db.upload(bucket, path, pdf(text), "application/pdf");
      return path;
    },
  };
}
