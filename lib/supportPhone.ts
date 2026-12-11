/**
 * The owner's number for "Something broken? Text me", from NEXT_PUBLIC_SUPPORT_PHONE (inlined
 * at build time). Null when it's unset or has no digits, so the row is hidden rather than a
 * dead link.
 */
export function supportPhone(raw: string | undefined = process.env.NEXT_PUBLIC_SUPPORT_PHONE): { display: string; sms: string } | null {
  const display = raw?.trim() ?? "";
  const digits = display.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
  if (!/\d{3,}/.test(digits)) return null;
  return { display, sms: `sms:${digits}` };
}
