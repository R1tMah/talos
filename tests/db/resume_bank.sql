-- Resume Studio, slice 2 (20261126120000_resume_bank): the bullet bank, template LaTeX
-- columns, bullet search and the one-time import. Spec tests I25-I36 (the parts the database
-- decides), K56, K58, D66, S25 (bank search) and the security cases for the new tables.
-- Names start with "Zz" so nothing here can meet real bank rows; it all rolls back anyway.
-- The skills_open_tex cases cover 20261130100000_resume_skills_open, which adds that column.

-- ---- Import (I) ------------------------------------------------------------------------------
-- What scripts/import-resume.mts sends for two small files: Acme in both (one bullet shared,
-- one each), Beta only in SWE, Talos only in AI/ML, an Education block, and skill lines.
select pg_temp.put('payload', $json$
{
  "entries": [
    { "key": "acme", "kind": "experience", "title": "Zz Engineer", "org": "Zz Acme", "dates_text": "May 2025 – Aug 2025",
      "tags": ["swe", "aiml"],
      "bullets": [
        { "key": "acme#b0", "body": "Built \\textbf{Quokkaflux} for 12 teams", "format": "latex", "tags": ["swe", "aiml"] },
        { "key": "acme#b1", "body": "Cut p99 latency 40\\% on the Go API", "format": "latex", "tags": ["swe"] },
        { "key": "acme#b2", "body": "Trained a ranking model on C++ features", "format": "latex", "tags": ["aiml"] }
      ] },
    { "key": "beta", "kind": "experience", "title": "Zz Intern", "org": "Zz Beta", "dates_text": "2024",
      "tags": ["swe"],
      "bullets": [ { "key": "beta#b0", "body": "Shipped \\{braces\\} and List<T> parsing\n  across lines", "format": "latex", "tags": ["swe"] } ] },
    { "key": "talos", "kind": "project", "title": "Zz Talos", "tech": "Next.js, Postgres", "dates_text": "2026",
      "url": "https://github.com/your-link-here", "tags": ["aiml"],
      "bullets": [ { "key": "talos#b0", "body": "Personal OS with a bullet bank", "format": "latex", "tags": ["aiml"] } ] },
    { "key": "edu", "kind": "education", "raw_tex": "\\resumeSubheading\n  {Zz University}{2022 -- 2026}\n  {B.S. CS}{}  ",
      "tags": ["swe", "aiml"], "bullets": [] }
  ],
  "skill_lines": [
    { "key": "lang0", "category": "Zz Languages", "body": "Go, C++, Python", "tags": ["swe"] },
    { "key": "lang1", "category": "Zz Languages", "body": "Python, CUDA", "tags": ["aiml"] }
  ],
  "templates": [
    { "name": "Zz SWE", "preamble_tex": "\\documentclass{article}\n% preamble ", "header_tex": "\\begin{center}Zz Name\\end{center}",
      "skills_open_tex": "\\begin{itemize}[leftmargin=0in, label={}]\n\\small{\\item{",
      "section_order": ["Education", "Experience", "Projects", "Technical Skills"], "base_text": "EXPERIENCE\nZz plain",
      "base_selection": { "entries": [ { "entry_key": "edu", "bullet_keys": [] },
                                       { "entry_key": "beta", "bullet_keys": ["beta#b0"] },
                                       { "entry_key": "acme", "bullet_keys": ["acme#b1", "acme#b0"] } ],
                          "skill_line_keys": ["lang0"] } },
    { "name": "Zz AI/ML", "preamble_tex": "\\documentclass{article}", "header_tex": "",
      "section_order": ["Education", "Experience", "Projects", "Technical Skills"], "base_text": "",
      "base_selection": { "entries": [ { "entry_key": "edu", "bullet_keys": [] },
                                       { "entry_key": "acme", "bullet_keys": ["acme#b0", "acme#b2"] },
                                       { "entry_key": "talos", "bullet_keys": ["talos#b0"] } ],
                          "skill_line_keys": ["lang1"] } }
  ]
}
$json$);

-- The education entry has no org, title or dates, so it would match the owner's own and count as
-- an update. Set theirs aside for this (rolled-back) transaction, so the test doesn't depend on it.
update public.resume_entries set deleted_at = now()
where kind = 'education' and deleted_at is null and org is null and title is null and dates_text is null;
select pg_temp.put('actions0', (select count(*)::text from public.actions));
select pg_temp.put('imp1', public.import_resume_bank(pg_temp.get('payload')::jsonb)::text);
select pg_temp.ok('#I26 the import saves', pg_temp.get('imp1')::jsonb->>'status' = 'saved',
  pg_temp.get('imp1'));
select pg_temp.ok('#I26 it adds every entry, bullet, skill line and template',
  (pg_temp.get('imp1')::jsonb->'counts') @> '{"entries_added": 4, "bullets_added": 5, "skill_lines_added": 2, "templates_added": 2}',
  pg_temp.get('imp1'));
select pg_temp.ok('#I26 every row it adds gets an actions row',
  (select count(*) from public.actions) - pg_temp.get('actions0')::bigint = 13);

select pg_temp.put('acme', (select id::text from public.resume_entries where org = 'Zz Acme' and deleted_at is null));
select pg_temp.put('beta', (select id::text from public.resume_entries where org = 'Zz Beta' and deleted_at is null));
select pg_temp.put('talos', (select id::text from public.resume_entries where title = 'Zz Talos' and deleted_at is null));
select pg_temp.put('swe', (select id::text from public.resume_templates where name = 'Zz SWE' and deleted_at is null));
select pg_temp.put('aiml', (select id::text from public.resume_templates where name = 'Zz AI/ML' and deleted_at is null));

-- #I27 SWE-only entries are tagged swe and Talos aiml.
select pg_temp.ok('#I27 an entry only in the SWE file is tagged swe',
  (select tags = '{swe}' from public.resume_entries where id = pg_temp.get('beta')::uuid));
select pg_temp.ok('#I27 Talos (only in the AI/ML file) is tagged aiml',
  (select tags = '{aiml}' and kind = 'project' and tech = 'Next.js, Postgres' from public.resume_entries where id = pg_temp.get('talos')::uuid));
select pg_temp.ok('#I27 an entry in both files carries both tags',
  (select tags = '{aiml,swe}' from public.resume_entries where id = pg_temp.get('acme')::uuid));
select pg_temp.ok('#I27 dates keep their en dash',
  (select dates_text = 'May 2025 – Aug 2025' from public.resume_entries where id = pg_temp.get('acme')::uuid));

-- #I28 Identical bullets carry both tags; the two versions stay separate.
select pg_temp.ok('#I28 the shared bullet is one row with both tags',
  (select count(*) = 1 and bool_and(tags = '{aiml,swe}') from public.resume_bullets
   where entry_id = pg_temp.get('acme')::uuid and body like 'Built%'));
select pg_temp.ok('#I28 the two different bullets stay separate under the same entry, each with its own tag',
  (select count(*) = 3 from public.resume_bullets where entry_id = pg_temp.get('acme')::uuid)
  and (select tags = '{swe}' from public.resume_bullets where entry_id = pg_temp.get('acme')::uuid and body like 'Cut%')
  and (select tags = '{aiml}' from public.resume_bullets where entry_id = pg_temp.get('acme')::uuid and body like 'Trained%'));
select pg_temp.ok('#I26 imported bullets are raw LaTeX from the import',
  not exists (select 1 from public.resume_bullets where entry_id in (pg_temp.get('acme')::uuid, pg_temp.get('beta')::uuid)
              and (format <> 'latex' or source <> 'import')));

-- #I29 #I30 Bodies are stored exactly as sent: escaped braces, a line break inside, < and >.
select pg_temp.ok('#I29 #I30 a body with a line break and escaped braces is stored intact',
  (select body = E'Shipped \\{braces\\} and List<T> parsing\n  across lines' from public.resume_bullets where entry_id = pg_temp.get('beta')::uuid));

-- #I35 The Education block is stored verbatim.
select pg_temp.ok('#I35 the Education block is stored verbatim as raw_tex (trailing spaces kept)',
  (select raw_tex = E'\\resumeSubheading\n  {Zz University}{2022 -- 2026}\n  {B.S. CS}{}  ' from public.resume_entries
   where kind = 'education' and raw_tex like '%Zz University%' and deleted_at is null));

-- #I34 The placeholder link is kept (the script flags it); nothing is rewritten.
select pg_temp.ok('#I34 a your-link-here URL is stored as written, for the owner to fix',
  (select url = 'https://github.com/your-link-here' from public.resume_entries where id = pg_temp.get('talos')::uuid));

-- #I36 Each template's base_selection is that file's order, by id.
select pg_temp.ok('#I36 the SWE base_selection keeps the file''s entry and bullet order',
  (select base_selection->'entries'->1->>'entry_id' = pg_temp.get('beta')
      and base_selection->'entries'->2->>'entry_id' = pg_temp.get('acme')
      and (select body from public.resume_bullets where id = (base_selection->'entries'->2->'bullet_ids'->>0)::uuid) like 'Cut%'
      and (select body from public.resume_bullets where id = (base_selection->'entries'->2->'bullet_ids'->>1)::uuid) like 'Built%'
      and jsonb_array_length(base_selection->'skill_lines') = 1
   from public.resume_templates where id = pg_temp.get('swe')::uuid));
select pg_temp.ok('#I36 the AI/ML base_selection points at the shared bullet and its own version',
  (select (base_selection->'entries'->1->'bullet_ids'->>0) = (select id::text from public.resume_bullets where entry_id = pg_temp.get('acme')::uuid and body like 'Built%')
      and (select body from public.resume_bullets where id = (base_selection->'entries'->1->'bullet_ids'->>1)::uuid) like 'Trained%'
   from public.resume_templates where id = pg_temp.get('aiml')::uuid));
select pg_temp.ok('#I26 the template gets its preamble, header, section order and base text exactly as sent',
  (select preamble_tex = E'\\documentclass{article}\n% preamble ' and header_tex = '\begin{center}Zz Name\end{center}'
      and section_order = '{Education,Experience,Projects,"Technical Skills"}' and base_text = E'EXPERIENCE\nZz plain'
   from public.resume_templates where id = pg_temp.get('swe')::uuid));
select pg_temp.ok('the template gets its skills opening exactly as sent, and none (the default) when the payload has none',
  (select skills_open_tex = E'\\begin{itemize}[leftmargin=0in, label={}]\n\\small{\\item{' from public.resume_templates where id = pg_temp.get('swe')::uuid)
  and (select skills_open_tex = '' from public.resume_templates where id = pg_temp.get('aiml')::uuid));
select pg_temp.ok('an empty base_text is stored as none',
  (select base_text is null from public.resume_templates where id = pg_temp.get('aiml')::uuid));

-- #I33 Running it twice creates no duplicates and logs nothing.
select pg_temp.put('actions1', (select count(*)::text from public.actions));
select pg_temp.put('imp2', public.import_resume_bank(pg_temp.get('payload')::jsonb)::text);
select pg_temp.ok('#I33 a second run adds and changes nothing',
  (pg_temp.get('imp2')::jsonb->'counts') = '{"entries_added": 0, "entries_updated": 0, "bullets_added": 0, "bullets_updated": 0, "skill_lines_added": 0, "skill_lines_updated": 0, "templates_added": 0, "templates_updated": 0}',
  pg_temp.get('imp2'));
select pg_temp.ok('#I33 ... and logs no actions', (select count(*)::text from public.actions) = pg_temp.get('actions1'));
select pg_temp.ok('#I33 still one row per entry, bullet and skill line',
  (select count(*) from public.resume_entries where deleted_at is null and (org like 'Zz %' or title like 'Zz %' or raw_tex like '%Zz University%')) = 4
  and (select count(*) from public.resume_bullets b join public.resume_entries e on e.id = b.entry_id where e.org like 'Zz %' or e.title like 'Zz %') = 5
  and (select count(*) from public.resume_skill_lines where category = 'Zz Languages' and deleted_at is null) = 2);

-- A later run with a new tag on the same text adds the tag to that row.
select pg_temp.put('imp3', public.import_resume_bank(
  jsonb_set(pg_temp.get('payload')::jsonb, '{entries,1,bullets,0,tags}', '["swe", "aiml"]'))::text);
select pg_temp.ok('#I33 the same bullet with a new tag keeps its row and gains the tag',
  (pg_temp.get('imp3')::jsonb->'counts') @> '{"bullets_added": 0, "bullets_updated": 1}'
  and (select tags = '{aiml,swe}' from public.resume_bullets where entry_id = pg_temp.get('beta')::uuid), pg_temp.get('imp3'));

-- Text that matches only after collapsing whitespace may render differently (a moved %
-- comment), so the import stops instead of reusing the other version.
select pg_temp.ok('a bullet that differs from a bank bullet only in spacing stops the import, with a message naming its key',
  pg_temp.err(format($$select public.import_resume_bank(%L::jsonb)$$, jsonb_set(pg_temp.get('payload')::jsonb,
    '{entries,1,bullets,0,body}', to_jsonb(E'Shipped \\{braces\\} and List<T> parsing  across lines'::text)))) = 'P0001'
  and (select count(*) = 1 from public.resume_bullets where entry_id = pg_temp.get('beta')::uuid));
select pg_temp.ok('two bullets in one payload that differ only in spacing stop the import',
  pg_temp.err(format($$select public.import_resume_bank(%L::jsonb)$$, jsonb_set(pg_temp.get('payload')::jsonb,
    '{entries,2,bullets}', $j$[{"key": "t0", "body": "A % note\nB", "format": "latex", "tags": ["aiml"]},
                              {"key": "t1", "body": "A % note B", "format": "latex", "tags": ["aiml"]}]$j$::jsonb))) is not null);
-- Two payload entries the bank folds to one key (the script's keys differ, as with case
-- folding that differs between JavaScript and Postgres) stop the import.
select pg_temp.put('actions3', (select count(*)::text from public.actions));
select pg_temp.ok('two payload entries that match one bank row stop the import and keep nothing',
  pg_temp.err(format($$select public.import_resume_bank(%L::jsonb)$$, jsonb_set(pg_temp.get('payload')::jsonb, '{entries}',
    (pg_temp.get('payload')::jsonb->'entries') || jsonb_build_array(
      (pg_temp.get('payload')::jsonb->'entries'->0) || '{"key": "acme-folded", "org": "ZZ ACME", "bullets": []}'::jsonb)))) = 'P0001'
  and (select count(*)::text from public.actions) = pg_temp.get('actions3')
  and (select org = 'Zz Acme' from public.resume_entries where id = pg_temp.get('acme')::uuid));
-- A long bullet within the 5,000-character limit fits the unique index (it holds a digest).
select pg_temp.ok('a 4,900-character bullet saves',
  (public.save_bullet_to_bank(pg_temp.get('beta')::uuid, (select string_agg(md5(i::text), ' ') from generate_series(1, 148) i), 'plain', '{}')->>'status') = 'saved');

-- Dates copied from a .tex (`--`) get the en dash the import stores, so the keys agree.
select pg_temp.put('dd', public.add_resume_entry('experience', 'Zz Dasher', 'Zz Dash Co', null, 'May 2025 -- Aug. 2025', null, null)::text);
select pg_temp.ok('a typed -- in dates is stored as an en dash',
  pg_temp.get('dd')::jsonb->'row'->>'dates_text' = 'May 2025 – Aug. 2025');
select pg_temp.ok('so the same entry with an en dash is the same key',
  (public.add_resume_entry('experience', 'Zz Dasher', 'Zz Dash Co', null, 'May 2025 – Aug. 2025', null, null)->>'status') = 'exists');
select pg_temp.ok('--- becomes what the parser makes of it (en dash then hyphen)',
  (public.add_resume_entry('experience', 'Zz Dasher', 'Zz Dash Co', null, '2024---2025', null, null)->'row'->>'dates_text') = '2024–-2025');

-- A bad payload keeps nothing: the whole import is one transaction.
select pg_temp.put('actions2', (select count(*)::text from public.actions));
select pg_temp.ok('a payload naming a bullet key it does not have fails',
  pg_temp.err(format($$select public.import_resume_bank(%L::jsonb)$$, jsonb_set(
    jsonb_set(pg_temp.get('payload')::jsonb, '{entries,0,title}', '"Zz Brand New Role"'),
    '{templates,0,base_selection,entries,1,bullet_keys}', '["nope"]'))) is not null);
select pg_temp.ok('... and keeps nothing it did before failing',
  not exists (select 1 from public.resume_entries where title = 'Zz Brand New Role')
  and (select count(*)::text from public.actions) = pg_temp.get('actions2'));
select pg_temp.ok('an unknown tag fails the import',
  pg_temp.err(format($$select public.import_resume_bank(%L::jsonb)$$,
    jsonb_set(pg_temp.get('payload')::jsonb, '{entries,0,tags}', '["not a key!"]'))) is not null);
select pg_temp.ok('a payload without its arrays fails',
  pg_temp.err($$select public.import_resume_bank('{"entries": []}'::jsonb)$$) is not null);

-- ---- Bank (K) ---------------------------------------------------------------------------------
-- #K56 Save to bank inserts a new bullet with the chosen tags, never overwrites; identical
-- text says it's already there; Undo removes it.
select pg_temp.put('k1', public.save_bullet_to_bank(pg_temp.get('acme')::uuid, 'Led a migration to Postgres 17', 'plain', '{swe}')::text);
select pg_temp.ok('#K56 Save to bank inserts a new bullet with the chosen tags',
  pg_temp.get('k1')::jsonb->>'status' = 'saved' and (pg_temp.get('k1')::jsonb->>'action_id') is not null
  and (select tags = '{swe}' and source = 'bank' and format = 'plain' from public.resume_bullets where id = (pg_temp.get('k1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('#K56 identical text (whitespace collapsed) says it is already there and adds nothing',
  (public.save_bullet_to_bank(pg_temp.get('acme')::uuid, E'  Led a   migration\nto Postgres 17 ', 'plain', '{aiml}')->>'status') = 'exists'
  and (select count(*) = 1 from public.resume_bullets where entry_id = pg_temp.get('acme')::uuid and body like 'Led a%')
  and (select tags = '{swe}' from public.resume_bullets where id = (pg_temp.get('k1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('#K56 text already imported is already there too',
  (public.save_bullet_to_bank(pg_temp.get('acme')::uuid, 'Built \textbf{Quokkaflux} for 12 teams', 'latex', '{}')->>'status') = 'exists');
select pg_temp.ok('#K56 a changed version is a new bullet; the original is never overwritten',
  (public.save_bullet_to_bank(pg_temp.get('acme')::uuid, 'Built \textbf{Quokkaflux} for 14 teams', 'latex', '{swe}')->>'status') = 'saved'
  and exists (select 1 from public.resume_bullets where entry_id = pg_temp.get('acme')::uuid and body = 'Built \textbf{Quokkaflux} for 12 teams' and deleted_at is null));
-- (A statement doesn't see its own function calls' writes, so each write runs on its own first.)
select pg_temp.put('k1u', public.undo_action((pg_temp.get('k1')::jsonb->>'action_id')::uuid)->>'status');
select pg_temp.ok('#K56 Undo removes the saved bullet',
  pg_temp.get('k1u') = 'done'
  and (select deleted_at is not null from public.resume_bullets where id = (pg_temp.get('k1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('after Undo the same text can be saved again',
  (public.save_bullet_to_bank(pg_temp.get('acme')::uuid, 'Led a migration to Postgres 17', 'plain', '{swe}')->>'status') = 'saved');
select pg_temp.ok('Save to bank refuses an empty bullet, a bad format and an unknown tag',
  (public.save_bullet_to_bank(pg_temp.get('acme')::uuid, '   ', 'plain', '{}')->>'status') = 'invalid'
  and (public.save_bullet_to_bank(pg_temp.get('acme')::uuid, 'x', 'html', '{}')->>'status') = 'invalid'
  and (public.save_bullet_to_bank(pg_temp.get('acme')::uuid, 'x', 'plain', '{"not a key!"}')->>'status') = 'invalid');
select pg_temp.ok('Save to bank on a removed or unknown entry is not_found',
  (public.save_bullet_to_bank(gen_random_uuid(), 'x', 'plain', '{}')->>'status') = 'not_found');

-- #K57 (bank side) Editing or deleting a bank bullet changes only that row.
select pg_temp.put('bb', (select id::text from public.resume_bullets where entry_id = pg_temp.get('talos')::uuid));
select pg_temp.put('u1', public.update_resume_bullet(pg_temp.get('bb')::uuid, 'Personal OS & a bank', 'plain', '{aiml}')::text);
select pg_temp.ok('editing a bank bullet saves it exactly as typed, with an actions row',
  pg_temp.get('u1')::jsonb->>'status' = 'saved' and (pg_temp.get('u1')::jsonb->>'action_id') is not null
  and (select body = 'Personal OS & a bank' and format = 'plain' from public.resume_bullets where id = pg_temp.get('bb')::uuid));
select pg_temp.ok('the same edit again is a no-op',
  (public.update_resume_bullet(pg_temp.get('bb')::uuid, 'Personal OS & a bank', 'plain', '{aiml}')->>'action_id') is null);
select pg_temp.ok('an edit to text another bullet under the entry has is refused',
  (public.update_resume_bullet((select id from public.resume_bullets where entry_id = pg_temp.get('acme')::uuid and body like 'Cut%'),
     'Built \textbf{Quokkaflux}   for 12 teams', 'latex', '{swe}')->>'status') = 'invalid');
select public.undo_action((pg_temp.get('u1')::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo restores the edited bullet',
  (select body = 'Personal OS with a bullet bank' and format = 'latex' from public.resume_bullets where id = pg_temp.get('bb')::uuid));
select pg_temp.put('d1', public.delete_resume_bullet(pg_temp.get('bb')::uuid)::text);
select pg_temp.ok('deleting a bullet is soft',
  (select deleted_at is not null from public.resume_bullets where id = pg_temp.get('bb')::uuid));
select public.undo_action((pg_temp.get('d1')::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo brings a deleted bullet back',
  (select deleted_at is null from public.resume_bullets where id = pg_temp.get('bb')::uuid));

-- Two tabs: remove a bullet in one, save the same text in the other, then Undo the removal.
select pg_temp.put('d2', public.delete_resume_bullet(pg_temp.get('bb')::uuid)::text);
select public.save_bullet_to_bank(pg_temp.get('talos')::uuid, 'Personal OS with a bullet bank', 'latex', '{aiml}', 'manual');
select pg_temp.ok('an Undo that would leave two live copies of one bullet fails and changes nothing',
  pg_temp.err(format($$select public.undo_action(%L)$$, pg_temp.get('d2')::jsonb->>'action_id')) = '23505'
  and (select count(*) = 1 from public.resume_bullets where entry_id = pg_temp.get('talos')::uuid and deleted_at is null));
select pg_temp.ok('skill lines: one live copy per category and list, enforced by the database',
  pg_temp.err($$insert into public.resume_skill_lines (category, body) values ('ZZ LANGUAGES', ' Go,  C++, Python')$$) = '23505');
-- Back to the original row for the tests below.
update public.resume_bullets set deleted_at = now() where entry_id = pg_temp.get('talos')::uuid and deleted_at is null;
update public.resume_bullets set deleted_at = null where id = pg_temp.get('bb')::uuid;

-- Entries.
select pg_temp.put('e1', public.add_resume_entry('project', '  Zz Ledger ', null, 'Rust', '2025', null, null, '{swe}')::text);
select pg_temp.ok('adding an entry trims its fields and logs it',
  pg_temp.get('e1')::jsonb->>'status' = 'saved' and pg_temp.get('e1')::jsonb->'row'->>'title' = 'Zz Ledger'
  and (pg_temp.get('e1')::jsonb->>'action_id') is not null);
select pg_temp.ok('the same key again (any case) is exists',
  (public.add_resume_entry('project', 'zz ledger', '', 'Go', '2025', null, null, '{}')->>'status') = 'exists');
select pg_temp.ok('entries refuse a bad kind, a nameless project and education without its block',
  (public.add_resume_entry('award', 'x', null, null, null, null, null)->>'status') = 'invalid'
  and (public.add_resume_entry('project', ' ', null, null, null, null, null)->>'status') = 'invalid'
  and (public.add_resume_entry('education', 'x', null, null, null, null, ' ')->>'status') = 'invalid');
select pg_temp.put('e2', public.update_resume_entry((pg_temp.get('e1')::jsonb->'row'->>'id')::uuid, 'Zz Ledger', null, 'Rust, WASM', '2025', 'https://x.dev', null, '{swe,aiml}')::text);
select pg_temp.ok('editing an entry saves its fields',
  (select tech = 'Rust, WASM' and url = 'https://x.dev' and tags = '{aiml,swe}' from public.resume_entries where id = (pg_temp.get('e1')::jsonb->'row'->>'id')::uuid));
select pg_temp.ok('an edit onto another entry''s key is refused',
  (public.update_resume_entry((pg_temp.get('e1')::jsonb->'row'->>'id')::uuid, 'Zz Talos', null, null, '2026', null, null, '{}')->>'status') = 'invalid');
select pg_temp.put('e3', public.delete_resume_entry(pg_temp.get('acme')::uuid)::text);
select pg_temp.ok('deleting an entry is soft and its bullets stay',
  (select deleted_at is not null from public.resume_entries where id = pg_temp.get('acme')::uuid)
  and (select count(*) >= 3 from public.resume_bullets where entry_id = pg_temp.get('acme')::uuid and deleted_at is null));
select pg_temp.ok('bullets of a deleted entry are not searchable',
  (public.search_resume_bullets('quokkaflux')->>'matches')::int = 0);
select public.undo_action((pg_temp.get('e3')::jsonb->>'action_id')::uuid);
select pg_temp.ok('Undo brings the entry (and so its bullets) back',
  (select deleted_at is null from public.resume_entries where id = pg_temp.get('acme')::uuid)
  and (public.search_resume_bullets('quokkaflux')->>'matches')::int >= 1);

-- Skill lines.
select pg_temp.put('s1', public.add_skill_line('Zz Tools', 'Docker, k8s', '{swe}')::text);
select pg_temp.ok('adding a skill line logs it', (pg_temp.get('s1')::jsonb->>'action_id') is not null);
select pg_temp.ok('the same category and list again is exists',
  (public.add_skill_line('zz tools', ' Docker,  k8s', '{}')->>'status') = 'exists');
select pg_temp.ok('another version of a category is its own line',
  (public.add_skill_line('Zz Tools', 'Docker, Terraform', '{aiml}')->>'status') = 'saved');
select pg_temp.ok('editing a skill line saves it',
  (public.update_skill_line((pg_temp.get('s1')::jsonb->'row'->>'id')::uuid, 'Zz Tools', 'Docker, k8s, Helm', '{swe}')->>'status') = 'saved');
select pg_temp.put('s1d', public.delete_skill_line((pg_temp.get('s1')::jsonb->'row'->>'id')::uuid)->>'status');
select pg_temp.ok('deleting a skill line is soft',
  pg_temp.get('s1d') = 'saved'
  and (select deleted_at is not null from public.resume_skill_lines where id = (pg_temp.get('s1')::jsonb->'row'->>'id')::uuid));

-- ---- Templates (K58, D66) ---------------------------------------------------------------------
-- #K58 Preamble and header edits save exactly as typed.
select pg_temp.put('t1', public.update_resume_template(pg_temp.get('swe')::uuid,
  p_preamble_tex => E'\\documentclass[letterpaper,11pt]{article}\n\n  % keep  \n', p_header_tex => E'\\textbf{Zz}  \n\\\\ ')::text);
select pg_temp.ok('#K58 template preamble and header edits save exactly as typed',
  (select preamble_tex = E'\\documentclass[letterpaper,11pt]{article}\n\n  % keep  \n' and header_tex = E'\\textbf{Zz}  \n\\\\ '
   from public.resume_templates where id = pg_temp.get('swe')::uuid));
select pg_temp.ok('#K58 fields left null keep their value',
  (select base_text = E'EXPERIENCE\nZz plain' and section_order = '{Education,Experience,Projects,"Technical Skills"}'
   from public.resume_templates where id = pg_temp.get('swe')::uuid));
select public.undo_action((pg_temp.get('t1')::jsonb->>'action_id')::uuid);
select pg_temp.put('t2', public.update_resume_template(pg_temp.get('swe')::uuid, p_skills_open_tex => E'  \\begin{itemize}[leftmargin=1in]\n\\small{\\item{ ')::text);
select pg_temp.ok('#K58 a skills opening edit saves exactly as typed',
  pg_temp.get('t2')::jsonb->>'status' = 'saved'
  and (select skills_open_tex = E'  \\begin{itemize}[leftmargin=1in]\n\\small{\\item{ ' from public.resume_templates where id = pg_temp.get('swe')::uuid));
-- Undo in its own statement: a later subquery in the same statement would still see the edit.
select pg_temp.put('t2u', public.undo_action((pg_temp.get('t2')::jsonb->>'action_id')::uuid)->>'status');
select pg_temp.ok('#K58 Undo restores the skills opening',
  pg_temp.get('t2u') = 'done'
  and (select skills_open_tex = E'\\begin{itemize}[leftmargin=0in, label={}]\n\\small{\\item{' from public.resume_templates where id = pg_temp.get('swe')::uuid));
select pg_temp.ok('a skills opening over 2,000 characters is refused',
  (public.update_resume_template(pg_temp.get('swe')::uuid, p_skills_open_tex => repeat('x', 2001))->>'status') = 'invalid');
select pg_temp.ok('Undo restores the template',
  (select preamble_tex = E'\\documentclass{article}\n% preamble ' from public.resume_templates where id = pg_temp.get('swe')::uuid));
select pg_temp.ok('base_selection naming an unknown row is refused',
  (public.update_resume_template(pg_temp.get('swe')::uuid,
     p_base_selection => jsonb_build_object('entries', jsonb_build_array(jsonb_build_object('entry_id', gen_random_uuid(), 'bullet_ids', '[]'::jsonb)), 'skill_lines', '[]'::jsonb))->>'status') = 'invalid');
select pg_temp.ok('base_selection with a bullet from another entry is refused',
  (public.update_resume_template(pg_temp.get('swe')::uuid,
     p_base_selection => jsonb_build_object('entries', jsonb_build_array(jsonb_build_object('entry_id', pg_temp.get('beta'), 'bullet_ids', jsonb_build_array(pg_temp.get('bb')))), 'skill_lines', '[]'::jsonb))->>'status') = 'invalid');
select pg_temp.ok('a malformed base_selection is refused',
  (public.update_resume_template(pg_temp.get('swe')::uuid, p_base_selection => '{"entries": "x"}')->>'status') = 'invalid');
select pg_temp.ok('renaming onto another template''s name is refused',
  (public.update_resume_template(pg_temp.get('swe')::uuid, p_name => 'zz ai/ml')->>'status') = 'invalid');
select pg_temp.put('bt', public.set_template_base_text(pg_temp.get('swe')::uuid, 'Edited in Settings')->>'status');
select pg_temp.ok('slice 1''s base text editing still works on a template with LaTeX columns',
  pg_temp.get('bt') = 'saved'
  and (select base_text = 'Edited in Settings' and preamble_tex = E'\\documentclass{article}\n% preamble ' from public.resume_templates where id = pg_temp.get('swe')::uuid));

-- #D66 Add template copies an existing one under a new name; editing the copy never changes the original.
select pg_temp.put('c1', public.add_resume_template(pg_temp.get('swe')::uuid, ' Zz Startup ')::text);
select pg_temp.put('copy', pg_temp.get('c1')::jsonb->'row'->>'id');
select pg_temp.ok('#D66 Add template copies preamble, header, skills opening, section order, base selection and base text under the new name',
  (select c.name = 'Zz Startup' and c.preamble_tex = o.preamble_tex and c.header_tex = o.header_tex and c.skills_open_tex = o.skills_open_tex
      and c.section_order = o.section_order
      and c.base_selection = o.base_selection and c.base_text = o.base_text and c.id <> o.id
   from public.resume_templates c, public.resume_templates o
   where c.id = pg_temp.get('copy')::uuid and o.id = pg_temp.get('swe')::uuid)
  and (pg_temp.get('c1')::jsonb->>'action_id') is not null);
select pg_temp.put('orig', (select to_jsonb(t)::text from public.resume_templates t where id = pg_temp.get('swe')::uuid));
select public.update_resume_template(pg_temp.get('copy')::uuid, p_preamble_tex => 'changed', p_header_tex => 'changed',
  p_section_order => '{Experience,Education}', p_base_selection => '{"entries": [], "skill_lines": []}', p_base_text => 'changed');
select pg_temp.ok('#D66 editing the copy never changes the original',
  (select to_jsonb(t)::text from public.resume_templates t where id = pg_temp.get('swe')::uuid) = pg_temp.get('orig')
  and (select preamble_tex = 'changed' from public.resume_templates where id = pg_temp.get('copy')::uuid));
select pg_temp.ok('#D66 a copy under a name already used is refused',
  (public.add_resume_template(pg_temp.get('swe')::uuid, 'ZZ STARTUP')->>'status') = 'invalid'
  and (public.add_resume_template(pg_temp.get('swe')::uuid, '  ')->>'status') = 'invalid');
select pg_temp.put('c2', public.add_resume_template(pg_temp.get('aiml')::uuid, 'Zz Short')::text);
select pg_temp.put('c2u', public.undo_action((pg_temp.get('c2')::jsonb->>'action_id')::uuid)->>'status');
select pg_temp.ok('#D66 Undo of Add template removes the copy',
  pg_temp.get('c2u') = 'done'
  and (select deleted_at is not null from public.resume_templates where id = (pg_temp.get('c2')::jsonb->'row'->>'id')::uuid));

-- ---- Bank search (S25) ---------------------------------------------------------------------------
select pg_temp.put('q1', public.search_resume_bullets('quokkaflux')::text);
select pg_temp.ok('#S25 searching the bank finds a bullet by keyword',
  -- the imported bullet and the "14 teams" version saved above
  (pg_temp.get('q1')::jsonb->>'matches')::int = 2
  and pg_temp.get('q1')::jsonb->'results'->0->>'entry_id' = pg_temp.get('acme')
  and pg_temp.get('q1')::jsonb->'results'->0->>'org' = 'Zz Acme', pg_temp.get('q1'));
select pg_temp.ok('#S25 the snippet marks the hit with U+E000 and U+E001',
  strpos(pg_temp.get('q1')::jsonb->'results'->0->>'snippet', chr(57344) || 'Quokkaflux' || chr(57345)) > 0, pg_temp.get('q1'));
select pg_temp.ok('#S25 stemming: "trains" finds "Trained"',
  (public.search_resume_bullets('trains')->>'matches')::int = 1);
select pg_temp.put('q2', public.search_resume_bullets('C++', true)::text);
select pg_temp.ok('#S25 a symbol term uses the substring fallback and still matches, every hit marked',
  (pg_temp.get('q2')::jsonb->>'matches')::int = 1
  and strpos(pg_temp.get('q2')::jsonb->'results'->0->>'snippet', chr(57344) || 'C++' || chr(57345)) > 0, pg_temp.get('q2'));
select pg_temp.ok('#S25 a two-letter term with substring finds it case-insensitively',
  (public.search_resume_bullets('go', true)->>'matches')::int >= 1);
select pg_temp.ok('#S25 < and > survive in the snippet as text',
  strpos(public.search_resume_bullets('parsing')->'results'->0->>'snippet', 'List<T>') > 0);
select public.save_bullet_to_bank(pg_temp.get('beta')::uuid, 'Zzfake ' || chr(57344) || 'x' || chr(57345), 'plain', '{}');
select pg_temp.put('fake', public.search_resume_bullets('Zzfake', true)::text);
select pg_temp.ok('#S25 a bullet can''t fake a highlight',
  (pg_temp.get('fake')::jsonb->>'matches')::int = 1
  and pg_temp.get('fake')::jsonb->'results'->0->>'snippet' = chr(57344) || 'Zzfake' || chr(57345) || ' x', pg_temp.get('fake'));
select public.delete_resume_bullet(id) from public.resume_bullets where body like 'Zzfake%';
select pg_temp.ok('#S25 deleted bullets never appear',
  (public.search_resume_bullets('Zzfake', true)->>'matches')::int = 0);
select pg_temp.ok('an empty search returns nothing',
  (public.search_resume_bullets('  ')->>'matches')::int = 0);

-- ---- Security (X) --------------------------------------------------------------------------------
create function pg_temp.as_role(p_role text, p_claims text, p_sql text) returns text
language plpgsql as $$
declare s text;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
    s := null;
  exception when others then
    s := sqlstate;
  end;
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);
  return s;
end $$;

create function pg_temp.count_as(p_claims text, p_sql text) returns text
language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  execute p_sql into n;
  perform set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);
  return n::text;
end $$;

select pg_temp.ok('#X59 anon cannot read resume_entries',
  pg_temp.as_role('anon', '{}', $$select count(*) from public.resume_entries$$) = '42501');
select pg_temp.ok('#X59 anon cannot read resume_bullets',
  pg_temp.as_role('anon', '{}', $$select count(*) from public.resume_bullets$$) = '42501');
select pg_temp.ok('#X59 anon cannot read resume_skill_lines',
  pg_temp.as_role('anon', '{}', $$select count(*) from public.resume_skill_lines$$) = '42501');
select pg_temp.ok('#X59 anon cannot insert a bullet directly',
  pg_temp.as_role('anon', '{}', format($$insert into public.resume_bullets (entry_id, body) values (%L, 'x')$$, pg_temp.get('acme'))) = '42501');
select pg_temp.ok('#X59 anon cannot save to the bank',
  pg_temp.as_role('anon', '{}', format($$select public.save_bullet_to_bank(%L, 'x')$$, pg_temp.get('acme'))) = '42501');
select pg_temp.ok('#X59 anon cannot search the bank',
  pg_temp.as_role('anon', '{}', $$select public.search_resume_bullets('x')$$) = '42501');
select pg_temp.ok('#X59 anon cannot import',
  pg_temp.as_role('anon', '{}', $$select public.import_resume_bank('{}'::jsonb)$$) = '42501');
select pg_temp.ok('#X59 anon cannot edit or copy a template',
  pg_temp.as_role('anon', '{}', format($$select public.update_resume_template(%L, 'x')$$, pg_temp.get('swe'))) = '42501'
  and pg_temp.as_role('anon', '{}', format($$select public.add_resume_template(%L, 'x')$$, pg_temp.get('swe'))) = '42501');

select pg_temp.ok('another user sees no bank entries, bullets or skill lines',
  pg_temp.count_as('{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', 'select count(*) from public.resume_entries') = '0'
  and pg_temp.count_as('{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', 'select count(*) from public.resume_bullets') = '0'
  and pg_temp.count_as('{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', 'select count(*) from public.resume_skill_lines') = '0');
select pg_temp.ok('another user''s bank search finds nothing',
  pg_temp.count_as('{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    $$select (public.search_resume_bullets('quokkaflux')->>'matches')::bigint$$) = '0');
select pg_temp.ok('another user can''t save to the bank (the entry is invisible to them)',
  pg_temp.count_as('{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    format($$select (public.save_bullet_to_bank(%L, 'intruder')->>'status' = 'not_found')::int$$, pg_temp.get('acme'))) = '1');
select pg_temp.ok('another user''s import writes nothing (RLS refuses it)',
  pg_temp.as_role('authenticated', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',
    format($$select public.import_resume_bank(%L::jsonb)$$, pg_temp.get('payload'))) is not null);

-- #X60 No DELETE succeeds on a new table.
select pg_temp.ok('#X60 no hard delete on resume_entries',
  pg_temp.err($$delete from public.resume_entries where false$$) = '42501');
select pg_temp.ok('#X60 no hard delete on resume_bullets',
  pg_temp.err($$delete from public.resume_bullets where false$$) = '42501');
select pg_temp.ok('#X60 no hard delete on resume_skill_lines',
  pg_temp.err($$delete from public.resume_skill_lines where false$$) = '42501');

-- Undo covers the new tables and keeps the earlier ones.
select pg_temp.ok('undo covers the bank tables, and still covers slice 1''s and the callback-thread tables',
  public.undoable_table('resume_entries') and public.undoable_table('resume_bullets') and public.undoable_table('resume_skill_lines')
  and public.undoable_table('resume_templates') and public.undoable_table('application_resumes')
  and public.undoable_table('callback_updates') and public.undoable_table('saved_spends'));

-- Template actions logged before the LaTeX columns existed got the new keys.
select pg_temp.ok('every logged template row carries the LaTeX columns, so older Undo still works',
  not exists (select 1 from public.actions
              where table_name = 'resume_templates'
                and ((after is not null and not after ? 'preamble_tex') or (before is not null and not before ? 'base_selection')
                     or (after is not null and not after ? 'skills_open_tex') or (before is not null and not before ? 'skills_open_tex'))));
