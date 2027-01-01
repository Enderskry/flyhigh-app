-- Désinscription par le capitaine : possible seulement tant que rien n'est tiré au sort.
-- Vaut aussi quand il supprime son équipe, qui emporte ses inscriptions.

begin;

create or replace function public.check_withdrawal()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  t public.tournaments;
begin
  -- Le tableau de bord Supabase garde la main
  if auth.uid() is null then return old; end if;

  -- Verrou : pas de désinscription pendant une inscription
  select * into t from public.tournaments where id = old.tournament_id for update;
  -- Tournoi supprimé par son club : ses inscriptions partent avec
  if t.id is null then return old; end if;

  if t.status not in ('open', 'full') or t.tournament_date < current_date then
    raise exception 'Ce tournoi a commencé ou est terminé : vois avec le club';
  end if;
  if exists (select 1 from public.pools where tournament_id = t.id)
    or exists (select 1 from public.matches where tournament_id = t.id) then
    raise exception 'Les poules sont déjà faites : vois avec le club';
  end if;
  return old;
end $$;

drop trigger if exists check_withdrawal on public.registrations;
create trigger check_withdrawal before delete on public.registrations
  for each row execute function public.check_withdrawal();

revoke execute on function public.check_withdrawal() from public, anon, authenticated;

commit;
