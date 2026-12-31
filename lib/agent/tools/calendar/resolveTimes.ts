import { clockFrom } from "./clockFrom";

/** A clock time as written: exact minutes when unambiguous ("3pm", "15:00", "noon"), or a bare 1–12 hour. */
type Parsed = { fixed: true; mins: number } | { fixed: false; h: number; m: number };

function parseClock(text: string | null): Parsed | null {
  const exact = clockFrom(text);
  if (exact) return { fixed: true, mins: Number(exact.slice(0, 2)) * 60 + Number(exact.slice(3)) };
  const m = (text ?? "").trim().match(/\b(\d{1,2})(?::(\d{2}))?\b/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h >= 1 && h <= 12 && min <= 59 ? { fixed: false, h, m: min } : null;
}

const options = (p: Parsed) => (p.fixed ? [p.mins] : [(p.h % 12) * 60 + p.m, (p.h % 12) * 60 + p.m + 720]);
const after = (from: number, to: number) => (to - from + 1440) % 1440; // minutes forward, across midnight
const hhmmOf = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/**
 * Start and end times ("HH:MM") from the owner's words, inferring am/pm when it isn't
 * written, because the event is always confirmed before it's saved. In order:
 *   1. written am/pm, 24-hour times, noon/midnight;
 *   2. the other end of a range: the start is whichever reading ends soonest before the
 *      end ("7-9pm" = 7 PM, "11-1pm" = 11 AM), the end whichever comes soonest after the start;
 *   3. the model's am/pm hint, when the message made it clear ("dinner at 7"). In a range it
 *      decides the end, and the start is whichever reading ends soonest before it ("11:30 to 3",
 *      pm = 11:30 AM–3 PM). A bare 12 under a hint is always noon;
 *   4. today: the next time that clock reading comes round (from 90 minutes ago, so an event
 *      that just started still counts): "1:15" said at 12:54 = 1:15 PM;
 *   5. otherwise waking hours: 7–11 = AM, 12–6 = PM.
 * A written time that isn't a time at all comes back in `bad`.
 */
export function resolveTimes(
  startText: string | null,
  endText: string | null,
  opts: { hint?: "am" | "pm" | null; today?: boolean; clock?: string } = {},
): { start: string | null; end: string | null; bad: ("start" | "end")[] } {
  const s = parseClock(startText);
  const e = parseClock(endText);
  const bad: ("start" | "end")[] = [];
  if (startText?.trim() && !s) bad.push("start");
  if (endText?.trim() && !e) bad.push("end");

  const hinted = (p: Parsed) => (p.fixed ? p.mins : p.h === 12 ? options(p)[1] : options(p)[opts.hint === "am" ? 0 : 1]);
  const alone = (p: Parsed): number => {
    if (p.fixed) return p.mins;
    const [am, pm] = options(p);
    if (opts.hint) return hinted(p);
    if (opts.today && opts.clock && /^\d{2}:\d{2}$/.test(opts.clock)) {
      const from = Number(opts.clock.slice(0, 2)) * 60 + Number(opts.clock.slice(3)) - 90;
      return [am, pm].find((c) => c >= from) ?? pm;
    }
    return p.h >= 7 && p.h <= 11 ? am : pm;
  };
  const soonestAfter = (from: number, p: Parsed) =>
    options(p).filter((c) => c !== from).sort((x, y) => after(from, x) - after(from, y))[0];
  const soonestBefore = (to: number, p: Parsed) =>
    options(p).filter((c) => c !== to).sort((x, y) => after(x, to) - after(y, to))[0];

  let start: number | null = null;
  let end: number | null = null;
  if (s && e) {
    if (!s.fixed && (e.fixed || opts.hint)) {
      end = hinted(e);
      start = soonestBefore(end, s);
    } else {
      start = alone(s);
      end = e.fixed ? e.mins : soonestAfter(start, e);
    }
  } else if (s) start = alone(s);
  else if (e) end = alone(e);
  return { start: start == null ? null : hhmmOf(start), end: end == null ? null : hhmmOf(end), bad };
}
