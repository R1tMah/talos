export interface AccountInfo {
  userId: string;
  email: string | null;
  name: string | null;
  provider: string | null;
}

const PROVIDER_LABELS: Record<string, string> = {
  google: "Google",
  email: "Email",
};

function formatProvider(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const mapped = PROVIDER_LABELS[trimmed.toLowerCase()];
  return mapped ?? trimmed[0].toUpperCase() + trimmed.slice(1);
}

/** Parses Supabase JWT claims into displayable account details, or null when unsigned. */
export function accountFromClaims(claims: Record<string, unknown> | null | undefined): AccountInfo | null {
  if (!claims || typeof claims.sub !== "string" || !claims.sub) return null;
  const userMeta = (claims.user_metadata ?? {}) as { full_name?: unknown; name?: unknown };
  const rawName = typeof userMeta.full_name === "string" ? userMeta.full_name : typeof userMeta.name === "string" ? userMeta.name : "";
  const name = rawName.trim() || null;
  const email = typeof claims.email === "string" && claims.email.trim() ? claims.email.trim() : null;
  const appMeta = (claims.app_metadata ?? {}) as { provider?: unknown; providers?: unknown };
  const rawProvider =
    typeof appMeta.provider === "string" && appMeta.provider.trim()
      ? appMeta.provider
      : Array.isArray(appMeta.providers)
        ? appMeta.providers.find((p): p is string => typeof p === "string" && p.trim().length > 0)
        : null;
  return { userId: claims.sub, email, name, provider: formatProvider(rawProvider) };
}
