-- Recherche d'équipe, toujours liée à un tournoi : joueurs seuls, équipes incomplètes, demandes et invitations.
-- Tout s'écrit par les fonctions ci-dessous. Les profils restent privés : seul le prénom est recopié.
begin;

create table if not exists public.player_searches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  player_name text not null,
  level text check (level in ('beginner', 'intermediate', 'advanced')),
  position text not null default 'any' check (position in ('any', 'setter', 'hitter', 'middle', 'libero')),
  message text check (char_length(message) <= 140),
  created_at timestamptz not null default now(),
  unique (tournament_id, user_id)
);

create table if not exists public.team_openings (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  spots integer not null check (spots between 1 and 6),
  level text check (level in ('beginner', 'intermediate', 'advanced')),
  message text check (char_length(message) <= 140),
  created_at timestamptz not null default now(),
  unique (tournament_id, team_id)
);

-- « request » : le joueur demande, le capitaine répond. « invite » : l'inverse.
create table if not exists public.join_requests (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('request', 'invite')),
  player_name text not null,
  level text,
  position text,
  created_at timestamptz not null default now(),
  unique (tournament_id, team_id, user_id)
);

create index if not exists player_searches_user on public.player_searches (user_id);
create index if not exists team_openings_team on public.team_openings (team_id);
create index if not exists join_requests_team on public.join_requests (team_id);
create index if not exists join_requests_user on public.join_requests (user_id);

-- Droits : lecture et retrait seulement -----------------------------------------
create or replace function public.is_captain(p_team_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teams where id = p_team_id and captain_id = auth.uid());
$$;

create or replace function public.organizes(p_tournament_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tournaments t join public.clubs c on c.id = t.club_id
                 where t.id = p_tournament_id and c.user_id = auth.uid());
$$;

revoke execute on function public.is_captain(uuid) from public, anon;
revoke execute on function public.organizes(uuid) from public, anon;
grant execute on function public.is_captain(uuid) to authenticated;
grant execute on function public.organizes(uuid) to authenticated;

alter table public.player_searches enable row level security;
alter table public.team_openings enable row level security;
alter table public.join_requests enable row level security;
revoke all on public.player_searches, public.team_openings, public.join_requests from anon, authenticated;
grant select, delete on public.player_searches, public.team_openings, public.join_requests to authenticated;

drop policy if exists player_searches_read on public.player_searches;
create policy player_searches_read on public.player_searches for select to authenticated using (true);
drop policy if exists player_searches_delete on public.player_searches;
create policy player_searches_delete on public.player_searches for delete to authenticated
  using (user_id = (select auth.uid()) or public.organizes(tournament_id));

drop policy if exists team_openings_read on public.team_openings;
create policy team_openings_read on public.team_openings for select to authenticated using (true);
drop policy if exists team_openings_delete on public.team_openings;
create policy team_openings_delete on public.team_openings for delete to authenticated
  using (public.is_captain(team_id) or public.organizes(tournament_id));

drop policy if exists join_requests_read on public.join_requests;
create policy join_requests_read on public.join_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.is_captain(team_id));
-- Seul celui qui a envoyé retire directement : l'autre répond par answer_join_request
drop policy if exists join_requests_delete on public.join_requests;
create policy join_requests_delete on public.join_requests for delete to authenticated
  using ((kind = 'request' and user_id = (select auth.uid())) or (kind = 'invite' and public.is_captain(team_id)));

-- Outils internes -----------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check check (
  notification_type in ('tournament_reminder', 'new_tournament', 'result', 'cancellation',
    'payment_confirmed', 'team_invite', 'schedule', 'next_match', 'team_search')
);

-- Une nouvelle non lue remplace la précédente sur le même sujet
create or replace function public.notify_search(
  p_user_id uuid, p_title text, p_message text, p_topic text, p_tournament_id uuid
) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications
  where user_id = p_user_id and not is_read and metadata ->> 'topic' = p_topic;
  insert into public.notifications (user_id, notification_type, title, message, metadata)
  values (p_user_id, 'team_search', p_title, p_message,
    jsonb_build_object('topic', p_topic, 'tournament_id', p_tournament_id));
end $$;

/* Équipe avec laquelle ce joueur est inscrit au tournoi */
create or replace function public.team_in_tournament(p_tournament_id uuid, p_user_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select r.team_id from public.registrations r join public.teams t on t.id = r.team_id
  where r.tournament_id = p_tournament_id and (t.captain_id = p_user_id or exists (
    select 1 from public.team_members m where m.team_id = t.id and m.user_id = p_user_id and m.is_active))
  limit 1;
$$;

create or replace function public.check_search_open(p_tournament_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tournaments;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  select * into t from public.tournaments where id = p_tournament_id;
  if t.id is null or t.status not in ('open', 'full') or t.tournament_date < current_date then
    raise exception 'La recherche d''équipe est fermée pour ce tournoi';
  end if;
  return t.title;
end $$;

create or replace function public.first_name_of(p_user_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(left(trim(first_name), 40), '') from public.profiles where id = p_user_id), 'Joueur');
$$;

/* Fait entrer un joueur dans l'équipe. Un joueur n'a qu'une équipe par tournoi. */
create or replace function public.add_player(p_tournament_id uuid, p_team_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Deux réponses simultanées pour le même joueur passent l'une après l'autre
  perform pg_advisory_xact_lock(hashtextextended(p_tournament_id::text || p_user_id::text, 0));
  if public.team_in_tournament(p_tournament_id, p_user_id) is not null then
    raise exception '% a déjà une équipe pour ce tournoi', public.first_name_of(p_user_id);
  end if;
  insert into public.team_members (team_id, user_id, role, is_active) values (p_team_id, p_user_id, 'player', true)
  on conflict (team_id, user_id) do update set is_active = true;
end $$;

-- 1. Le joueur seul s'annonce ------------------------------------------------------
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
    loop
      perform public.notify_search(captain, public.first_name_of(me) || ' cherche une équipe', title,
        'searches:' || p_tournament_id, p_tournament_id);
    end loop;
  end if;
end $$;

-- 2. L'équipe inscrite annonce ses places libres ------------------------------------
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
    for player in select user_id from public.player_searches where tournament_id = p_tournament_id loop
      perform public.notify_search(player,
        (select team_name from public.teams where id = p_team_id) || ' cherche du monde', title,
        'openings:' || p_tournament_id, p_tournament_id);
    end loop;
  end if;
end $$;

-- 3. Demander, inviter, répondre ------------------------------------------------------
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
    coalesce(s.level, (select case skill_level when 'expert' then 'advanced' else skill_level end
      from public.profiles where id = me)), s.position)
  on conflict (tournament_id, team_id, user_id) do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.notify_search(team.captain_id, public.first_name_of(me) || ' veut rejoindre ' || team.team_name,
      'À toi d''accepter ou non.', 'join:' || o.tournament_id || ':' || me, o.tournament_id);
  end if;
end $$;

create or replace function public.invite_player(p_search_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.player_searches;
  team public.teams;
  added integer;
begin
  select * into s from public.player_searches where id = p_search_id;
  if s.id is null then raise exception 'Ce joueur ne cherche plus d''équipe'; end if;
  perform public.check_search_open(s.tournament_id);
  select t.* into team from public.team_openings o join public.teams t on t.id = o.team_id
  where o.tournament_id = s.tournament_id and t.captain_id = auth.uid() limit 1;
  if team.id is null then
    raise exception 'Indique d''abord combien de joueurs il te manque';
  end if;
  insert into public.join_requests (tournament_id, team_id, user_id, kind, player_name, level, position)
  values (s.tournament_id, team.id, s.user_id, 'invite', s.player_name, s.level, s.position)
  on conflict (tournament_id, team_id, user_id) do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.notify_search(s.user_id, team.team_name || ' t''invite à jouer', 'À toi d''accepter ou non.',
      'join:' || s.tournament_id || ':' || team.id, s.tournament_id);
  end if;
end $$;

create or replace function public.answer_join_request(p_request_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  j public.join_requests;
  team public.teams;
  o public.team_openings;
  other uuid;
  waiting uuid;
begin
  select * into j from public.join_requests where id = p_request_id for update;
  select * into team from public.teams where id = j.team_id;
  if j.id is null or me is null or me is distinct from (case j.kind when 'request' then team.captain_id else j.user_id end) then
    raise exception 'Cette demande n''existe plus';
  end if;
  other := case j.kind when 'request' then j.user_id else team.captain_id end;

  if not coalesce(p_accept, false) then
    delete from public.join_requests where id = j.id;
    perform public.notify_search(other,
      case j.kind when 'request' then team.team_name || ' n''a pas retenu ta demande' else j.player_name || ' a décliné ton invitation' end,
      case j.kind when 'request' then 'D''autres équipes cherchent peut-être.' else team.team_name end,
      'answer:' || j.id, j.tournament_id);
    return;
  end if;

  perform public.check_search_open(j.tournament_id);
  select * into o from public.team_openings where tournament_id = j.tournament_id and team_id = j.team_id for update;
  if o.id is null then raise exception 'Cette équipe ne cherche plus de joueur'; end if;
  perform public.add_player(j.tournament_id, j.team_id, j.user_id);
  delete from public.join_requests where id = j.id;
  perform public.notify_search(other,
    case j.kind when 'request' then 'Tu joues avec ' || team.team_name || ' !' else j.player_name || ' rejoint ' || team.team_name end,
    (select title from public.tournaments where id = j.tournament_id), 'answer:' || j.id, j.tournament_id);

  if o.spots > 1 then
    update public.team_openings set spots = spots - 1 where id = o.id;
  else
    -- Équipe complète : les demandes restantes n'ont plus d'objet
    delete from public.team_openings where id = o.id;
    for waiting in
      delete from public.join_requests where tournament_id = j.tournament_id and team_id = j.team_id
      returning case when kind = 'request' then user_id end
    loop
      if waiting is not null then
        perform public.notify_search(waiting, team.team_name || ' est maintenant au complet',
          'D''autres équipes cherchent peut-être.', 'answer:' || o.id, j.tournament_id);
      end if;
    end loop;
  end if;
end $$;

-- 4. Le club regroupe des joueurs seuls. Le premier choisi devient capitaine. --------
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
    (select level from public.player_searches where tournament_id = p_tournament_id and user_id = players[1]))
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

-- 5. Un joueur peut quitter son équipe --------------------------------------------------
create or replace function public.leave_team(p_team_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  team public.teams;
begin
  select * into team from public.teams where id = p_team_id;
  if team.captain_id = auth.uid() then
    raise exception 'Le capitaine ne peut pas quitter son équipe';
  end if;
  delete from public.team_members where team_id = p_team_id and user_id = auth.uid();
  if not found then raise exception 'Tu ne fais pas partie de cette équipe'; end if;
  perform public.notify_search(team.captain_id, public.first_name_of(auth.uid()) || ' a quitté ' || team.team_name,
    'Tu peux chercher un remplaçant depuis la page du tournoi.', 'left:' || p_team_id || ':' || auth.uid(),
    (select r.tournament_id from public.registrations r join public.tournaments t on t.id = r.tournament_id
     where r.team_id = p_team_id and t.status in ('open', 'full') and t.tournament_date >= current_date
     order by t.tournament_date limit 1));
end $$;

-- 6. Ménage automatique --------------------------------------------------------------------
-- Dès qu'un joueur a une équipe (code, inscription, demande acceptée), sa recherche disparaît
create or replace function public.clean_player_searches()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.player_searches s
  using public.registrations r
  where r.team_id = new.team_id and s.tournament_id = r.tournament_id
    and public.team_in_tournament(s.tournament_id, s.user_id) is not null;
  delete from public.join_requests j
  using public.registrations r
  where r.team_id = new.team_id and j.tournament_id = r.tournament_id
    and public.team_in_tournament(j.tournament_id, j.user_id) is not null;
  return null;
end $$;

drop trigger if exists clean_player_searches on public.team_members;
create trigger clean_player_searches after insert or update of is_active on public.team_members
  for each row when (new.is_active) execute function public.clean_player_searches();
drop trigger if exists clean_player_searches on public.registrations;
create trigger clean_player_searches after insert on public.registrations
  for each row execute function public.clean_player_searches();

-- Équipe désinscrite : elle ne cherche plus personne
create or replace function public.clean_team_openings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.team_openings where tournament_id = old.tournament_id and team_id = old.team_id;
  delete from public.join_requests where tournament_id = old.tournament_id and team_id = old.team_id;
  return null;
end $$;

drop trigger if exists clean_team_openings on public.registrations;
create trigger clean_team_openings after delete on public.registrations
  for each row execute function public.clean_team_openings();

-- Droits d'appel ------------------------------------------------------------------------------
revoke execute on function public.notify_search(uuid, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.team_in_tournament(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.check_search_open(uuid) from public, anon, authenticated;
revoke execute on function public.first_name_of(uuid) from public, anon, authenticated;
revoke execute on function public.add_player(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.clean_player_searches() from public, anon, authenticated;
revoke execute on function public.clean_team_openings() from public, anon, authenticated;
revoke execute on function public.look_for_team(uuid, text, text, text) from public, anon;
revoke execute on function public.look_for_players(uuid, uuid, integer, text, text) from public, anon;
revoke execute on function public.ask_to_join(uuid) from public, anon;
revoke execute on function public.invite_player(uuid) from public, anon;
revoke execute on function public.answer_join_request(uuid, boolean) from public, anon;
revoke execute on function public.group_players(uuid, text, uuid[]) from public, anon;
revoke execute on function public.leave_team(uuid) from public, anon;
grant execute on function public.look_for_team(uuid, text, text, text) to authenticated;
grant execute on function public.look_for_players(uuid, uuid, integer, text, text) to authenticated;
grant execute on function public.ask_to_join(uuid) to authenticated;
grant execute on function public.invite_player(uuid) to authenticated;
grant execute on function public.answer_join_request(uuid, boolean) to authenticated;
grant execute on function public.group_players(uuid, text, uuid[]) to authenticated;
grant execute on function public.leave_team(uuid) to authenticated;

commit;
