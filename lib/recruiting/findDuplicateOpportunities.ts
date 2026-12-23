// No "use client": pure, so it's unit tested.

/** A live application or an open to-apply row, as the duplicate check reads it. */
export interface DuplicateCandidate {
  kind: "application" | "reminder";
  id: string;
  company: string;
  position: string;
  link: string | null;
}

export interface DuplicateMatch extends DuplicateCandidate {
  sameName: boolean;
  sameLink: boolean;
}

const name = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * A link reduced to what tells two postings apart: no scheme, "www.", fragment or trailing
 * slash, host in lower case. The path and query keep their case, since job ids live there.
 * Null for no link, or one that doesn't parse.
 */
function comparable(link: string | null): string | null {
  const t = link?.trim();
  if (!t) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    return `${u.host.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return null;
  }
}

/**
 * What the new opportunity duplicates: rows with the same organization and role (case and
 * spacing ignored), or the same link. Applications first, then to-apply rows, each in the
 * order given.
 */
export function findDuplicateOpportunities(
  input: { organization: string; role: string; link: string },
  rows: readonly DuplicateCandidate[],
): DuplicateMatch[] {
  const org = name(input.organization);
  const role = name(input.role);
  const link = comparable(input.link);
  const out: DuplicateMatch[] = [];
  for (const r of rows) {
    const sameName = !!org && !!role && name(r.company) === org && name(r.position) === role;
    const sameLink = !!link && comparable(r.link) === link;
    if (sameName || sameLink) out.push({ ...r, sameName, sameLink });
  }
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "application" ? -1 : 1));
}
