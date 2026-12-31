import { daysBetween, fmtDay } from "@/lib/date";
import type { MissingField } from "../../cards";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dueFrom } from "../reminders/dueFrom";
import { verbatim } from "../verbatim";
import { resolveTimes } from "./resolveTimes";

const fmtClock12 = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? "AM" : "PM"}`;
};

// The owner's own words for "this repeats every week". Checked in code so the model can't add a repeat on its own.
const REPEAT_WORDS = /\b(weekly|recurring|repeat(s|ing)?|every\s+week|each\s+week|every\s+(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day)?s?|(mon|tues|wednes|thurs|fri|satur|sun)days)\b/i;

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "Every Saturday", "Every Saturday until Dec 12". */
const repeatsLabel = (date: string, until: string | null) =>
  `Every ${WEEKDAY_NAMES[new Date(`${date}T12:00:00`).getDay()]}${until ? ` until ${fmtDay(until)}` : ""}`;

export const addEvent: ToolDef = {
  name: "add_event",
  display: "Calendar event",
  confirm: { title: "Add to Google Calendar?", action: "Add" },
  definition: {
    name: "add_event",
    description:
      "Something to put on the owner's Google Calendar at a date (and usually a time): 'dentist friday 3pm', " +
      "'dinner with Sam tomorrow 7-9pm at Tatte', 'flight to SF Nov 3', or one that repeats every week ('weekly recurring event saturday 5pm: mock interview'). " +
      "Not for reminders without a calendar slot ('remind me to…' is add_reminder).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "date_text", "start_text", "end_text", "am_pm", "weekly", "until_text", "location", "confidence"],
      properties: {
        title: { type: "string", description: "What the event is, copied exactly from the message, without the date, time, place or how often it repeats." },
        date_text: { type: ["string", "null"], description: "The day exactly as written ('friday', 'tomorrow', 'Nov 3', '11/3'). Null if none." },
        start_text: {
          type: ["string", "null"],
          description:
            "The start time exactly as written ('3pm', '7', '1:15', 'noon'), am/pm or not. When the message lists events in order and this one only says " +
            "when it ends ('eat until 2:15' after 'run 1:15 to 1:45'), copy the time the event before it ends ('1:45'). 'During that same period' or " +
            "'at the same time' copies that event's start. Null only if no time applies (an all-day event).",
        },
        end_text: {
          type: ["string", "null"],
          description: "The end time exactly as written ('9pm' in '7-9pm', '2:15' in 'until 2:15', '3:30' in 'get home around 3:30'). For 'that same period', copy that event's end. Null if not said.",
        },
        am_pm: {
          type: ["string", "null"],
          enum: ["am", "pm", null],
          description: "Only when the times have no am/pm written but the message makes it clear: 'dinner at 7' or 'tonight at 9' = pm, 'breakfast at 8' or 'this morning' = am. Null otherwise; code works out the rest.",
        },
        weekly: {
          type: "boolean",
          description: "True only when the owner says this event repeats every week ('weekly', 'recurring', 'every week', 'every Saturday'). False for a one-time event.",
        },
        until_text: { type: ["string", "null"], description: "For a weekly event, when it stops, exactly as written ('Dec 12' in 'until Dec 12'). Null if not said." },
        location: { type: ["string", "null"], description: "Where, copied exactly ('at Tatte' = 'Tatte'). Null if not said." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text) ?? (typeof input.title === "string" ? input.title.trim() : "");
    if (!title) return { status: "invalid", detail: "The event needs a name." };
    const dateText = verbatim(input.date_text, ctx.text);
    // No day said = today. A day that was said but can't be read is asked, not assumed.
    const date = dateText ? dueFrom(dateText, ctx.today) : ctx.today;
    const startText = verbatim(input.start_text, ctx.text);
    const endText = verbatim(input.end_text, ctx.text);
    const hint = input.am_pm === "am" || input.am_pm === "pm" ? input.am_pm : null;
    const { start, end, bad } = resolveTimes(startText, endText, { hint, today: date === ctx.today, clock: ctx.clock });
    const location = verbatim(input.location, ctx.text);
    // All day only when no time at all was said; an end with no start asks for the start.
    const allDay = !startText && !endText;
    // Weekly only when the model says so and the owner's words do too, so a one-off never repeats by mistake.
    const weekly = input.weekly === true && REPEAT_WORDS.test(ctx.text);
    const untilText = weekly ? verbatim(input.until_text, ctx.text) : null;
    const until = untilText ? dueFrom(untilText, ctx.today) : null;
    if (untilText && !until) return { status: "invalid", detail: `Couldn't read when it stops ("${untilText}"). Say a date, like "until Dec 12".` };
    if (until && date && until < date) return { status: "invalid", detail: `It would stop (${fmtDay(until)}) before it starts (${fmtDay(date)}).` };
    const count = until && date ? Math.floor(daysBetween(date, until) / 7) + 1 : null;
    const resolved: Resolved = { title, date, start, end: bad.includes("end") ? null : end, allDay, location, weekly, until, count };
    const missing: MissingField[] = [];
    if (!date) missing.push({ name: "date", label: dateText ? `Date ("${dateText}")` : "Date", type: "date" });
    if (!allDay && !start) missing.push({ name: "start", label: startText ? `Start time ("${startText}")` : "Start time", type: "time" });
    if (missing.length) return { status: "missing", resolved, title: `Calendar: ${title}`, missing };

    const when = resolved.allDay ? "all day" : end ? `${fmtClock12(start!)}–${fmtClock12(end)}` : fmtClock12(start!);
    const fields: [string, string][] = [["Event", title], ["Date", fmtDay(date!)], ["Time", when]];
    if (weekly) fields.splice(1, 1, ["Repeats", repeatsLabel(date!, until)], ["Starts", fmtDay(date!)]);
    if (location) fields.push(["Where", location]);
    const on = weekly ? `${repeatsLabel(date!, until).replace(/^Every/, "every")}, starting ${fmtDay(date!)}` : fmtDay(date!);
    // Always asked first: it writes to Google, outside the app, and chat Undo can't reach it.
    return {
      status: "ready", resolved, fields,
      warnings: [`“${title}”, ${on}, ${when}${location ? `, at ${location}` : ""}`],
    };
  },
  fill(r, values) {
    const out = { ...r };
    if (!out.date) {
      const v = String(values.date ?? "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Pick a date.";
      out.date = v;
    }
    if (!out.allDay && !out.start) {
      const v = String(values.start ?? "").trim();
      if (!/^\d{2}:\d{2}$/.test(v)) return "Pick a start time.";
      out.start = v;
    }
    return out;
  },
  async commit(r, db) {
    const { createAdminClient } = await import("@/utils/supabase/admin");
    const { createEvent } = await import("@/lib/google/calendar");
    const { refreshWatch } = await import("@/lib/watch/refresh");
    const admin = createAdminClient();
    if (!admin) return { status: "failed", detail: "SUPABASE_SECRET_KEY is not set on the server." };
    // The Google switch was checked before commit (TOOL_FEATURE in run.ts).
    const userId = (await db.auth.getClaims()).data?.claims?.sub;
    if (!userId) return { status: "failed", detail: "Not signed in." };
    const { data: settings } = await db.from("settings").select("timezone").eq("id", 1).single();
    let created: { id: string };
    try {
      created = await createEvent({ admin, userId }, settings?.timezone ?? "America/New_York", {
        calendarId: "primary", title: String(r.title), allDay: Boolean(r.allDay), date: String(r.date),
        start: (r.start as string | null) ?? null, end: (r.end as string | null) ?? null, location: (r.location as string | null) ?? null,
        weekly: r.weekly ? { count: (r.count as number | null) ?? null } : null,
      });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "Google Calendar didn't take it." };
    }
    // Show it on Watch right away.
    const { data: cals } = await admin.from("watch_sources").select("id").eq("kind", "calendar").eq("user_id", userId);
    if (cals?.length) await refreshWatch(admin, { ids: cals.map((c) => c.id), force: true, userId }).catch(() => {});
    const when = r.allDay ? "all day" : fmtClock12(String(r.start));
    // Not in the actions log (it lives in Google): the card's Undo deletes it there instead.
    const day = r.weekly ? repeatsLabel(String(r.date), (r.until as string | null) ?? null) : fmtDay(String(r.date));
    return { status: "saved", label: `Calendar: ${r.title}, ${day}, ${when}`, actionId: null, googleEvent: { calendarId: "primary", eventId: created.id } };
  },
};
