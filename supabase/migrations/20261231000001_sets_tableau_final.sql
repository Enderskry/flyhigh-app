-- Sets multiples et tableau final.
-- À appliquer avant de mettre en service la version de l'application qui les utilise.
begin;

-- 1. Colonnes ---------------------------------------------------------------
alter table public.pools
  add column if not exists best_of integer not null default 1 check (best_of in (1, 3));

alter table public.matches
  add column if not exists best_of integer not null default 1 check (best_of in (1, 3)),
  add column if not exists bracket text check (bracket in ('main', 'consolation')),
  add column if not exists bracket_position integer check (bracket_position >= 0);

alter table public.matches drop constraint if exists matches_match_type_check;
alter table public.matches add constraint matches_match_type_check check (
  match_type in ('pool', 'round_32', 'round_16', 'quarter', 'semi', 'final', 'third_place')
);

-- Un seul match par case du tableau
create unique index if not exists matches_bracket_slot_key
  on public.matches (tournament_id, bracket, match_type, bracket_position)
  where bracket is not null;

-- 2. Place une équipe dans une case du tableau (ou la vide) -------------------
create or replace function public.set_bracket_team(
  p_match public.matches, p_type text, p_position integer, p_side text, p_team_id uuid
) returns void language plpgsql set search_path = '' as $$
declare
  target public.matches;
  current_team uuid;
begin
  select * into target from public.matches
  where tournament_id = p_match.tournament_id and bracket = p_match.bracket
    and match_type = p_type and bracket_position = p_position
  for update;
  if target.id is null then return; end if;

  select team_id into current_team from public.match_teams
  where match_id = target.id and side = p_side;
  if current_team is not distinct from p_team_id then return; end if;

  if target.status = 'finished' then
    raise exception 'Le match suivant a déjà un score : efface-le d''abord';
  end if;

  delete from public.match_teams where match_id = target.id and side = p_side;
  if p_team_id is not null then
    insert into public.match_teams (match_id, team_id, side) values (target.id, p_team_id, p_side);
  end if;
end $$;

-- 3. Enregistre ou efface un score, et fait avancer le tableau ----------------
-- p_sets : [[21, 15], [18, 21], [15, 12]] (équipe A, équipe B) ; [] efface le score.
-- Les droits de l'appelant s'appliquent : seul le club organisateur peut écrire (RLS).
create or replace function public.save_match_score(p_match_id uuid, p_sets jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  m public.matches;
  team_a uuid;
  team_b uuid;
  winner uuid;
  loser uuid;
  a integer;
  b integer;
  sets_a integer := 0;
  sets_b integer := 0;
  n integer := coalesce(jsonb_array_length(p_sets), 0);
  needed integer;
  next_type text;
begin
  -- « for update » applique aussi les droits de modification
  select * into m from public.matches where id = p_match_id for update;
  if m.id is null then
    raise exception 'Match introuvable ou droits insuffisants';
  end if;
  if exists (select 1 from public.tournaments where id = m.tournament_id and status = 'finished') then
    raise exception 'Le tournoi est finalisé : les scores ne sont plus modifiables';
  end if;
  if m.bracket is null and exists (
    select 1 from public.matches where tournament_id = m.tournament_id and bracket is not null
  ) then
    raise exception 'Le tableau final est lancé : les scores de poule ne sont plus modifiables';
  end if;

  select team_id into team_a from public.match_teams where match_id = m.id and side = 'team_a';
  select team_id into team_b from public.match_teams where match_id = m.id and side = 'team_b';
  if team_a is null or team_b is null then
    raise exception 'Les deux équipes ne sont pas encore connues';
  end if;

  needed := case when m.best_of = 3 then 2 else 1 end;
  for i in 0 .. n - 1 loop
    if sets_a = needed or sets_b = needed then
      raise exception 'Le match était déjà gagné avant le dernier set';
    end if;
    a := (p_sets -> i ->> 0)::integer;
    b := (p_sets -> i ->> 1)::integer;
    if a is null or b is null or a < 0 or b < 0 or a = b then
      raise exception 'Score invalide';
    end if;
    if a > b then sets_a := sets_a + 1; else sets_b := sets_b + 1; end if;
  end loop;

  if n > 0 then
    if greatest(sets_a, sets_b) < needed then
      raise exception 'Il manque un set';
    end if;
    winner := case when sets_a > sets_b then team_a else team_b end;
    loser := case when sets_a > sets_b then team_b else team_a end;
  end if;

  update public.match_teams set
    score_set1 = (p_sets -> 0 ->> (case side when 'team_a' then 0 else 1 end))::integer,
    score_set2 = (p_sets -> 1 ->> (case side when 'team_a' then 0 else 1 end))::integer,
    score_set3 = (p_sets -> 2 ->> (case side when 'team_a' then 0 else 1 end))::integer,
    final_score = case
      when n = 0 then 0
      when m.best_of = 3 then case side when 'team_a' then sets_a else sets_b end
      else (p_sets -> 0 ->> (case side when 'team_a' then 0 else 1 end))::integer end,
    is_winner = coalesce(team_id = winner, false)
  where match_id = m.id;

  update public.matches set
    status = case when n > 0 then 'finished' else 'scheduled' end,
    finished_at = case when n > 0 then now() end
  where id = m.id;

  if m.bracket is not null then
    next_type := case m.match_type
      when 'round_32' then 'round_16' when 'round_16' then 'quarter'
      when 'quarter' then 'semi' when 'semi' then 'final' end;
    if next_type is not null then
      perform public.set_bracket_team(m, next_type, m.bracket_position / 2,
        case when m.bracket_position % 2 = 0 then 'team_a' else 'team_b' end, winner);
    end if;
    if m.match_type = 'semi' then
      perform public.set_bracket_team(m, 'third_place', 0,
        case when m.bracket_position = 0 then 'team_a' else 'team_b' end, loser);
    end if;
  end if;
end $$;

-- 4. Lance le tableau : tout est créé, ou rien --------------------------------
create or replace function public.launch_bracket(p_tournament_id uuid, p_matches jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  t public.tournaments;
  d jsonb;
  new_id uuid;
begin
  -- Verrou : un double appui ne crée pas deux tableaux
  select * into t from public.tournaments where id = p_tournament_id for update;
  if t.id is null then
    raise exception 'Tournoi introuvable ou droits insuffisants';
  end if;
  if t.status = 'finished' then
    raise exception 'Le tournoi est déjà finalisé';
  end if;
  if exists (select 1 from public.matches where tournament_id = t.id and bracket is not null)
     or exists (select 1 from public.pools where tournament_id = t.id and phase = 2) then
    raise exception 'La seconde phase est déjà lancée';
  end if;
  if not exists (select 1 from public.matches where tournament_id = t.id)
     or exists (select 1 from public.matches where tournament_id = t.id and status <> 'finished') then
    raise exception 'Tous les matchs de poule doivent être terminés';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_matches) e, unnest(array[e ->> 'team_a', e ->> 'team_b']) team
    where team is not null and not exists (
      select 1 from public.registrations where tournament_id = t.id and team_id = team::uuid)
  ) then
    raise exception 'Une équipe du tableau n''est pas inscrite à ce tournoi';
  end if;

  for d in select * from jsonb_array_elements(p_matches) loop
    insert into public.matches
      (tournament_id, bracket, match_type, bracket_position, match_number, best_of, score_format, status)
    values
      (t.id, d ->> 'bracket', d ->> 'match_type', (d ->> 'bracket_position')::integer,
       (d ->> 'match_number')::integer, (d ->> 'best_of')::integer, d ->> 'score_format', 'scheduled')
    returning id into new_id;

    insert into public.match_teams (match_id, team_id, side)
    select new_id, (d ->> side)::uuid, side
    from unnest(array['team_a', 'team_b']) side where d ->> side is not null;
  end loop;

  update public.tournaments set status = 'ongoing' where id = t.id;
end $$;

-- 5. Annule le tableau tant qu'aucun score n'y est saisi ----------------------
create or replace function public.cancel_bracket(p_tournament_id uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.tournaments where id = p_tournament_id for update;
  if not found then
    raise exception 'Tournoi introuvable ou droits insuffisants';
  end if;
  perform 1 from public.matches
  where tournament_id = p_tournament_id and bracket is not null for update;
  if exists (select 1 from public.matches where tournament_id = p_tournament_id
             and bracket is not null and status <> 'scheduled') then
    raise exception 'Un match du tableau a déjà un score';
  end if;
  delete from public.matches where tournament_id = p_tournament_id and bracket is not null;
end $$;

revoke execute on function public.set_bracket_team(public.matches, text, integer, text, uuid) from public, anon;
revoke execute on function public.save_match_score(uuid, jsonb) from public, anon;
revoke execute on function public.launch_bracket(uuid, jsonb) from public, anon;
revoke execute on function public.cancel_bracket(uuid) from public, anon;
grant execute on function public.set_bracket_team(public.matches, text, integer, text, uuid) to authenticated;
grant execute on function public.save_match_score(uuid, jsonb) to authenticated;
grant execute on function public.launch_bracket(uuid, jsonb) to authenticated;
grant execute on function public.cancel_bracket(uuid) to authenticated;

commit;
