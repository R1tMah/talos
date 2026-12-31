import { leetcodeWarnings } from "@/lib/validate";
import { matchTitle } from "../../lcMatch";
import type { Commit } from "../Commit";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { g } from "../g";
import { rpc } from "../rpc";
import { typed } from "../typed";
import { verbatim } from "../verbatim";
import { parseMinutes } from "./parseMinutes";
import { saveLeetcode } from "./saveLeetcode";

export const logLeetcode: ToolDef = {
  name: "log_leetcode",
  display: "LeetCode",
  definition: {
    name: "log_leetcode",
    description:
      "A LeetCode problem the owner attempted, e.g. 'Koko eating bananas 10 minutes', 'did coin change, failed'. " +
      "Leave fields null when the owner didn't say them.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "time_text", "hints", "result", "redo", "notes", "difficulty", "topic", "days_ago", "confidence"],
      properties: {
        title: { type: ["string", "null"], description: "Problem name as the owner wrote it. Null if they didn't name one." },
        time_text: { type: ["string", "null"], description: "The time exactly as written, e.g. '10:00', '25 minutes'. Null if none." },
        hints: { anyOf: [{ type: "string", enum: ["none", "small", "multiple"] }, { type: "null" }], description: "'no hints' = none; one or two small hints = small; a few or more = multiple." },
        result: {
          anyOf: [{ type: "string", enum: ["solved", "optimal", "suboptimal", "failed"] }, { type: "null" }],
          description: "Only from the owner's words: solved/completed/done/got it = solved; optimal only if they say optimal; " +
            "unoptimal/not optimal = suboptimal; failed/gave up/looked at the answer = failed.",
        },
        redo: { type: ["boolean", "null"], description: "True only if the owner says to redo it or put it in the redo queue." },
        notes: { type: ["string", "null"], description: "Any remark beyond the facts above, copied exactly from the message. Null if none." },
        difficulty: { anyOf: [{ type: "string", enum: ["easy", "medium", "hard"] }, { type: "null" }], description: "Only used if the problem isn't in the catalog." },
        topic: { type: ["string", "null"], description: "Only used if the problem isn't in the catalog." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = String(input.title ?? "").trim();
    const timeText = verbatim(input.time_text, ctx.text);
    const minutes = parseMinutes(timeText);
    const date = dateFor(input, ctx.today);
    // Not a strict tool, so enum values are checked here; anything else counts as not said.
    const oneOf = (v: unknown, allowed: string[]) => (typeof v === "string" && allowed.includes(v) ? v : null);
    const base = {
      date, minutes,
      hints: oneOf(input.hints, ["none", "small", "multiple"]),
      result: oneOf(input.result, ["solved", "optimal", "suboptimal", "failed"]),
      redo: input.redo === true,
      notes: verbatim(input.notes, ctx.text),
      difficulty: oneOf(input.difficulty, ["easy", "medium", "hard"]),
      topic: typeof input.topic === "string" && input.topic.trim() ? input.topic.trim() : null,
    };
    // No name ("leetcode problem"): ask for it rather than fail.
    if (!title) return { status: "missing", resolved: { ...base, title: null }, title: "LeetCode", missing: [{ name: "title", label: "Problem", type: "text" }] };
    const { data: hits } = await ctx.db.rpc("lc_lookup", { p_title: title });
    const fieldsFor = (t: string, d: string | null): [string, string][] => {
      const f: [string, string][] = [["Problem", t]];
      if (d) f.push(["Level", d]);
      if (minutes != null) f.push(["Minutes", g(minutes)]);
      if (base.result) f.push(["Result", base.result]);
      if (base.hints) f.push(["Hints", base.hints]);
      return f;
    };
    if (hits && hits.length > 1) {
      return { status: "ambiguous", options: hits.slice(0, 3).map((h) => ({ resolved: { ...base, title: h.title }, fields: fieldsFor(h.title, h.difficulty) })) };
    }
    let known: { title: string; difficulty: string | null } | undefined = hits?.[0];
    if (!known) {
      // Not an exact title or alias: match by words ("encode decode string" -> Encode and Decode Strings).
      const { data: catalog } = await ctx.db.from("lc_catalog").select("title, aliases, difficulty");
      const m = matchTitle(title, catalog ?? []);
      if (m.kind === "match") known = m.entry;
      if (m.kind === "options") {
        // Close but not certain: the owner picks. Picking a catalog problem saves their wording as an alias;
        // the last option keeps the name exactly as typed.
        const said = verbatim(input.title, ctx.text)?.trim() ?? title;
        return {
          status: "ambiguous",
          title: "Did you mean…",
          options: [
            ...m.entries.slice(0, 2).map((e) => ({ resolved: { ...base, title: e.title, alias: said } as Resolved, fields: fieldsFor(e.title, e.difficulty) })),
            { resolved: { ...base, title }, fields: [["Problem", `${title} (as typed)`], ...fieldsFor(title, base.difficulty).slice(1)] as [string, string][] },
          ],
        };
      }
    }
    return {
      status: "ready",
      resolved: { ...base, title: known?.title ?? title },
      fields: fieldsFor(known?.title ?? title, known?.difficulty ?? base.difficulty),
      warnings: leetcodeWarnings(minutes),
    };
  },
  fill(r, values) {
    const t = String(values.title ?? "").trim();
    return t ? { ...r, title: t } : "Problem is required.";
  },
  async commit(r, db) {
    const out = await saveLeetcode(db, {
      date: r.date, title: r.title, minutes: r.minutes, hints: r.hints, result: r.result, redo: r.redo,
      notes: r.notes, difficulty: r.difficulty, topic: r.topic,
    }, "log_leetcode");
    if (out?.status !== "saved" || !out.row) return { status: "failed", detail: out?.status === "ambiguous" ? "That name matches more than one problem." : undefined };
    const row = out.row;
    const bits = [row.difficulty, row.minutes != null ? `${g(row.minutes)} min` : null, row.result].filter(Boolean);
    const saved: Commit = {
      status: "saved", label: `LeetCode: ${row.title}${bits.length ? ` (${bits.join(", ")})` : ""}`, actionId: out.action_id ?? null,
      view: { title: "LeetCode saved", value: String(row.title), ...(bits.length ? { detail: bits.join(" · ") } : {}) },
    };
    // Picked from "Did you mean": remember the owner's wording for that problem.
    if (typeof r.alias === "string" && r.alias && row.catalog_id) {
      const added = await rpc(db, "lc_add_alias", { p_title: row.title, p_alias: r.alias });
      if (added?.status === "saved") saved.also = [{ label: `"${r.alias}" will match ${row.title} next time`, actionId: null }];
    }
    return saved;
  },
};
