-- Notifications dans l'application, créées par la base uniquement.
-- Aucune règle d'insertion : un utilisateur ne peut pas en envoyer.
begin;

alter table public.notifications drop constraint if exists notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check check (
  notification_type in ('tournament_reminder', 'new_tournament', 'result', 'cancellation',
    'payment_confirmed', 'team_invite', 'schedule', 'next_match')
);

-- Prévient les joueurs d'une équipe (capitaine compris). Une nouvelle non lue
-- remplace la précédente sur le même sujet, pour ne pas les accumuler.
create or replace function public.notify_team(
  p_team_id uuid, p_type text, p_title text, p_message text, p_topic text, p_tournament_id uuid
) returns void language plpgsql security definer set search_path = '' as $$
begin
  with recipients as (
    select captain_id as user_id from public.teams where id = p_team_id and captain_id is not null
    union
    select user_id from public.team_members where team_id = p_team_id and is_active
  ), outdated as (
    delete from public.notifications n using recipients r
    where n.user_id = r.user_id and not n.is_read
      and n.metadata ->> 'topic' = p_topic and n.metadata ->> 'team_id' = p_team_id::text
  )
  insert into public.notifications (user_id, notification_type, title, message, metadata)
  select user_id, p_type, p_title, p_message, jsonb_build_object(
    'topic', p_topic, 'tournament_id', p_tournament_id, 'team_id', p_team_id)
  from recipients;
end $$;

-- 1. Planning publié ou modifié -----------------------------------------------
-- save_schedule et shift_schedule écrivent schedule_settings après les matchs.
-- Seules les équipes qui jouent ou arbitrent encore sont prévenues.
create or replace function public.notify_schedule()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  team uuid;
begin
  if new.schedule_settings is null then return null; end if;
  for team in
    select mt.team_id from public.matches m join public.match_teams mt on mt.match_id = m.id
    where m.tournament_id = new.id and m.status <> 'finished' and m.scheduled_time is not null
    union
    select m.referee_team_id from public.matches m
    where m.tournament_id = new.id and m.status <> 'finished' and m.referee_team_id is not null
  loop
    perform public.notify_team(team, 'schedule',
      case when old.schedule_settings is null then 'Planning en ligne' else 'Horaires modifiés' end,
      new.title || case when old.schedule_settings is null
        then ' : retrouve tes horaires et tes terrains.'
        else ' : vérifie l''heure et le terrain de ton prochain match.' end,
      'schedule:' || new.id, new.id);
  end loop;
  return null;
end $$;

drop trigger if exists notify_schedule on public.tournaments;
create trigger notify_schedule after update of schedule_settings on public.tournaments
  for each row execute function public.notify_schedule();

create or replace function public.shift_schedule(p_tournament_id uuid, p_minutes integer)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.tournaments where id = p_tournament_id and status <> 'finished' for update;
  if not found then
    raise exception 'Tournoi introuvable, finalisé ou droits insuffisants';
  end if;
  if p_minutes is null or abs(p_minutes) > 240 then
    raise exception 'Décalage invalide';
  end if;
  update public.matches set scheduled_time = scheduled_time + make_interval(mins => p_minutes)
  where tournament_id = p_tournament_id and status <> 'finished' and scheduled_time is not null;
  -- Même valeur : sert à déclencher notify_schedule
  update public.tournaments set schedule_settings = schedule_settings where id = p_tournament_id;
end $$;

-- 2. Adversaire connu en phase finale -----------------------------------------
create or replace function public.notify_next_match()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  found_match record;
begin
  for found_match in
    select m.id, m.tournament_id, t.title,
      case m.match_type when 'round_32' then 'Seizième de finale' when 'round_16' then 'Huitième de finale'
        when 'quarter' then 'Quart de finale' when 'semi' then 'Demi-finale' when 'final' then 'Finale'
        else 'Match pour la 3e place' end
        || case when m.bracket = 'consolation' then ' (consolante)' else '' end as label,
      a.team_id as team_a, ta.team_name as name_a, b.team_id as team_b, tb.team_name as name_b
    from public.matches m
    join public.tournaments t on t.id = m.tournament_id
    join public.match_teams a on a.match_id = m.id and a.side = 'team_a'
    join public.match_teams b on b.match_id = m.id and b.side = 'team_b'
    join public.teams ta on ta.id = a.team_id
    join public.teams tb on tb.id = b.team_id
    where m.bracket is not null and m.id in (select match_id from inserted)
  loop
    perform public.notify_team(found_match.team_a, 'next_match', found_match.label || ' contre ' || found_match.name_b,
      found_match.title, 'match:' || found_match.id, found_match.tournament_id);
    perform public.notify_team(found_match.team_b, 'next_match', found_match.label || ' contre ' || found_match.name_a,
      found_match.title, 'match:' || found_match.id, found_match.tournament_id);
  end loop;
  return null;
end $$;

drop trigger if exists notify_next_match on public.match_teams;
create trigger notify_next_match after insert on public.match_teams
  referencing new table as inserted for each statement execute function public.notify_next_match();

-- Score corrigé ou tableau annulé : l'annonce de ce match n'est plus vraie
create or replace function public.forget_next_match()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications n using removed r
  where n.notification_type = 'next_match' and n.metadata ->> 'topic' = 'match:' || r.match_id;
  return null;
end $$;

drop trigger if exists forget_next_match on public.match_teams;
create trigger forget_next_match after delete on public.match_teams
  referencing old table as removed for each statement execute function public.forget_next_match();

-- 3. Classement final -----------------------------------------------------------
create or replace function public.notify_final_rank()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  tournament_title text;
  team_name text;
begin
  select t.title into tournament_title from public.tournaments t where t.id = new.tournament_id;
  select t.team_name into team_name from public.teams t where t.id = new.team_id;
  perform public.notify_team(new.team_id, 'result',
    team_name || ' termine ' || case when new.final_rank = 1 then '1er' else new.final_rank || 'e' end,
    tournament_title, 'result:' || new.tournament_id, new.tournament_id);
  return null;
end $$;

drop trigger if exists notify_final_rank on public.registrations;
create trigger notify_final_rank after update of final_rank on public.registrations
  for each row when (new.final_rank is not null and old.final_rank is distinct from new.final_rank)
  execute function public.notify_final_rank();

-- Ces fonctions ne s'appellent que depuis la base
revoke execute on function public.notify_team(uuid, text, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.notify_schedule() from public, anon, authenticated;
revoke execute on function public.notify_next_match() from public, anon, authenticated;
revoke execute on function public.forget_next_match() from public, anon, authenticated;
revoke execute on function public.notify_final_rank() from public, anon, authenticated;

-- Arrivée en direct dans l'application (chacun ne reçoit que les siennes, par RLS)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

commit;
