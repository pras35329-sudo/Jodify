-- ============================================================================
-- 0011 — Chat: realtime, responsiveness (F10), conversation limit (F9)
-- ============================================================================

-- --- Enable Supabase Realtime on chat tables ---------------------------------
-- RLS still applies, so each client only receives rows it may SELECT.
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.conversations;
exception when duplicate_object then null; end $$;

-- --- user_metrics: private responsiveness score (F10) ------------------------
-- Private: owner can read, nobody else; the ML ranker reads it via service role.
create table public.user_metrics (
  user_id              uuid primary key references public.profiles (id) on delete cascade,
  responsiveness_score numeric(5,4) not null default 0.5,  -- 0..1, higher = faster replies
  avg_reply_hours      numeric(8,2),
  samples              integer not null default 0,
  updated_at           timestamptz not null default now()
);

comment on table public.user_metrics is
  'Private per-user engagement metrics (responsiveness). Used in ranking; never shown publicly.';

alter table public.user_metrics enable row level security;

create policy user_metrics_owner_select on public.user_metrics
  for select to authenticated using (user_id = (select auth.uid()));
-- No insert/update policy: only the trigger (SECURITY DEFINER) and service role write.

-- --- Responsiveness: update on reply (F10) -----------------------------------
-- When a user replies, score how quickly they responded to the other person's
-- last message and fold it into an exponential moving average.
create or replace function public.update_responsiveness()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  last_other   timestamptz;
  latency_hours numeric;
  msg_score    numeric;
begin
  select max(m.created_at) into last_other
  from public.messages m
  where m.conversation_id = new.conversation_id
    and m.sender_id <> new.sender_id
    and m.created_at < new.created_at;

  if last_other is not null then
    latency_hours := extract(epoch from (new.created_at - last_other)) / 3600.0;
    -- Reply within 48h scores > 0; instant reply ≈ 1.
    msg_score := greatest(0.0, 1.0 - latency_hours / 48.0);

    insert into public.user_metrics (user_id, responsiveness_score, avg_reply_hours, samples, updated_at)
    values (new.sender_id, msg_score, latency_hours, 1, now())
    on conflict (user_id) do update set
      responsiveness_score = round(0.8 * public.user_metrics.responsiveness_score + 0.2 * msg_score, 4),
      avg_reply_hours = round((coalesce(public.user_metrics.avg_reply_hours, 0) * public.user_metrics.samples + latency_hours)
                              / (public.user_metrics.samples + 1), 2),
      samples = public.user_metrics.samples + 1,
      updated_at = now();
  end if;
  return new;
end;
$$;

create trigger messages_update_responsiveness
  after insert on public.messages
  for each row execute function public.update_responsiveness();

-- --- Conversation limit (F9): at most 5 open conversations -------------------
-- Enforced when a user sends their FIRST message in a conversation.
create or replace function public.enforce_conversation_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  already boolean;
  open_count integer;
begin
  select exists (
    select 1 from public.messages m
    where m.sender_id = new.sender_id and m.conversation_id = new.conversation_id
  ) into already;
  if already then
    return new;  -- already active in this conversation; no new slot used
  end if;

  select count(distinct m.conversation_id) into open_count
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  where m.sender_id = new.sender_id
    and c.status = 'active'
    and m.conversation_id <> new.conversation_id;

  if open_count >= 5 then
    raise exception 'You have 5 open conversations. Close one before starting another.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger messages_enforce_limit
  before insert on public.messages
  for each row execute function public.enforce_conversation_limit();
