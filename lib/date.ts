const pad = (n: number) => String(n).padStart(2, "0");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOWS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function fromISO(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export const todayISO = () => toISO(new Date());

// The 4am rule works on the wall clock: before 04:00 local time belongs to the previous
// calendar day. Subtracting 4 hours from the instant instead would land on the wrong day
// on daylight-saving changes (3:30 the night clocks fall back, 4:30 the night they spring forward).

/** The 4am rule on this device's clock. Use for every stored date. */
export function logicalToday(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (now.getHours() < 4) d.setDate(d.getDate() - 1);
  return toISO(d);
}

/** The 4am rule in a given IANA timezone, for the server (which runs in UTC). */
export function logicalDateIn(timeZone: string, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return Number(parts.hour) < 4 ? addDays(date, -1) : date;
}

export const toHM = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The wall clock ("HH:MM", 24-hour) in a given IANA timezone, for the server. */
export function clockIn(timeZone: string, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  return `${parts.hour}:${parts.minute}`;
}
export const nowHM = () => toHM(new Date());

export function addDays(s: string, n: number) {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** Monday of the week containing `s`. */
export function weekStart(s: string) {
  const d = fromISO(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISO(d);
}

export function daysBetween(a: string, b: string) {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86400000);
}

export function fmtDay(s: string) {
  const d = fromISO(s);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** A date with its year, for records read later: "Dec 3, 2026". */
export function fmtFullDay(s: string) {
  const d = fromISO(s);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export const fmtDow = (s: string) => DOWS[fromISO(s).getDay()];

export function fmtClock(totalSec: number) {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

export const newestFirst = (a: { date: string; time: string }, b: { date: string; time: string }) =>
  (b.date + b.time).localeCompare(a.date + a.time);

export const uid = () => Math.random().toString(36).slice(2, 10);

export const fmtNum = (n: number, digits = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** How long something has been open, in days and hours: "2d 5h", "3d", "5h", "<1h". */
export function fmtOpenFor(fromIso: string, now = new Date()) {
  const hours = Math.max(0, Math.floor((now.getTime() - Date.parse(fromIso)) / 3_600_000));
  const d = Math.floor(hours / 24), h = hours % 24;
  if (!d) return h ? `${h}h` : "<1h";
  return h ? `${d}d ${h}h` : `${d}d`;
}
