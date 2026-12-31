// Base de test partagée : schéma de départ et migrations, joués sur un Postgres embarqué (PGlite).
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '../../supabase/migrations');
// Les migrations de décembre 2026 sur les droits portent sur des tables absentes de cet extrait
const FIRST = '20261231000001';
const MIGRATIONS = fs.readdirSync(DIR).filter((name) => name >= FIRST).sort()
  .map((name) => fs.readFileSync(path.join(DIR, name), 'utf8'));

// Extrait du schéma de production : tables, contraintes et règles RLS concernées
const ROLES = `
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated;
create schema net; create table net.sent (url text, body jsonb);
create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as
  $$ insert into net.sent values (url, body); select 1::bigint $$;`;
const SCHEMA = `
reset role; drop schema public cascade; create schema public;
grant usage on schema public to anon, authenticated;
create table clubs (id uuid primary key, user_id uuid);
create table tournaments (id uuid primary key, club_id uuid references clubs, status text, title text default 'Open', format text default '4x4', tournament_date date default current_date + 30, max_teams int default 16);
create table teams (id uuid primary key default gen_random_uuid(), team_name text, captain_id uuid, team_level text);
create table team_members (team_id uuid references teams, user_id uuid, is_active boolean default true, role text default 'player', unique (team_id, user_id));
create table profiles (id uuid primary key, email text, first_name text, last_name text, skill_level text);
create table notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null, notification_type text not null,
  title text not null, message text not null, is_read boolean default false, metadata jsonb default '{}', created_at timestamptz default now());
create table registrations (tournament_id uuid references tournaments, team_id uuid references teams, final_rank int, payment_status text, is_confirmed boolean default true);
create table pools (id uuid primary key default gen_random_uuid(), tournament_id uuid references tournaments, phase int);
create table matches (
  id uuid primary key default gen_random_uuid(), tournament_id uuid not null references tournaments,
  pool_id uuid references pools, match_type text, match_number int, status text default 'scheduled',
  score_format text default '21_sec', started_at timestamptz, finished_at timestamptz, scheduled_time timestamptz, court_number text,
  constraint matches_match_type_check check (match_type in ('pool','round_16','quarter','semi','final','third_place')));
create table match_teams (
  id uuid primary key default gen_random_uuid(), match_id uuid not null references matches on delete cascade,
  team_id uuid not null references teams, side text not null, score_set1 int, score_set2 int, score_set3 int,
  final_score int default 0, is_winner boolean default false,
  unique (match_id, side), unique (match_id, team_id));
grant select, insert, update, delete on all tables in schema public to authenticated;
alter table tournaments enable row level security;
alter table matches enable row level security;
alter table match_teams enable row level security;
alter table notifications enable row level security;
create policy r on notifications for select using (user_id = auth.uid());
create policy u on notifications for update using (user_id = auth.uid());
create policy r on tournaments for select using (true);
create policy u on tournaments for update using (club_id in (select id from clubs where user_id = auth.uid()));
create policy r on matches for select using (true);
create policy w on matches for all using (tournament_id in (
  select t.id from tournaments t join clubs c on c.id = t.club_id where c.user_id = auth.uid()));
create policy r on match_teams for select using (true);
create policy w on match_teams for all using (match_id in (
  select m.id from matches m join tournaments t on t.id = m.tournament_id
  join clubs c on c.id = t.club_id where c.user_id = auth.uid()));`;

module.exports = { MIGRATIONS, ROLES, SCHEMA };
