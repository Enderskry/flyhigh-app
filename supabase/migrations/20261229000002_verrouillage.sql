-- Étape 2 — À lancer quand la nouvelle version de l'application est en service.
-- Avec l'ancienne version, rejoindre une équipe par code ne fonctionnera plus.
begin;

-- Rejoindre une équipe passe obligatoirement par join_team_by_code()
drop policy if exists "Users can insert their own membership" on public.team_members;

-- Un capitaine ne peut ajouter que lui-même (à la création de l'équipe)
drop policy if exists "Les capitaines peuvent ajouter des membres" on public.team_members;
drop policy if exists "team_members_insert_captain_self" on public.team_members;
create policy "team_members_insert_captain_self" on public.team_members
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.teams
                where teams.id = team_members.team_id and teams.captain_id = (select auth.uid()))
  );

-- Codes créés entre-temps par l'ancienne version, puis suppression de la colonne publique
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'teams' and column_name = 'invite_code') then
    insert into public.team_invites (team_id, code)
    select id, upper(invite_code) from public.teams where invite_code is not null
    on conflict do nothing;
    alter table public.teams drop column invite_code;
  end if;
end $$;

drop function if exists public.increment_tournament_teams(uuid);

commit;
