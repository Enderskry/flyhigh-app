-- Sept rangs, de Bronze à Élite : on ajoute le dernier. Les valeurs existantes ne changent pas.

begin;

alter table public.profiles drop constraint if exists profiles_format_levels_check;
alter table public.profiles add constraint profiles_format_levels_check check (
  format_levels - '2x2' - '4x4' - '6x6' = '{}'::jsonb
  and coalesce(format_levels ->> '2x2', 'beginner') in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert', 'elite')
  and coalesce(format_levels ->> '4x4', 'beginner') in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert', 'elite')
  and coalesce(format_levels ->> '6x6', 'beginner') in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert', 'elite')
);

alter table public.profiles drop constraint if exists profiles_skill_level_check;
alter table public.profiles add constraint profiles_skill_level_check check (skill_level in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert', 'elite'));
alter table public.teams drop constraint if exists teams_team_level_check;
alter table public.teams add constraint teams_team_level_check check (team_level in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert', 'elite'));
alter table public.player_searches drop constraint if exists player_searches_level_check;
alter table public.player_searches add constraint player_searches_level_check check (level in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert', 'elite'));
alter table public.team_openings drop constraint if exists team_openings_level_check;
alter table public.team_openings add constraint team_openings_level_check check (level in ('beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert', 'elite'));

-- Rang du niveau, de 1 à 7. Deux niveaux sont proches s'ils se suivent.
create or replace function public.level_rank(p_level text)
returns integer language sql immutable set search_path = '' as $$
  select array_position(array['beginner', 'casual', 'intermediate', 'confirmed', 'advanced', 'expert', 'elite'], p_level);
$$;
revoke execute on function public.level_rank(text) from public, anon, authenticated;

commit;
