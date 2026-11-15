-- ============================================================================
-- 0013 — Community meetups (F14): capacity-aware RSVP
-- ============================================================================
-- events + rsvps tables already exist (0007). These RPCs make RSVP atomic:
-- fill "going" up to capacity, then "waitlist"; on cancel, promote the earliest
-- waitlisted attendee.
-- ============================================================================

create or replace function public.rsvp_to_event(p_event uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me      uuid := auth.uid();
  ev      public.events%rowtype;
  going   integer;
  new_status rsvp_status;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into ev from public.events where id = p_event;
  if ev.id is null or ev.status <> 'published' then
    raise exception 'Event not available.';
  end if;

  select count(*) into going
  from public.rsvps
  where event_id = p_event and status = 'going' and user_id <> me;

  if ev.capacity is null or going < ev.capacity then
    new_status := 'going';
  else
    new_status := 'waitlist';
  end if;

  insert into public.rsvps (event_id, user_id, status)
  values (p_event, me, new_status)
  on conflict (event_id, user_id) do update set status = excluded.status;

  return new_status::text;
end;
$$;

create or replace function public.cancel_rsvp(p_event uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me        uuid := auth.uid();
  ev        public.events%rowtype;
  going     integer;
  promote   uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;
  update public.rsvps set status = 'cancelled'
   where event_id = p_event and user_id = me;

  select * into ev from public.events where id = p_event;
  if ev.capacity is null then return; end if;

  select count(*) into going from public.rsvps
   where event_id = p_event and status = 'going';

  if going < ev.capacity then
    -- Promote the earliest person on the waitlist.
    select user_id into promote from public.rsvps
     where event_id = p_event and status = 'waitlist'
     order by created_at
     limit 1;
    if promote is not null then
      update public.rsvps set status = 'going'
       where event_id = p_event and user_id = promote;
    end if;
  end if;
end;
$$;

grant execute on function public.rsvp_to_event(uuid) to authenticated;
grant execute on function public.cancel_rsvp(uuid) to authenticated;
