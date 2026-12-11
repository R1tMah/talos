-- Multi-user, phase 3, part 3: a Gmail message id is unique only within one mailbox, so the
-- Inbox scan's memory of what it classified is keyed per user. Two users' scans can see the
-- same id (a thread both were on, or by chance) and each keeps their own.
--
-- pending_inbox_updates already has unique (user_id, message_id) since 20261211100000; its
-- foreign key now names the user too, so a pending update points at its own user's message.
do $$
begin
  lock table public.inbox_messages, public.pending_inbox_updates in share row exclusive mode;
  alter table public.pending_inbox_updates drop constraint pending_inbox_updates_message_id_fkey;
  alter table public.inbox_messages drop constraint inbox_messages_pkey;
  alter table public.inbox_messages add constraint inbox_messages_pkey primary key (user_id, message_id);
  alter table public.pending_inbox_updates add constraint pending_inbox_updates_message_id_fkey
    foreign key (user_id, message_id) references public.inbox_messages (user_id, message_id);
end
$$;
