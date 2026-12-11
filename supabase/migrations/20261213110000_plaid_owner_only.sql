-- Finances (Plaid) becomes the owner's alone, like portfolio and custom_tools: beta users
-- can't turn the plaid switch on. set_feature and the user_features trigger both ask
-- feature_owner_only(), so redefining it is the whole change on the database side.
-- Production had no one but the owner with plaid on (checked 2026-12-11), but anyone who has
-- it on by the time this runs is switched off, so the bank sync and Finances stop for them.

-- Latest definition: 20261212110000_user_features. Adds plaid.
create or replace function public.feature_owner_only(p_feature text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_feature in ('plaid', 'portfolio', 'custom_tools')
$$;

update public.user_features
set enabled = false, updated_at = now()
where feature = 'plaid' and enabled and not public.is_owner_user(user_id);
