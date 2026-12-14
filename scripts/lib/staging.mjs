export const STAGING_REF = "hbniqpobabqmvfatavjf";

/** True only for the staging project's own API URL. */
export function isStagingUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === `${STAGING_REF}.supabase.co`;
  } catch {
    return false;
  }
}
