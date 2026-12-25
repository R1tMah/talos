/**
 * Compares a snapshot taken before a change (a) with one taken after (b).
 *
 * problems (any one fails the compare): a row in a that b doesn't have (lost), a row whose
 * stable reference changed (its user_id, created_at or file path), a row live in a and
 * soft-deleted in b, a table a had that b couldn't find, a stored file in a that b doesn't have,
 * or two snapshots that can't be compared (different source or scope).
 * notes: rows and files added, rows restored, and each count that moved.
 */
export function compareSnapshots(a, b) {
  const problems = [];
  const notes = [];
  for (const s of [a, b]) {
    if (s?.tool !== "snapshot-counts" || s.format !== 1) return { ok: false, problems: ["Not a snapshot-counts file (format 1)."], notes };
  }
  if (a.source !== b.source) problems.push(`Different sources: ${a.source} and ${b.source}.`);
  if (a.scope !== b.scope) problems.push(`Different scopes: ${a.scope} and ${b.scope}.`);
  if (problems.length) return { ok: false, problems, notes };

  for (const [name, ta] of Object.entries(a.tables)) {
    const tb = b.tables[name];
    if (ta.missing) continue;
    if (!tb || tb.missing) {
      problems.push(`${name}: in the first snapshot, missing from the second.`);
      continue;
    }
    for (const [user, ua] of Object.entries(ta.users)) {
      const ub = tb.users[user] ?? { live: 0, deleted: 0, refs: {} };
      const lost = [];
      const changed = [];
      const hidden = [];
      let restored = 0;
      for (const [key, [h, del]] of Object.entries(ua.refs)) {
        const now = ub.refs[key];
        if (!now) lost.push(key);
        else if (now[0] !== h) changed.push(key);
        else if (!del && now[1]) hidden.push(key);
        else if (del && !now[1]) restored += 1;
      }
      const added = Object.keys(ub.refs).filter((k) => !(k in ua.refs)).length;
      if (lost.length) problems.push(`${name}, user ${user}: ${lost.length} row(s) lost: ${list(lost)}`);
      if (changed.length) problems.push(`${name}, user ${user}: ${changed.length} row(s) changed reference: ${list(changed)}`);
      if (hidden.length) problems.push(`${name}, user ${user}: ${hidden.length} row(s) soft-deleted since: ${list(hidden)}`);
      if (added) notes.push(`${name}, user ${user}: ${added} row(s) added.`);
      if (restored) notes.push(`${name}, user ${user}: ${restored} row(s) restored.`);
      if (ua.live !== ub.live || ua.deleted !== ub.deleted) {
        notes.push(`${name}, user ${user}: live ${ua.live} → ${ub.live}, soft-deleted ${ua.deleted} → ${ub.deleted}.`);
      }
    }
    for (const [user, ub] of Object.entries(tb.users)) {
      if (!ta.users[user]) notes.push(`${name}, user ${user}: new here, ${ub.live} live, ${ub.deleted} soft-deleted.`);
    }
  }
  for (const name of Object.keys(b.tables)) {
    if (!a.tables[name] || (a.tables[name].missing && !b.tables[name].missing)) notes.push(`${name}: only in the second snapshot.`);
  }

  for (const [user, sa] of Object.entries(a.storage)) {
    const now = new Set(b.storage[user]?.objects ?? []);
    const gone = sa.objects.filter((h) => !now.has(h));
    if (gone.length) problems.push(`storage, ${user}: ${gone.length} file(s) gone (of ${sa.count}).`);
    const was = new Set(sa.objects);
    const added = (b.storage[user]?.objects ?? []).filter((h) => !was.has(h)).length;
    if (added) notes.push(`storage, ${user}: ${added} file(s) added.`);
  }
  for (const [user, sb] of Object.entries(b.storage)) {
    if (!a.storage[user]) notes.push(`storage, ${user}: new here, ${sb.count} file(s).`);
  }

  return { ok: problems.length === 0, problems, notes };
}

function list(keys) {
  const shown = keys.slice(0, 5).join(", ");
  return keys.length > 5 ? `${shown} and ${keys.length - 5} more` : shown;
}
