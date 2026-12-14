-- Prod's mock_sessions.company lost the default '' that 20261107100000_behavioral_mocks.sql
-- gives it (changed by hand), so an insert that leaves company out fails the not-null.
-- Setting a default is idempotent and touches no rows.
alter table public.mock_sessions alter column company set default '';
