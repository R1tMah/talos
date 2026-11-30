-- The owner's exact words for a write (spec principle 2.8: user text is saved verbatim).
--
-- The Claude connector stamps every actions row it writes with the message that asked
-- for it. Chat's messages are already kept in message_log, so chat leaves this null, and
-- so do older rows. Nothing reads it to decide anything; it's the record of what was said.

alter table public.actions add column source_text text;
