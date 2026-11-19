-- ============================================================================
-- 0015 — Chat guards + read receipts + nav badge counts (Phase 14C)
-- ============================================================================

-- --- A closed conversation stays closed --------------------------------------
-- conversations_update lets either participant update the row (stage changes,
-- closing). Without this guard the *other* person could flip a polite goodbye
-- (or a block) back to 'active' and keep messaging.
create or replace function public.guard_conversation_update()
returns trigger
language plpgsql
as $$
begin
  if new.match_id <> old.match_id then
    raise exception 'match_id is immutable' using errcode = 'check_violation';
  end if;
  if old.status = 'closed' and new.status <> 'closed' then
    raise exception 'A closed conversation cannot be reopened.' using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists conversations_guard_update on public.conversations;
create trigger conversations_guard_update
  before update on public.conversations
  for each row execute function public.guard_conversation_update();

-- --- Read receipts (private; powers unread dots + nav badges) ----------------
create table if not exists public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  last_read_at    timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

alter table public.conversation_reads enable row level security;

drop policy if exists conversation_reads_owner on public.conversation_reads;
create policy conversation_reads_owner on public.conversation_reads for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and public.is_in_conversation(conversation_id));

create or replace function public.mark_conversation_read(p_conversation uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.conversation_reads (conversation_id, user_id, last_read_at)
  select p_conversation, auth.uid(), now()
  where public.is_in_conversation(p_conversation)
  on conflict (conversation_id, user_id) do update set last_read_at = now();
$$;

-- One round-trip for the app shell's badges.
create or replace function public.nav_counts()
returns table (unread_chats integer, likes_you integer, todays_left integer)
language sql
stable
security definer
set search_path = public
as $$
  with me as (select auth.uid() as id),
  my_convos as (
    select c.id
    from public.conversations c
    join public.matches m on m.id = c.match_id, me
    where me.id in (m.user_a, m.user_b)
  )
  select
    (select count(*)::int from my_convos mc, me
      where exists (
        select 1 from public.messages msg
        where msg.conversation_id = mc.id
          and msg.sender_id <> me.id
          and msg.created_at > coalesce(
            (select r.last_read_at from public.conversation_reads r
             where r.conversation_id = mc.id and r.user_id = me.id),
            'epoch'::timestamptz)
      )),
    (select count(*)::int from public.likes_received()),
    (select count(*)::int from public.daily_suggestions d, me
      where d.user_id = me.id and d.suggested_on = current_date and not d.acted);
$$;

grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.nav_counts() to authenticated;
