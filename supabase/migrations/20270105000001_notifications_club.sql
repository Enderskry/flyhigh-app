-- Notifications des clubs : inscriptions, désinscriptions, tournoi complet et scores des arbitres.
-- L'envoi vers le téléphone est déjà fait par le trigger send_push.

begin;

alter table public.notifications drop constraint if exists notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check check (
  notification_type in ('tournament_reminder', 'new_tournament', 'result', 'cancellation',
    'payment_confirmed', 'team_invite', 'schedule', 'next_match', 'team_search', 'match_soon',
    'registration', 'tournament_full', 'withdrawal', 'referee_score')
);

-- Texte saisi par un utilisateur : une seule ligne, longueur limitée
create or replace function public.short_text(p_text text, p_max integer)
returns text language sql immutable set search_path = '' as $$
  select case when length(t) > p_max then rtrim(left(t, p_max - 1)) || '…' else t end
  from (select nullif(trim(regexp_replace(p_text, '[[:cntrl:][:space:]]+', ' ', 'g')), '') as t) x;
$$;

-- Prévient le club du tournoi, sauf de ce qu'il vient de faire lui-même
create or replace function public.notify_club(
  p_tournament_id uuid, p_type text, p_title text, p_message text, p_topic text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
begin
  select c.user_id into owner from public.tournaments t join public.clubs c on c.id = t.club_id
  where t.id = p_tournament_id;
  if owner is null or owner = auth.uid() then return; end if;
  delete from public.notifications
  where user_id = owner and not is_read and metadata ->> 'topic' = p_topic;
  insert into public.notifications (user_id, notification_type, title, message, metadata)
  values (owner, p_type, p_title, p_message,
    jsonb_build_object('topic', p_topic, 'tournament_id', p_tournament_id));
end $$;

-- 1. Inscription, tournoi complet et désinscription ---------------------------------------
-- Un sujet par équipe : sa désinscription remplace son inscription, sans toucher aux autres équipes.
create or replace function public.notify_registration()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r public.registrations;
  t public.tournaments;
  team text;
  places text;
  taken integer;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into t from public.tournaments where id = r.tournament_id;
  -- Tournoi supprimé avec ses inscriptions, ou ménage fait depuis le tableau de bord
  if t.id is null or (tg_op = 'DELETE' and (auth.uid() is null or t.status in ('draft', 'finished', 'cancelled'))) then
    return null;
  end if;

  -- current_teams n'est pas encore à jour à ce moment
  select count(*) into taken from public.registrations where tournament_id = t.id;
  places := public.short_text(t.title, 60) || ' · ' || taken || '/' || t.max_teams || ' équipes';
  -- Équipe supprimée : son nom n'existe plus
  team := coalesce((select public.short_text(team_name, 40) from public.teams where id = r.team_id), 'Une équipe');

  if tg_op = 'DELETE' then
    perform public.notify_club(t.id, 'withdrawal', 'Désinscription : ' || team, places,
      'registration:' || t.id || ':' || r.team_id);
  elsif taken >= t.max_teams then
    perform public.notify_club(t.id, 'tournament_full', 'Tournoi complet', 'Dernière inscrite : ' || team || E'\n' || places,
      'registration:' || t.id || ':' || r.team_id);
  else
    perform public.notify_club(t.id, 'registration', 'Nouvelle équipe : ' || team, places,
      'registration:' || t.id || ':' || r.team_id);
  end if;
  return null;
exception when others then
  -- Une notification ratée ne doit jamais empêcher une inscription
  raise warning 'Notification du club impossible : %', sqlerrm;
  return null;
end $$;

drop trigger if exists notify_registration on public.registrations;
create trigger notify_registration after insert or delete on public.registrations
  for each row execute function public.notify_registration();

-- 2. Score envoyé par l'équipe qui arbitre --------------------------------------------------
create or replace function public.notify_referee_score(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s record;
begin
  select m.tournament_id, t.title, m.best_of,
    public.short_text(ta.team_name, 40) as name_a, public.short_text(tb.team_name, 40) as name_b,
    public.short_text(tr.team_name, 40) as referee, a.final_score as score_a, b.final_score as score_b,
    concat_ws(', ', a.score_set1 || '-' || b.score_set1, a.score_set2 || '-' || b.score_set2,
      a.score_set3 || '-' || b.score_set3) as sets
  into s
  from public.matches m
  join public.tournaments t on t.id = m.tournament_id
  join public.match_teams a on a.match_id = m.id and a.side = 'team_a'
  join public.match_teams b on b.match_id = m.id and b.side = 'team_b'
  join public.teams ta on ta.id = a.team_id
  join public.teams tb on tb.id = b.team_id
  join public.teams tr on tr.id = m.referee_team_id
  where m.id = p_match_id;
  if not found then return; end if;

  perform public.notify_club(s.tournament_id, 'referee_score',
    s.name_a || ' ' || s.score_a || '-' || s.score_b || ' ' || s.name_b,
    case when s.best_of = 3 then 'Sets : ' || s.sets || E'\n' else '' end
      || 'Arbitré par ' || s.referee || ' · ' || public.short_text(s.title, 60),
    'score:' || p_match_id);
exception when others then
  -- Une notification ratée ne doit jamais faire perdre un score
  raise warning 'Notification du club impossible : %', sqlerrm;
end $$;

-- Même fonction qu'avant, avec la notification en plus : le club qui saisit passe par save_match_score
create or replace function public.referee_save_score(p_match_id uuid, p_sets jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_refereed_match(p_match_id);
  if coalesce(jsonb_array_length(p_sets), 0) = 0 then
    raise exception 'Score invalide';
  end if;
  perform public.save_match_score(p_match_id, p_sets);
  perform public.notify_referee_score(p_match_id);
end $$;

revoke execute on function public.short_text(text, integer) from public, anon, authenticated;
revoke execute on function public.notify_club(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_registration() from public, anon, authenticated;
revoke execute on function public.notify_referee_score(uuid) from public, anon, authenticated;
revoke execute on function public.referee_save_score(uuid, jsonb) from public, anon;
grant execute on function public.referee_save_score(uuid, jsonb) to authenticated;

commit;
