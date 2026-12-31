-- Planning par terrain et arbitrage par les équipes.
-- À appliquer avant de mettre en service la version de l'application qui les utilise.
-- L'heure et le terrain utilisent les colonnes existantes scheduled_time et court_number.
begin;

alter table public.matches
  add column if not exists referee_team_id uuid references public.teams (id) on delete set null;
create index if not exists matches_referee_team_id_idx on public.matches (referee_team_id);

-- Réglages du planning : terrains, heure de début, durée, pause, arbitrage
alter table public.tournaments
  add column if not exists schedule_settings jsonb;

-- Enregistre tout le planning, ou rien ---------------------------------------
-- p_slots : [{ match_id, scheduled_time, court_number, referee_team_id }]
-- Les droits de l'appelant s'appliquent : seul le club organisateur peut écrire (RLS).
create or replace function public.save_schedule(p_tournament_id uuid, p_settings jsonb, p_slots jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  t public.tournaments;
  updated integer;
begin
  select * into t from public.tournaments where id = p_tournament_id for update;
  if t.id is null then
    raise exception 'Tournoi introuvable ou droits insuffisants';
  end if;
  if t.status = 'finished' then
    raise exception 'Le tournoi est finalisé';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_slots) s
    group by s ->> 'scheduled_time', s ->> 'court_number' having count(*) > 1
  ) then
    raise exception 'Deux matchs sont prévus sur le même terrain à la même heure';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_slots) s
    where s ->> 'referee_team_id' is not null and (
      not exists (select 1 from public.registrations r
        where r.tournament_id = t.id and r.team_id = (s ->> 'referee_team_id')::uuid)
      or exists (select 1 from public.match_teams mt
        where mt.match_id = (s ->> 'match_id')::uuid and mt.team_id = (s ->> 'referee_team_id')::uuid))
  ) then
    raise exception 'Une équipe ne peut pas arbitrer ce match';
  end if;

  update public.matches m set
    scheduled_time = (s ->> 'scheduled_time')::timestamptz,
    court_number = s ->> 'court_number',
    referee_team_id = (s ->> 'referee_team_id')::uuid
  from jsonb_array_elements(p_slots) s
  where m.id = (s ->> 'match_id')::uuid and m.tournament_id = t.id and m.status <> 'finished';
  get diagnostics updated = row_count;

  -- Un score saisi entre-temps, ou un tableau relancé : le planning est à refaire
  if updated <> jsonb_array_length(p_slots) then
    raise exception 'Les matchs ont changé : recharge la page et recommence';
  end if;

  update public.tournaments set schedule_settings = p_settings where id = t.id;
end $$;

-- Décale tous les matchs qui restent à jouer (retard, ou avance si négatif) ----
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
end $$;

revoke execute on function public.save_schedule(uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.shift_schedule(uuid, integer) from public, anon;
grant execute on function public.save_schedule(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.shift_schedule(uuid, integer) to authenticated;

commit;
