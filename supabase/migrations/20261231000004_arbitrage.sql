-- Arbitrage depuis l'application : l'équipe qui arbitre compte les points et envoie le score.
-- L'option se règle par tournoi : schedule_settings.referee_scoring.
begin;

-- Score du match en cours, set par set : [[21, 15], [8, 6]]. Vide hors match.
alter table public.matches add column if not exists live_sets jsonb;

create or replace function public.clear_live_sets()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status <> 'ongoing' then new.live_sets := null; end if;
  return new;
end $$;

drop trigger if exists clear_live_sets on public.matches;
create trigger clear_live_sets before update of status on public.matches
  for each row execute function public.clear_live_sets();

-- Vérifie que l'utilisateur fait partie de l'équipe qui arbitre ce match, et verrouille le match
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
end $$;

-- Points au fil du match, visibles par tous. Un match remis à 0-0 redevient « à jouer ».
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
  else
    update public.matches set status = 'ongoing', live_sets = p_sets, started_at = coalesce(started_at, now())
    where id = p_match_id;
  end if;
end $$;

-- Score final : ensuite, seul le club peut le corriger
create or replace function public.referee_save_score(p_match_id uuid, p_sets jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_refereed_match(p_match_id);
  if coalesce(jsonb_array_length(p_sets), 0) = 0 then
    raise exception 'Score invalide';
  end if;
  perform public.save_match_score(p_match_id, p_sets);
end $$;

revoke execute on function public.clear_live_sets() from public, anon, authenticated;
revoke execute on function public.lock_refereed_match(uuid) from public, anon, authenticated;
revoke execute on function public.referee_live_score(uuid, jsonb) from public, anon;
revoke execute on function public.referee_save_score(uuid, jsonb) from public, anon;
grant execute on function public.referee_live_score(uuid, jsonb) to authenticated;
grant execute on function public.referee_save_score(uuid, jsonb) to authenticated;

commit;
