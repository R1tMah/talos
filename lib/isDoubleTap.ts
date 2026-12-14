/** Whether a tap on the currently active tab completes a double-tap within windowMs (400ms). */
export function isDoubleTap(
  lastTap: { href: string; at: number } | null,
  href: string,
  isActive: boolean,
  now: number,
  windowMs = 400,
): boolean {
  if (!isActive || !lastTap || lastTap.href !== href) return false;
  const elapsed = now - lastTap.at;
  return elapsed >= 0 && elapsed <= windowMs;
}
