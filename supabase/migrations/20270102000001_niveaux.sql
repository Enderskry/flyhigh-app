-- Six niveaux au lieu de trois, et un niveau par format de jeu.
-- Les valeurs existantes gardent leur sens : on ajoute « casual », « confirmed », et « expert » pour les équipes.

begin;

alter table public.profiles add column if not exists format_levels jsonb not null default '{}';
alter table public.profiles drop constraint if exists profiles_format_levels_check;
alter table public.profiles add constraint profiles_format_levels_check check (
  format_levels - '2x2' - '4x4' - '6x6' = '{}'::jsonb
  and coalesce(format_levels ->> '2x2', 'beginner') in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert')
  and coalesce(format_levels ->> '4x4', 'beginner') in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert')
  and coalesce(format_levels ->> '6x6', 'beginner') in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert')
);

alter table public.profiles drop constraint if exists profiles_skill_level_check;
alter table public.profiles add constraint profiles_skill_level_check check (skill_level in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert'));
alter table public.teams drop constraint if exists teams_team_level_check;
alter table public.teams add constraint teams_team_level_check check (team_level in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert'));
alter table public.player_searches drop constraint if exists player_searches_level_check;
alter table public.player_searches add constraint player_searches_level_check check (level in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert'));
alter table public.team_openings drop constraint if exists team_openings_level_check;
alter table public.team_openings add constraint team_openings_level_check check (level in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert'));

-- Rang du niveau, de 1 à 6. Deux niveaux sont proches s'ils se suivent.
create or replace function public.level_rank(p_level text)
returns integer language sql immutable set search_path = '' as $$
  select array_position(array['beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert'], p_level);
$$;
revoke execute on function public.level_rank(text) from public, anon, authenticated;

-- Seuls les capitaines qui cherchent un niveau proche sont prévenus
create or replace function public.look_for_team(p_tournament_id uuid, p_level text, p_position text, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  title text := public.check_search_open(p_tournament_id);
  is_new boolean;
  captain uuid;
begin
  if public.team_in_tournament(p_tournament_id, me) is not null then
    raise exception 'Tu as déjà une équipe pour ce tournoi';
  end if;
  is_new := not exists (select 1 from public.player_searches where tournament_id = p_tournament_id and user_id = me);
  insert into public.player_searches (tournament_id, user_id, player_name, level, position, message)
  values (p_tournament_id, me, public.first_name_of(me), p_level, coalesce(p_position, 'any'), nullif(trim(p_message), ''))
  on conflict (tournament_id, user_id) do update set player_name = excluded.player_name,
    level = excluded.level, position = excluded.position, message = excluded.message;
  if is_new then
    for captain in
      select t.captain_id from public.team_openings o join public.teams t on t.id = o.team_id
      where o.tournament_id = p_tournament_id
        and (o.level is null or p_level is null
          or abs(public.level_rank(o.level) - public.level_rank(p_level)) <= 1)
    loop
      perform public.notify_search(captain, public.first_name_of(me) || ' cherche une équipe', title,
        'searches:' || p_tournament_id, p_tournament_id);
    end loop;
  end if;
end $$;

-- Même règle dans l'autre sens
create or replace function public.look_for_players(
  p_tournament_id uuid, p_team_id uuid, p_spots integer, p_level text, p_message text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  title text := public.check_search_open(p_tournament_id);
  is_new boolean;
  player uuid;
begin
  if not public.is_captain(p_team_id) then
    raise exception 'Seul le capitaine peut chercher des joueurs';
  end if;
  if not exists (select 1 from public.registrations where tournament_id = p_tournament_id and team_id = p_team_id) then
    raise exception 'Inscris d''abord ton équipe à ce tournoi';
  end if;
  is_new := not exists (select 1 from public.team_openings where tournament_id = p_tournament_id and team_id = p_team_id);
  insert into public.team_openings (tournament_id, team_id, spots, level, message)
  values (p_tournament_id, p_team_id, p_spots, p_level, nullif(trim(p_message), ''))
  on conflict (tournament_id, team_id) do update set
    spots = excluded.spots, level = excluded.level, message = excluded.message;
  if is_new then
    for player in select s.user_id from public.player_searches s
      where s.tournament_id = p_tournament_id
        and (s.level is null or p_level is null
          or abs(public.level_rank(s.level) - public.level_rank(p_level)) <= 1)
    loop
      perform public.notify_search(player,
        (select team_name from public.teams where id = p_team_id) || ' cherche du monde', title,
        'openings:' || p_tournament_id, p_tournament_id);
    end loop;
  end if;
end $$;

-- Le niveau du joueur est celui du format du tournoi
create or replace function public.ask_to_join(p_opening_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  o public.team_openings;
  s public.player_searches;
  team public.teams;
  added integer;
begin
  select * into o from public.team_openings where id = p_opening_id;
  if o.id is null then raise exception 'Cette équipe ne cherche plus de joueur'; end if;
  perform public.check_search_open(o.tournament_id);
  if public.team_in_tournament(o.tournament_id, me) is not null then
    raise exception 'Tu as déjà une équipe pour ce tournoi';
  end if;
  select * into s from public.player_searches where tournament_id = o.tournament_id and user_id = me;
  select * into team from public.teams where id = o.team_id;
  insert into public.join_requests (tournament_id, team_id, user_id, kind, player_name, level, position)
  values (o.tournament_id, o.team_id, me, 'request', public.first_name_of(me),
    coalesce(s.level, (select coalesce(p.format_levels ->> t.format, p.skill_level)
      from public.profiles p, public.tournaments t where p.id = me and t.id = o.tournament_id)), s.position)
  on conflict (tournament_id, team_id, user_id) do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.notify_search(team.captain_id, public.first_name_of(me) || ' veut rejoindre ' || team.team_name,
      'À toi d''accepter ou non.', 'join:' || o.tournament_id || ':' || me, o.tournament_id);
  end if;
end $$;

-- L'équipe prend le niveau du milieu de ses joueurs
create or replace function public.group_players(p_tournament_id uuid, p_team_name text, p_search_ids uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  title text := public.check_search_open(p_tournament_id);
  players uuid[];
  player uuid;
  new_team uuid;
begin
  if not public.organizes(p_tournament_id) then
    raise exception 'Seul le club organisateur peut former des équipes';
  end if;
  if char_length(trim(coalesce(p_team_name, ''))) not between 3 and 60 then
    raise exception 'Le nom doit contenir au moins 3 caractères';
  end if;
  select array_agg(s.user_id order by x.position) into players
  from unnest(p_search_ids) with ordinality x(id, position)
  join public.player_searches s on s.id = x.id and s.tournament_id = p_tournament_id;
  if coalesce(cardinality(players), 0) <> coalesce(cardinality(p_search_ids), 0) then
    raise exception 'Un des joueurs ne cherche plus d''équipe : actualise la liste';
  end if;
  if coalesce(cardinality(players), 0) not between 2 and 12
     or (select count(distinct u) from unnest(players) u) <> cardinality(players) then
    raise exception 'Choisis au moins 2 joueurs';
  end if;

  insert into public.teams (captain_id, team_name, team_level)
  values (players[1], trim(p_team_name),
    (select (array_agg(level order by public.level_rank(level)))[(count(*) + 1) / 2]
     from public.player_searches
     where tournament_id = p_tournament_id and user_id = any(players) and level is not null))
  returning id into new_team;
  -- Même ordre pour tous, pour que deux regroupements ne se bloquent pas
  for player in select u from unnest(players) u order by u loop
    perform public.add_player(p_tournament_id, new_team, player);
  end loop;
  update public.team_members set role = 'captain' where team_id = new_team and user_id = players[1];
  -- Les règles habituelles s'appliquent (places, date limite)
  insert into public.registrations (tournament_id, team_id, payment_status, is_confirmed)
  values (p_tournament_id, new_team, 'pending', true);
  foreach player in array players loop
    perform public.notify_search(player, 'Le club t''a trouvé une équipe : ' || trim(p_team_name),
      case when player = players[1] then title || '. Tu es capitaine.' else title end,
      'answer:' || new_team, p_tournament_id);
  end loop;
  return new_team;
end $$;

commit;
