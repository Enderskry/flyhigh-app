-- Étape 1 — Corrections compatibles avec la version actuelle de l'application.
-- Tout est appliqué d'un bloc : en cas d'erreur, rien n'est modifié.
begin;

-- 1. Classement final -------------------------------------------------------
alter table public.registrations
  add column if not exists final_rank integer check (final_rank > 0);

-- 2. Date du tournoi --------------------------------------------------------
-- L'ancienne contrainte était revérifiée à chaque modification : un tournoi passé
-- ne pouvait plus être finalisé. La date est maintenant vérifiée à la saisie.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.tournaments'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tournament_date%current_date%'
  loop
    execute format('alter table public.tournaments drop constraint %I', c.conname);
  end loop;
end $$;

create or replace function public.check_tournament_date()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.tournament_date is distinct from old.tournament_date then
    if new.tournament_date < current_date then
      raise exception 'La date du tournoi est déjà passée';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists check_tournament_date on public.tournaments;
create trigger check_tournament_date before insert or update on public.tournaments
  for each row execute function public.check_tournament_date();

-- 3. Inscriptions : la base fait respecter la limite de places ---------------
create or replace function public.check_registration()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t public.tournaments;
begin
  -- Le tableau de bord Supabase garde la main
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then
    return new;
  end if;

  -- Verrou : deux inscriptions simultanées passent l'une après l'autre
  select * into t from public.tournaments where id = new.tournament_id for update;

  if t.id is null then
    raise exception 'Tournoi introuvable';
  end if;
  if t.status not in ('open', 'full') then
    raise exception 'Les inscriptions sont fermées';
  end if;
  if t.registration_deadline < now() then
    raise exception 'La date limite d''inscription est dépassée';
  end if;
  if (select count(*) from public.registrations where tournament_id = t.id) >= t.max_teams then
    raise exception 'Ce tournoi est complet';
  end if;

  -- Champs réservés au club
  new.payment_status := 'pending';
  new.amount_paid := null;
  new.final_rank := null;
  return new;
end $$;

drop trigger if exists check_registration on public.registrations;
create trigger check_registration before insert on public.registrations
  for each row execute function public.check_registration();

-- 4. Compteur de places : recalculé à partir des vraies inscriptions ---------
create or replace function public.sync_current_teams()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  tid uuid := case when tg_op = 'DELETE' then old.tournament_id else new.tournament_id end;
  n integer;
begin
  select count(*) into n from public.registrations where tournament_id = tid;
  update public.tournaments
  set current_teams = n,
      status = case
        when status = 'open' and n >= max_teams then 'full'
        when status = 'full' and n < max_teams then 'open'
        else status end
  where id = tid;
  return null;
end $$;

drop trigger if exists after_registration_insert on public.registrations;
drop trigger if exists after_registration_delete on public.registrations;
drop trigger if exists sync_current_teams on public.registrations;
create trigger sync_current_teams after insert or delete on public.registrations
  for each row execute function public.sync_current_teams();
drop function if exists public.increment_current_teams();
drop function if exists public.decrement_current_teams();
drop function if exists public.decrement_tournament_teams(uuid);

-- L'ancienne application appelle encore cette fonction : elle ne fait plus rien
create or replace function public.increment_tournament_teams(tournament_id uuid)
returns void language sql set search_path = '' as 'select';

-- Remettre les compteurs existants à la bonne valeur
update public.tournaments t
set current_teams = r.n,
    status = case
      when t.status = 'open' and r.n >= t.max_teams then 'full'
      when t.status = 'full' and r.n < t.max_teams then 'open'
      else t.status end
from (
  select t2.id, count(r2.id)::integer as n
  from public.tournaments t2
  left join public.registrations r2 on r2.tournament_id = t2.id
  group by t2.id
) r
where r.id = t.id and t.current_teams is distinct from r.n;

-- 5. Champs que les utilisateurs ne peuvent pas modifier eux-mêmes -----------
create or replace function public.protect_club_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.is_verified := case when tg_op = 'INSERT' then false else old.is_verified end;
  end if;
  return new;
end $$;

drop trigger if exists protect_club_fields on public.clubs;
create trigger protect_club_fields before insert or update on public.clubs
  for each row execute function public.protect_club_fields();

create or replace function public.protect_team_stats()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.tournaments_played := 0;
      new.tournaments_won := 0;
      new.tournaments_podium := 0;
    else
      new.tournaments_played := old.tournaments_played;
      new.tournaments_won := old.tournaments_won;
      new.tournaments_podium := old.tournaments_podium;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists protect_team_stats on public.teams;
create trigger protect_team_stats before insert or update on public.teams
  for each row execute function public.protect_team_stats();

-- 6. Stats des équipes : mises à jour avec le classement final ----------------
-- Seule la différence avec l'ancien rang est appliquée : rien n'est compté deux fois.
create or replace function public.apply_final_rank()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.teams set
    tournaments_played = coalesce(tournaments_played, 0)
      + (new.final_rank is not null)::int - (old.final_rank is not null)::int,
    tournaments_won = coalesce(tournaments_won, 0)
      + coalesce(new.final_rank = 1, false)::int - coalesce(old.final_rank = 1, false)::int,
    tournaments_podium = coalesce(tournaments_podium, 0)
      + coalesce(new.final_rank <= 3, false)::int - coalesce(old.final_rank <= 3, false)::int
  where id = new.team_id;
  return null;
end $$;

drop trigger if exists apply_final_rank on public.registrations;
create trigger apply_final_rank after update of final_rank on public.registrations
  for each row when (old.final_rank is distinct from new.final_rank)
  execute function public.apply_final_rank();

-- 7. Profils : visibles par soi-même et ses coéquipiers seulement -------------
create or replace function public.is_team_member(p_team_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teams
                 where id = p_team_id and captain_id = auth.uid())
      or exists (select 1 from public.team_members
                 where team_id = p_team_id and user_id = auth.uid() and is_active);
$$;

create or replace function public.shares_team_with(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members m
                 where m.user_id = p_user_id and m.is_active and public.is_team_member(m.team_id));
$$;

revoke execute on function public.is_team_member(uuid) from public, anon;
revoke execute on function public.shares_team_with(uuid) from public, anon;
grant execute on function public.is_team_member(uuid) to authenticated;
grant execute on function public.shares_team_with(uuid) to authenticated;

drop policy if exists "Les profils publics sont visibles par tous" on public.profiles;
drop policy if exists "Public profiles are viewable by everyone" on public.profiles;
drop policy if exists "profiles_read_self_or_teammates" on public.profiles;
create policy "profiles_read_self_or_teammates" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_team_with(id));

-- 8. Codes d'invitation dans une table privée ---------------------------------
create table if not exists public.team_invites (
  team_id uuid primary key references public.teams(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table public.team_invites enable row level security;
revoke all on public.team_invites from anon, authenticated;
grant select on public.team_invites to authenticated;

drop policy if exists "team_invites_read_members" on public.team_invites;
create policy "team_invites_read_members" on public.team_invites
  for select to authenticated using (public.is_team_member(team_id));

insert into public.team_invites (team_id, code)
select id, upper(invite_code) from public.teams where invite_code is not null
on conflict do nothing;

create or replace function public.generate_invite_code(p_team_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  bytes bytea;
  new_code text;
begin
  if not exists (select 1 from public.teams where id = p_team_id and captain_id = auth.uid()) then
    raise exception 'Seul le capitaine peut générer un code';
  end if;

  for attempt in 1..5 loop
    bytes := uuid_send(gen_random_uuid());
    new_code := '';
    for i in 0..5 loop
      new_code := new_code || substr(alphabet, get_byte(bytes, i) % 36 + 1, 1);
    end loop;
    begin
      insert into public.team_invites (team_id, code) values (p_team_id, new_code)
      on conflict (team_id) do update set code = excluded.code, created_at = now();
      return new_code;
    exception when unique_violation then
      null; -- code déjà pris : nouvel essai
    end;
  end loop;
  raise exception 'Impossible de générer un code unique';
end $$;

create or replace function public.join_team_by_code(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.teams;
  added integer;
begin
  if auth.uid() is null then
    raise exception 'Non connecté';
  end if;

  select teams.* into t from public.teams
  join public.team_invites i on i.team_id = teams.id
  where i.code = upper(trim(p_code));

  if t.id is null then
    raise exception 'Code invalide ou équipe introuvable';
  end if;

  insert into public.team_members (team_id, user_id, role, is_active)
  values (t.id, auth.uid(), 'player', true)
  on conflict (team_id, user_id) do nothing;
  get diagnostics added = row_count;

  return jsonb_build_object('team', to_jsonb(t) - 'invite_code', 'already_member', added = 0);
end $$;

revoke execute on function public.generate_invite_code(uuid) from public, anon;
revoke execute on function public.join_team_by_code(text) from public, anon;
grant execute on function public.generate_invite_code(uuid) to authenticated;
grant execute on function public.join_team_by_code(text) to authenticated;

commit;
