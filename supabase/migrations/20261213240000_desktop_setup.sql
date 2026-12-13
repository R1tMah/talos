-- Desktop setup moves out of first_log into Settings: first_log is Chat-only, so new
-- onboarding rows default path to 'chat' (keeping 'connector' valid for older rows). Existing
-- accounts (including the owner) that already have a live extension token or a connector write
-- get those items ticked in checklist_done so the Settings suggestion card doesn't ask for
-- what they already use.

alter table public.onboarding alter column path set default 'chat';

update public.onboarding o set
  checklist_done = array(
    select distinct i from unnest(
      o.checklist_done
      || case when exists (
           select 1 from public.extension_tokens t
           where t.user_id = o.user_id and t.revoked_at is null
         ) then array['extension'] else array[]::text[] end
      || case when exists (
           select 1 from public.actions a
           where a.user_id = o.user_id and a.source_text is not null
         ) then array['connector'] else array[]::text[] end
    ) i order by i
  )
where (
  not ('extension' = any(o.checklist_done)) and exists (
    select 1 from public.extension_tokens t where t.user_id = o.user_id and t.revoked_at is null
  )
) or (
  not ('connector' = any(o.checklist_done)) and exists (
    select 1 from public.actions a where a.user_id = o.user_id and a.source_text is not null
  )
);
