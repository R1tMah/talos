// No "use client": pure, so it's unit tested.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOWS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Mon, Mar 15" for a stored day (YYYY-MM-DD), whatever the device's zone. */
export function formatEventDay(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return `${DOWS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${MONTHS[m - 1]} ${d}`;
}
