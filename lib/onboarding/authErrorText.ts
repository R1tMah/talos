/**
 * What to tell someone when a Supabase sign-in call fails, from its error's code and status.
 * The invite-only auth hook (public.before_user_created) refuses with its own message.
 */
export function authErrorText(e: { code?: string; status?: number; name?: string; message?: string } | null | undefined): string {
  const code = e?.code ?? "";
  if (code === "otp_expired" || code === "otp_disabled" || code === "invalid_credentials") return "That code didn't match, or it expired. Check it, or send a new one.";
  if (code.startsWith("over_") || e?.status === 429) return "Too many tries. Wait a minute, then try again.";
  if (code === "email_address_invalid" || code === "validation_failed") return "That email doesn't look right.";
  if (code === "signup_disabled" || code === "email_address_not_authorized" || /invite-only/i.test(e?.message ?? "")) return "Talos is invite-only for now.";
  // @supabase/auth-js wraps 5xx Auth/SMTP responses in AuthRetryableFetchError too; only status 0 is a network drop.
  if ((e?.status ?? 0) >= 500) return "Sign-in is having trouble right now. Try again in a minute.";
  if (e?.name === "AuthRetryableFetchError" || e?.status === 0) return "Couldn't reach Talos. Check your connection and try again.";
  return "Something went wrong. Try again.";
}
