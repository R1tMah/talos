type Token = { revoked_at: string | null };

export type FoldState = { summary: string; open: boolean };

/**
 * The Chrome add-on page's two folds that change with state. Tokens opens when its read failed
 * (the Retry is inside) or when this address can't reach the add-on, since a pasted token is then
 * the only way in. Install opens when a computer that can reach it didn't find the add-on.
 * `installed` is undefined while looking, null when nothing answered, else the version.
 */
export function extensionFolds({
  rows,
  failed,
  installed,
  phone,
  reachable,
}: {
  rows: Token[] | null;
  failed: boolean;
  installed: string | null | undefined;
  phone: boolean | null;
  reachable: boolean | null;
}): { tokens: FoldState; install: FoldState } {
  const active = rows?.filter((r) => !r.revoked_at).length ?? 0;
  const revoked = (rows?.length ?? 0) - active;
  const tokens =
    failed ? "Couldn’t load"
    : !rows ? "Loading…"
    : !rows.length ? "None yet"
    : [active ? `${active} active` : "None active", revoked ? `${revoked} revoked` : ""].filter(Boolean).join(" · ");
  const install =
    phone ? "Chrome on a computer"
    : installed ? `Installed · version ${installed}`
    : installed === null ? "Not found in this browser"
    : "Download, then load it in Chrome";
  return {
    tokens: { summary: tokens, open: failed || (phone === false && reachable === false) },
    install: { summary: install, open: phone === false && reachable === true && installed === null },
  };
}
