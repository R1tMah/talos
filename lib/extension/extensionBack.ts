/**
 * Where the Chrome add-on page's back arrow goes, from its `?from=`: it's reached from
 * Settings > Integrations (the default), Settings > Applications and the Applications screen.
 */
export function extensionBack(search: string): string {
  const from = new URLSearchParams(search).get("from");
  if (from === "applications") return "/settings/applications";
  if (from === "tracker") return "/tabs/applications";
  return "/settings/integrations";
}
