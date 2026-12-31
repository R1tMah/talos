// An in-memory stand-in for one user's Supabase client, enough for private journals end to end:
// the journal, Season and key tables, the write functions the device and the server call, an
// actions log Undo replays, and the database guard (private_text_guard): with the mode on, any
// readable journal or Season text written is refused, as the real trigger refuses it.

type Row = Record<string, unknown>;

const PRIVATE = ["personal", "journal", "custom", "uncategorized"];
const isEnv = (v: unknown) => typeof v === "string" && v.startsWith("talos-private:v1:");

export interface FakePrivateDb {
  client: unknown;
  tables: Record<string, Row[]>;
  /** Every rpc call, in order. */
  rpcs: { fn: string; args: Row }[];
}

export function fakePrivateDb(userId = "u1", opts: { timezone?: string; owner?: boolean } = {}): FakePrivateDb {
  const tables: Record<string, Row[]> = {
    notes: [], seasons: [], season_notes: [], actions: [], private_journal_keys: [], private_journal_passkeys: [],
    settings: [{ id: 1, timezone: opts.timezone ?? "America/New_York", archived_tabs: [] }],
  };
  const rpcs: FakePrivateDb["rpcs"] = [];
  let seq = 0;
  const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
  const on = () => tables.private_journal_keys.some((k) => k.deleted_at == null);

  function guard(table: string, before: Row | null, after: Row) {
    let texts: unknown[];
    let old: unknown[] | null = null;
    if (table === "notes") {
      if (!PRIVATE.includes(String(after.kind))) return;
      texts = [after.body, after.title];
      if (before && before.kind === after.kind) old = [before.body, before.title];
    } else if (table === "seasons") {
      texts = [after.plan];
      if (before) old = [before.plan];
    } else {
      texts = [after.body];
      if (before) old = [before.body];
    }
    if (old && old.every((v, i) => v === texts[i])) return;
    if (!on()) return;
    if (texts.some((t) => t != null && t !== "" && !isEnv(t))) throw Object.assign(new Error("private journals: text must be encrypted"), { code: "23514" });
  }

  function write(table: string, row: Row | null, patch: Row): { row: Row; action_id: string } {
    const before = row ? { ...row } : null;
    const after = { ...(row ?? {}), ...patch };
    guard(table, before, after);
    if (row) Object.assign(row, patch);
    else tables[table].push(after);
    const action_id = id();
    tables.actions.push({ id: action_id, table_name: table, row_id: after.id, before, after: { ...after }, undone_at: null });
    return { row: { ...after }, action_id };
  }
  const saved = (w: { row: Row; action_id: string }) => ({ status: "saved", ...w });
  const live = (table: string, rowId: unknown) => tables[table].find((r) => r.id === rowId && r.deleted_at == null) ?? null;
  const note = (a: Row) => ({ id: a.p_id ?? id(), user_id: userId, kind: a.p_kind, logical_date: a.p_date, body: a.p_body, title: (a.p_title as string | null)?.trim() || null,
    journal_id: a.p_journal_id ?? null, body_format: a.p_body_format ?? null, done_at: null, deleted_at: null, created_at: `2026-12-26T12:00:${String(seq).padStart(2, "0")}Z` });

  const fns: Record<string, (a: Row) => unknown> = {
    add_note: (a) => saved(write("notes", null, note(a))),
    capture_journal_entry: (a) => {
      const row = live("notes", a.p_id);
      return row ? fns.update_journal_entry(a) : saved(write("notes", null, note(a)));
    },
    update_journal_entry: (a) => {
      const row = live("notes", a.p_id);
      if (!row) return { status: "not_found" };
      return saved(write("notes", row, { body: a.p_body, title: (a.p_title as string | null)?.trim() || null, logical_date: a.p_date, kind: a.p_kind, journal_id: a.p_journal_id ?? null, body_format: a.p_body_format ?? null }));
    },
    set_note_body: (a) => {
      const row = live("notes", a.p_id);
      return row ? saved(write("notes", row, { body: a.p_body })) : { status: "not_found" };
    },
    delete_note: (a) => {
      const row = live("notes", a.p_id);
      return row ? saved(write("notes", row, { deleted_at: "2026-12-26T13:00:00Z" })) : { status: "not_found" };
    },
    add_season: (a) => saved(write("seasons", null, { id: id(), user_id: userId, position: tables.seasons.length + 1, name: a.p_name, plan: a.p_plan ?? "", starts_on: a.p_starts ?? null, ends_on: a.p_ends ?? null, deleted_at: null })),
    update_season: (a) => {
      const row = live("seasons", a.p_id);
      return row ? saved(write("seasons", row, { name: a.p_name, plan: a.p_plan })) : { status: "not_found" };
    },
    add_season_note: (a) => saved(write("season_notes", null, { id: id(), user_id: userId, season_id: a.p_season_id, noted_on: a.p_date, label: a.p_label ?? null, body: a.p_body, position: tables.season_notes.length + 1, deleted_at: null })),
    update_season_note: (a) => {
      const row = live("season_notes", a.p_id);
      return row ? saved(write("season_notes", row, { noted_on: a.p_date, label: a.p_label ?? null, body: a.p_body })) : { status: "not_found" };
    },
    save_eod: (a) => ({
      status: "saved",
      saved: (a.p_notes as Row[]).map((n) => ({ table: "notes", ...write("notes", null, note({ p_kind: n.kind, p_date: a.p_date, p_body: n.body })) })),
    }),
    undo_action: (a) => {
      const act = tables.actions.find((x) => x.id === a.p_action_id && x.undone_at == null);
      if (!act) return { status: "not_found" };
      // undo_action's own check: an erased snapshot never equals the row.
      if ((act.after as Row | null)?.private_erased || (act.before as Row | null)?.private_erased) return { status: "conflict", action: { ...act } };
      const row = tables[String(act.table_name)].find((r) => r.id === act.row_id)!;
      const restore = act.before ? { ...(act.before as Row) } : { deleted_at: "2026-12-26T14:00:00Z" };
      guard(String(act.table_name), { ...row }, { ...row, ...restore });
      Object.assign(row, restore);
      act.undone_at = "now";
      return { status: "done", kind: "undo" };
    },
    turn_on_private_journals: (a) => {
      if (on()) return { status: "already_on" };
      tables.private_journal_keys.push({ id: id(), user_id: userId, public_key: a.p_public_key, wrapped_private_key: a.p_wrapped_private_key,
        recovery_wrapped_data_key: a.p_recovery_wrapped_data_key, wrapped_recovery_key: a.p_wrapped_recovery_key, encrypted_at: null, history_forgotten_at: null, deleted_at: null, created_at: `c${seq}` });
      tables.private_journal_passkeys.push({ id: id(), user_id: userId, credential_id: a.p_credential_id, prf_salt: a.p_prf_salt, wrapped_data_key: a.p_wrapped_data_key, deleted_at: null, created_at: `c${seq}` });
      return { status: "saved" };
    },
    add_private_journal_passkey: (a) => {
      if (!on()) return { status: "not_found" };
      if (tables.private_journal_passkeys.some((p) => p.credential_id === a.p_credential_id)) return { status: "already_added" };
      tables.private_journal_passkeys.push({ id: id(), user_id: userId, credential_id: a.p_credential_id, prf_salt: a.p_prf_salt, wrapped_data_key: a.p_wrapped_data_key, deleted_at: null, created_at: `c${seq}` });
      return { status: "saved" };
    },
    finish_private_journal_encryption: () => {
      const k = tables.private_journal_keys.find((x) => x.deleted_at == null);
      if (!k) return { status: "not_found" };
      k.encrypted_at ??= "2026-12-26T15:00:00Z";
      return { status: "saved" };
    },
    seal_deleted_private_text: (a) => {
      if (!on()) return { status: "not_found" };
      const given = [a.p_text, a.p_title].filter((v) => v != null);
      if (!given.length || !given.every(isEnv)) return { status: "invalid" };
      const row = tables[String(a.p_table)]?.find((r) => r.id === a.p_id && r.deleted_at != null);
      if (!row) return { status: "not_found" };
      const col = a.p_table === "seasons" ? "plan" : "body";
      const patch: Row = { ...(a.p_text != null ? { [col]: a.p_text } : {}), ...(a.p_title != null ? { title: a.p_title } : {}) };
      guard(String(a.p_table), { ...row }, { ...row, ...patch });
      Object.assign(row, patch);
      return { status: "saved" };
    },
    // forget_private_journal_history, for the Undo history only (the Chat log isn't modelled here).
    forget_private_journal_history: () => {
      const k = tables.private_journal_keys.find((x) => x.deleted_at == null);
      if (!k) return { status: "not_found" };
      if (k.history_forgotten_at) return { status: "already_done" };
      if (!k.encrypted_at) return { status: "not_encrypted" };
      const readable = (v: unknown) => typeof v === "string" && v !== "" && !isEnv(v);
      const fields = (t: string) => (t === "notes" ? ["body", "title"] : t === "seasons" ? ["plan"] : ["body"]);
      const left = [
        ...tables.notes.filter((n) => PRIVATE.includes(String(n.kind)) && (readable(n.body) || readable(n.title))),
        ...tables.seasons.filter((s) => readable(s.plan)),
        ...tables.season_notes.filter((u) => readable(u.body)),
      ].length;
      if (left) return { status: "readable_left", count: left };
      let erased = 0;
      for (const a of tables.actions) {
        const t = String(a.table_name);
        const snaps = [a.before, a.after] as (Row | null)[];
        if (t === "notes" && !snaps.some((s) => s && PRIVATE.includes(String(s.kind)))) continue;
        if (!["notes", "seasons", "season_notes"].includes(t) || !snaps.some((s) => s && fields(t).some((f) => readable(s[f])))) continue;
        const erase = (s: Row | null) => s && { ...s, ...Object.fromEntries(fields(t).filter((f) => readable(s[f])).map((f) => [f, null])), private_erased: true };
        a.before = erase(a.before as Row | null);
        a.after = erase(a.after as Row | null);
        erased++;
      }
      k.history_forgotten_at = "2026-12-26T16:00:00Z";
      return { status: "saved", actions: erased };
    },
    is_owner: () => opts.owner === true,
    private_journal_public_key: () => tables.private_journal_keys.find((x) => x.deleted_at == null)?.public_key ?? null,
  };

  function from(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    let lo = 0;
    let hi = Infinity;
    const orders: { col: string; asc: boolean }[] = [];
    const result = () => {
      const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      rows.sort((a, b) => {
        for (const o of orders) {
          const c = String(a[o.col] ?? "").localeCompare(String(b[o.col] ?? ""));
          if (c) return o.asc ? c : -c;
        }
        return 0;
      });
      return rows.slice(lo, hi).map((r) => ({ ...r }));
    };
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      is: (c: string, v: null) => (filters.push((r) => (r[c] ?? null) === v), q),
      not: (c: string, _op: "is", v: null) => (filters.push((r) => (r[c] ?? null) !== v), q),
      gt: (c: string, v: string) => (filters.push((r) => String(r[c]) > v), q),
      gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), q),
      lte: (c: string, v: string) => (filters.push((r) => String(r[c]) <= v), q),
      order: (col: string, o?: { ascending?: boolean }) => (orders.push({ col, asc: o?.ascending !== false }), q),
      range: (a: number, b: number) => ((lo = a), (hi = b + 1), q),
      limit: (n: number) => ((hi = lo + n), q),
      abortSignal: () => q,
      maybeSingle: async () => ({ data: result()[0] ?? null, error: null }),
      single: async () => {
        const rows = result();
        return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: "not one row" } };
      },
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve({ data: result(), error: null }).then(ok, bad),
    };
    return q;
  }

  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: userId, email: "me@example.com" } } } }) },
    from,
    rpc: async (fn: string, args: Row = {}) => {
      rpcs.push({ fn, args });
      const f = fns[fn];
      if (!f) return { data: null, error: { message: `no rpc ${fn}` } };
      try {
        return { data: f(args), error: null };
      } catch (e) {
        return { data: null, error: e };
      }
    },
  };
  return { client, tables, rpcs };
}
