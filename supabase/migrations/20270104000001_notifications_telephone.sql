-- Notifications sur le téléphone, appli fermée, et rappel avant chaque match.
-- Chaque ligne de « notifications » part vers le service d'Expo, qui la confie à Google ou Apple.

begin;

-- pg_net envoie les requêtes sans faire attendre l'utilisateur, pg_cron lance le rappel
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
end $$;

-- 1. Téléphones enregistrés. Aucun accès direct : un jeton permet d'écrire à son propriétaire. ---
create table if not exists public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[^\]]{1,200}\]$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

-- Appelée à chaque ouverture de l'appli. Le téléphone suit le dernier compte connecté.
create or replace function public.register_push_token(p_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  insert into public.push_tokens (token, user_id) values (p_token, auth.uid())
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
  -- Téléphones plus utilisés, ou trop nombreux pour un seul compte
  delete from public.push_tokens where updated_at < now() - interval '60 days'
    or (user_id = auth.uid() and token not in (
      select token from public.push_tokens where user_id = auth.uid() order by updated_at desc limit 10));
end $$;

create or replace function public.unregister_push_token(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

-- 2. Envoi ------------------------------------------------------------------------------------------
create or replace function public.send_push()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  batch jsonb;
begin
  -- Expo accepte 100 messages par requête
  for batch in
    select jsonb_agg(message) from (
      select (row_number() over () - 1) / 100 as page, jsonb_build_object(
        'to', p.token, 'title', i.title, 'body', i.message, 'sound', 'default',
        'priority', 'high', 'channelId', 'default',
        -- Un rappel de match n'a plus d'intérêt une heure après
        'ttl', case when i.notification_type = 'match_soon' then 3600 else 86400 end,
        'data', jsonb_build_object('type', i.notification_type,
          'tournament_id', i.metadata -> 'tournament_id', 'team_id', i.metadata -> 'team_id')) as message
      from inserted i join public.push_tokens p on p.user_id = i.user_id
    ) messages group by page
  loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  end loop;
  return null;
exception when others then
  -- Un envoi raté ne doit jamais empêcher d'enregistrer un score ou un planning
  raise warning 'Envoi des notifications impossible : %', sqlerrm;
  return null;
end $$;

drop trigger if exists send_push on public.notifications;
create trigger send_push after insert on public.notifications
  referencing new table as inserted for each statement execute function public.send_push();

-- 3. Rappel 15 minutes avant, pour ceux qui jouent et ceux qui arbitrent -------------------------------
alter table public.notifications drop constraint if exists notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check check (
  notification_type in ('tournament_reminder', 'new_tournament', 'result', 'cancellation',
    'payment_confirmed', 'team_invite', 'schedule', 'next_match', 'team_search', 'match_soon')
);

-- Horaire déjà rappelé : si le club décale le match, le rappel repart
alter table public.matches add column if not exists reminded_for timestamptz;
create index if not exists matches_scheduled_time on public.matches (scheduled_time) where status <> 'finished';

create or replace function public.remind_matches()
returns void language plpgsql security definer set search_path = '' as $$
declare
  m record;
  place text;
  teams text;
begin
  for m in
    update public.matches x set reminded_for = x.scheduled_time
    from public.tournaments t
    where t.id = x.tournament_id and t.status not in ('finished', 'cancelled', 'draft')
      and x.status = 'scheduled'
      and x.scheduled_time > now() and x.scheduled_time <= now() + interval '15 minutes'
      and x.reminded_for is distinct from x.scheduled_time
    returning x.id, x.tournament_id, x.scheduled_time, x.court_number, x.referee_team_id, t.title
  loop
    -- Heure de métropole, comme tous les clubs actuels
    place := to_char(m.scheduled_time at time zone 'Europe/Paris', 'HH24"h"MI')
      || coalesce(' · terrain ' || m.court_number, '');
    select string_agg(t.team_name, ' contre ' order by mt.side) into teams
    from public.match_teams mt join public.teams t on t.id = mt.team_id where mt.match_id = m.id;

    perform public.notify_team(mt.team_id, 'match_soon', 'Tu joues à ' || place,
      coalesce(teams, m.title), 'soon:' || m.id, m.tournament_id)
    from public.match_teams mt where mt.match_id = m.id;
    if m.referee_team_id is not null then
      perform public.notify_team(m.referee_team_id, 'match_soon', 'Tu arbitres à ' || place,
        coalesce(teams, m.title), 'soon:' || m.id, m.tournament_id);
    end if;
  end loop;
end $$;

-- Toutes les minutes, et un ménage du journal chaque semaine
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('remind-matches', '* * * * *', 'select public.remind_matches()');
    perform cron.schedule('clean-cron-log', '17 3 * * 1',
      'delete from cron.job_run_details where end_time < now() - interval ''7 days''');
  end if;
end $$;

revoke execute on function public.send_push() from public, anon, authenticated;
revoke execute on function public.remind_matches() from public, anon, authenticated;
revoke execute on function public.register_push_token(text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

commit;
