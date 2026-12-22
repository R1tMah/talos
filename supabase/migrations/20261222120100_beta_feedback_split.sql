-- Backfill (risk category 4, shipped on its own): split each live candidate's undated feedback
-- and updates blobs on blank lines into one beta_candidate_entries row per chunk. The blobs
-- themselves stay (prod's current page still reads them); the new UI reads entries only.
--
-- Nobody recorded when each chunk was said, so every chunk gets the day of the candidate's
-- last edit in their owner's timezone (user_today()'s formula) and date_approx = true.
-- Chunks were appended oldest first, so created_at is staggered by position to keep that
-- order within the shared day.

insert into public.beta_candidate_entries (user_id, candidate_id, kind, body, noted_on, date_approx, created_at)
select
  c.user_id,
  c.id,
  b.kind,
  chunk.body,
  coalesce((c.updated_at at time zone s.timezone - interval '4 hours')::date, c.updated_at::date),
  true,
  now() + (b.rank * 10000 + chunk.pos) * interval '1 millisecond'
from public.beta_candidates c
left join public.settings s on s.user_id = c.user_id
cross join lateral (values (0, 'update', c.updates), (1, 'feedback', c.feedback)) as b(rank, kind, blob)
cross join lateral (
  select t.pos, regexp_replace(regexp_replace(t.raw, '[ \t]+(\n|$)', '\1', 'g'), '^\s+|\s+$', '', 'g') as body
  from regexp_split_to_table(coalesce(b.blob, ''), '\n\s*\n') with ordinality as t(raw, pos)
) chunk
where c.deleted_at is null
  and chunk.body <> '';
