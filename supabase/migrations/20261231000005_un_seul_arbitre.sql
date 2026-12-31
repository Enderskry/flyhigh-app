-- Un seul téléphone compte les points : le premier membre qui lance l'arbitrage bloque les autres.
begin;

alter table public.matches add column if not exists referee_user_id uuid;

-- Match terminé, remis à jouer ou confié à une autre équipe : la place se libère
create or replace function public.clear_live_sets()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status <> 'ongoing' then
    new.live_sets := null;
    new.referee_user_id := null;
  end if;
  return new;
end $$;

create or replace function public.clear_referee_user()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.referee_user_id := null;
  return new;
end $$;

drop trigger if exists clear_referee_user on public.matches;
create trigger clear_referee_user before update of referee_team_id on public.matches
  for each row when (old.referee_team_id is distinct from new.referee_team_id)
  execute function public.clear_referee_user();

-- Vérifie que l'utilisateur peut arbitrer ce match, le verrouille et réserve l'arbitrage
create or replace function public.lock_refereed_match(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  t public.tournaments;
  me uuid := auth.uid();
begin
  select * into m from public.matches where id = p_match_id for update;
  if m.id is null or me is null or m.referee_team_id is null or not (
    exists (select 1 from public.teams where id = m.referee_team_id and captain_id = me)
    or exists (select 1 from public.team_members where team_id = m.referee_team_id and user_id = me and is_active)
  ) then
    raise exception 'Ton équipe n''arbitre pas ce match';
  end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if t.schedule_settings ->> 'referee_scoring' is distinct from 'true' then
    raise exception 'Le club saisit lui-même les scores de ce tournoi';
  end if;
  if m.status = 'finished' or t.status = 'finished' then
    raise exception 'Ce match a déjà un score : seul le club peut le corriger';
  end if;
  if (select count(*) from public.match_teams where match_id = m.id) < 2 then
    raise exception 'Les deux équipes ne sont pas encore connues';
  end if;
  if m.referee_user_id <> me then
    raise exception '% arbitre déjà ce match', coalesce(
      (select nullif(trim(first_name), '') from public.profiles where id = m.referee_user_id), 'Un coéquipier');
  end if;
  if m.referee_user_id is null then
    update public.matches set referee_user_id = me where id = m.id;
  end if;
end $$;

create or replace function public.start_refereeing(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_refereed_match(p_match_id);
end $$;

-- L'arbitre laisse sa place, ou le club la libère (téléphone en panne). Le score est gardé.
create or replace function public.release_refereeing(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.matches m set referee_user_id = null
  where m.id = p_match_id and (
    m.referee_user_id = auth.uid()
    or exists (select 1 from public.tournaments t join public.clubs c on c.id = t.club_id
      where t.id = m.tournament_id and c.user_id = auth.uid())
  );
  if not found then
    raise exception 'Seul l''arbitre ou le club peut libérer l''arbitrage';
  end if;
end $$;

create or replace function public.referee_live_score(p_match_id uuid, p_sets jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_refereed_match(p_match_id);
  if jsonb_typeof(p_sets) is distinct from 'array' or jsonb_array_length(p_sets) not between 1 and 3 or exists (
    select 1 from jsonb_array_elements(p_sets) s
    where s::text !~ '^\[[0-9]{1,2}, [0-9]{1,2}\]$'
  ) then
    raise exception 'Score invalide';
  end if;
  if p_sets = '[[0, 0]]'::jsonb then
    update public.matches set status = 'scheduled', started_at = null where id = p_match_id;
    -- Revenir à 0-0 ne libère pas la place
    update public.matches set referee_user_id = auth.uid() where id = p_match_id;
  else
    update public.matches set status = 'ongoing', live_sets = p_sets, started_at = coalesce(started_at, now())
    where id = p_match_id;
  end if;
end $$;

revoke execute on function public.clear_referee_user() from public, anon, authenticated;
revoke execute on function public.start_refereeing(uuid) from public, anon;
revoke execute on function public.release_refereeing(uuid) from public, anon;
grant execute on function public.start_refereeing(uuid) to authenticated;
grant execute on function public.release_refereeing(uuid) to authenticated;

commit;
