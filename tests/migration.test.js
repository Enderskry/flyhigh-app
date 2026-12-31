// Joue la vraie migration et ses fonctions sur un Postgres embarqué, droits RLS compris.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { loadService } = require('./helpers/loadService');

const { rankBracketTeams } = loadService('bracket.ts', null);
const { matchesService } = loadService('matches.ts', null);
const MIGRATION = fs.readFileSync(
  path.join(__dirname, '../supabase/migrations/20261231000001_sets_tableau_final.sql'), 'utf8');

const PLANNING = fs.readFileSync(
  path.join(__dirname, '../supabase/migrations/20261231000002_planning.sql'), 'utf8');
const NOTIFICATIONS = fs.readFileSync(
  path.join(__dirname, '../supabase/migrations/20261231000003_notifications.sql'), 'utf8');
const REFEREE = fs.readFileSync(
  path.join(__dirname, '../supabase/migrations/20261231000004_arbitrage.sql'), 'utf8');

const ONE_REFEREE = fs.readFileSync(
  path.join(__dirname, '../supabase/migrations/20261231000005_un_seul_arbitre.sql'), 'utf8');

const uuid = (kind, n) => `${kind}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const T = uuid('a', 1);
const CLUB_USER = uuid('c', 1);
const OTHER_USER = uuid('c', 2);

// Extrait du schéma de production : tables, contraintes et règles RLS concernées
const ROLES = `
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated;`;
const SCHEMA = `
reset role; drop schema public cascade; create schema public;
grant usage on schema public to anon, authenticated;
create table clubs (id uuid primary key, user_id uuid);
create table tournaments (id uuid primary key, club_id uuid references clubs, status text, title text default 'Open');
create table teams (id uuid primary key, team_name text, captain_id uuid);
create table team_members (team_id uuid references teams, user_id uuid, is_active boolean default true);
create table profiles (id uuid, email text, first_name text, last_name text);
create table notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null, notification_type text not null,
  title text not null, message text not null, is_read boolean default false, metadata jsonb default '{}', created_at timestamptz default now());
create table registrations (tournament_id uuid references tournaments, team_id uuid references teams, final_rank int);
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

// Une seule base pour tous les tests (démarrage lent), remise à zéro à chaque fois
const db = new PGlite();
const ready = db.exec(ROLES);

async function setup(teamCount, bestOf = 1) {
  await ready;
  await db.exec(SCHEMA);
  await db.exec(MIGRATION);
  await db.exec(MIGRATION); // peut être relancée sans erreur
  await db.exec(PLANNING);
  await db.exec(PLANNING);
  await db.exec(NOTIFICATIONS);
  await db.exec(NOTIFICATIONS);
  await db.exec(REFEREE);
  await db.exec(REFEREE);
  await db.exec(ONE_REFEREE);
  await db.exec(ONE_REFEREE);
  await db.query('insert into clubs values ($1, $2)', [uuid('b', 1), CLUB_USER]);
  await db.query(`insert into tournaments (id, club_id, status) values ($1, $2, 'full')`, [T, uuid('b', 1)]);
  const teams = Array.from({ length: teamCount }, (_, i) => uuid('e', i + 1));
  for (const id of teams) {
    await db.query('insert into teams (id, team_name) values ($1, $2)', [id, id]);
    await db.query('insert into registrations (tournament_id, team_id) values ($1, $2)', [T, id]);
  }
  const pool = await db.query(
    `insert into matches (tournament_id, match_type) values ($1, 'pool') returning id`, [T]);
  const poolMatch = pool.rows[0].id;
  await db.query(`insert into match_teams (match_id, team_id, side) values ($1, $2, 'team_a'), ($1, $3, 'team_b')`,
    [poolMatch, teams[0], teams[1]]);

  const as = async (user) => {
    await db.exec(`reset role; set app.uid = '${user}'; set role authenticated;`);
  };
  await as(CLUB_USER);
  const save = (id, sets) => db.query('select save_match_score($1, $2)', [id, JSON.stringify(sets)]);
  const matches = async () => (await db.query(`
    select m.*, coalesce((select json_agg(mt order by mt.side) from match_teams mt where mt.match_id = m.id), '[]') match_teams
    from matches m where bracket is not null order by match_number`)).rows;
  const find = async (type, position = 0, bracket = 'main') => (await matches())
    .find((m) => m.match_type === type && m.bracket_position === position && m.bracket === bracket);
  const launch = (qualifiers, consolation = true) => {
    const standings = teams.map((team_id, i) => ({ team_id, pool_id: `p${i % 3}` }));
    const drafts = matchesService.prepareBracket(
      standings, qualifiers, consolation, { bestOf, scoreFormat: '21_sec' });
    return db.query('select launch_bracket($1, $2)', [T, JSON.stringify(drafts)]);
  };
  return { db, teams, poolMatch, as, save, matches, find, launch };
}

// La meilleure tête de série gagne toujours
const playAll = async ({ matches, save }, sets = [[21, 10]]) => {
  for (const { id } of await matches()) {
    const match = (await matches()).find((m) => m.id === id);
    const [a, b] = match.match_teams;
    await save(id, a.team_id < b.team_id ? sets : sets.map(([x, y]) => [y, x]));
  }
};

for (const [teamCount, qualifiers] of [[15, 8], [16, 8], [16, 4], [16, 16], [20, 8], [5, 2]]) {
  test(`tournoi complet : ${teamCount} équipes, ${qualifiers} qualifiées`, async () => {
    const ctx = await setup(teamCount);
    await ctx.save(ctx.poolMatch, [[21, 10]]);
    await ctx.launch(qualifiers);
    await playAll(ctx);
    const played = await ctx.matches();
    assert.ok(played.every((m) => m.status === 'finished' && m.match_teams.length === 2));
    const ranking = rankBracketTeams(played, ctx.teams);
    assert.deepEqual([...ranking].sort(), ctx.teams, 'chaque équipe a un rang unique');
    assert.deepEqual(ranking.slice(0, 2), ctx.teams.slice(0, 2));
    assert.deepEqual([...ranking.slice(0, qualifiers)].sort(), ctx.teams.slice(0, qualifiers));
  });
}

test('sans consolante, les non-qualifiées gardent leur ordre', async () => {
  const ctx = await setup(15);
  await ctx.save(ctx.poolMatch, [[21, 10]]);
  await ctx.launch(8, false);
  await playAll(ctx);
  assert.deepEqual(rankBracketTeams(await ctx.matches(), ctx.teams).slice(8), ctx.teams.slice(8));
});

test('deux sets gagnants : sets enregistrés et comptés', async () => {
  const ctx = await setup(4, 3);
  await ctx.save(ctx.poolMatch, [[21, 10]]);
  await ctx.launch(4, false);
  const semi = await ctx.find('semi');
  await assert.rejects(ctx.save(semi.id, [[21, 10]]), /manque un set/);
  await assert.rejects(ctx.save(semi.id, [[21, 10], [21, 10], [15, 3]]), /déjà gagné/);
  await ctx.save(semi.id, [[21, 10], [18, 21], [15, 12]]);
  const [a, b] = (await ctx.find('semi')).match_teams;
  assert.deepEqual([a.score_set3, b.score_set3, a.final_score, b.final_score, a.is_winner], [15, 12, 2, 1, true]);
});

test('corriger un score : possible seulement si la suite n\'est pas jouée', async () => {
  const ctx = await setup(4);
  await ctx.save(ctx.poolMatch, [[21, 10]]);
  await ctx.launch(4, false);
  const [s0, s1] = [await ctx.find('semi', 0), await ctx.find('semi', 1)];
  const [a, b] = s0.match_teams.map((mt) => mt.team_id);
  const teamIn = async (type) => (await ctx.find(type)).match_teams.find((mt) => mt.side === 'team_a')?.team_id;

  await ctx.save(s0.id, [[21, 10]]);
  assert.deepEqual([await teamIn('final'), await teamIn('third_place')], [a, b]);
  await ctx.save(s0.id, [[10, 21]]); // vainqueur inversé
  assert.deepEqual([await teamIn('final'), await teamIn('third_place')], [b, a]);
  await ctx.save(s0.id, []); // effacé
  assert.equal(await teamIn('final'), undefined);
  assert.equal((await ctx.find('semi')).status, 'scheduled');

  await ctx.save(s0.id, [[21, 10]]);
  await assert.rejects(ctx.save((await ctx.find('final')).id, [[21, 5]]), /pas encore connues/);
  await ctx.save(s1.id, [[21, 10]]);
  await ctx.save((await ctx.find('final')).id, [[21, 5]]);

  await ctx.save(s0.id, [[21, 19]]); // même vainqueur : rien ne change ensuite
  await assert.rejects(ctx.save(s0.id, [[10, 21]]), /match suivant/);
  const kept = (await ctx.find('semi')).match_teams[0];
  assert.deepEqual([kept.score_set1, kept.is_winner], [21, true], 'le refus annule tout');
});

test('lancement : refusé avant la fin des poules, en double ou avec une équipe étrangère', async () => {
  const ctx = await setup(8);
  await assert.rejects(ctx.launch(4), /doivent être terminés/);
  await ctx.save(ctx.poolMatch, [[21, 10]]);
  await assert.rejects(ctx.db.query('select launch_bracket($1, $2)', [T, JSON.stringify([
    { bracket: 'main', match_type: 'final', bracket_position: 0, best_of: 1, score_format: '21_sec', team_a: uuid('f', 1), team_b: null },
  ])]), /pas inscrite/);
  await ctx.launch(4);
  await assert.rejects(ctx.launch(4), /déjà lancée/);
  await assert.rejects(ctx.save(ctx.poolMatch, [[10, 21]]), /scores de poule/);
});

test('annuler le tableau : seulement sans score', async () => {
  const ctx = await setup(8);
  await ctx.save(ctx.poolMatch, [[21, 10]]);
  await ctx.launch(4);
  await ctx.save((await ctx.find('semi')).id, [[21, 10]]);
  await assert.rejects(ctx.db.query('select cancel_bracket($1)', [T]), /déjà un score/);
  await ctx.save((await ctx.find('semi')).id, []);
  await ctx.db.query('select cancel_bracket($1)', [T]);
  assert.equal((await ctx.matches()).length, 0);
  await ctx.launch(8);
});

test('un autre utilisateur ne peut rien modifier', async () => {
  const ctx = await setup(8);
  await ctx.save(ctx.poolMatch, [[21, 10]]);
  await ctx.as(OTHER_USER);
  await assert.rejects(ctx.save(ctx.poolMatch, [[10, 21]]), /droits insuffisants/);
  await assert.rejects(ctx.launch(4), /droits insuffisants/);
  await assert.rejects(ctx.db.query('select cancel_bracket($1)', [T]), /droits insuffisants/);
});

test('tournoi finalisé : scores verrouillés', async () => {
  const ctx = await setup(4);
  await ctx.save(ctx.poolMatch, [[21, 10]]);
  await ctx.db.query(`update tournaments set status = 'finished'`);
  await assert.rejects(ctx.save(ctx.poolMatch, [[10, 21]]), /finalisé/);
});

test('planning : enregistré en entier, décalé, refusé si incohérent', async () => {
  const ctx = await setup(8);
  await ctx.save(ctx.poolMatch, [[21, 10]]);
  await ctx.launch(4, false); // têtes de série 1 à 4 ; les équipes 5 à 8 sont libres
  const semis = [await ctx.find('semi', 0), await ctx.find('semi', 1)];
  const slot = (match, changes = {}) => ({
    match_id: match.id, scheduled_time: '2027-06-12T08:00:00Z', court_number: '1', referee_team_id: ctx.teams[5], ...changes,
  });
  const plan = (slots) => ctx.db.query('select save_schedule($1, $2, $3)', [T, '{"courts":2}', JSON.stringify(slots)]);
  const minutes = async (type) => (await ctx.find(type)).scheduled_time?.toISOString().slice(11, 16);

  await assert.rejects(plan([slot(semis[0]), slot(semis[1])]), /même terrain/);
  await assert.rejects(plan([slot(semis[0], { referee_team_id: semis[0].match_teams[0].team_id })]), /arbitrer/);
  await assert.rejects(plan([slot(semis[0], { referee_team_id: uuid('f', 1) })]), /arbitrer/);
  await assert.rejects(plan([slot(semis[0]), slot({ id: ctx.poolMatch }, { court_number: '2' })]), /ont changé/);
  assert.equal(await minutes('semi'), undefined, 'un refus n\'enregistre rien');

  await plan([slot(semis[0]), slot(semis[1], { court_number: '2', referee_team_id: null })]);
  const saved = await ctx.find('semi');
  assert.deepEqual([saved.court_number, saved.referee_team_id], ['1', ctx.teams[5]]);
  assert.deepEqual((await ctx.db.query('select schedule_settings from tournaments')).rows[0].schedule_settings, { courts: 2 });

  // Un match déjà joué garde son heure
  await ctx.save(semis[1].id, [[21, 10]]);
  await ctx.db.query('select shift_schedule($1, 15)', [T]);
  assert.equal(await minutes('semi'), '08:15');
  assert.equal((await ctx.find('semi', 1)).scheduled_time.toISOString().slice(11, 16), '08:00');
  await assert.rejects(ctx.db.query('select shift_schedule($1, 9999)', [T]), /invalide/);

  await ctx.as(OTHER_USER);
  await assert.rejects(plan([slot(semis[0])]), /droits insuffisants/);
  await assert.rejects(ctx.db.query('select shift_schedule($1, 5)', [T]), /droits insuffisants/);
});

test('notifications : bons destinataires, sans doublon ni envoi direct', async () => {
  const ctx = await setup(8);
  const [captain, member, former] = [uuid('d', 1), uuid('d', 2), uuid('d', 3)];
  await ctx.db.exec(`reset role;
    update teams set captain_id = '${captain}' where id = '${ctx.teams[0]}';
    insert into team_members values ('${ctx.teams[0]}', '${captain}', true), ('${ctx.teams[0]}', '${member}', true),
      ('${ctx.teams[0]}', '${former}', false);`);
  const inbox = async (user) => {
    await ctx.as(user);
    const { rows } = await ctx.db.query('select title, message, metadata from notifications order by created_at, title');
    await ctx.as(CLUB_USER);
    return rows;
  };
  const titles = async (user) => (await inbox(user)).map((n) => n.title);

  await ctx.save(ctx.poolMatch, [[21, 10]]);
  assert.deepEqual(await titles(captain), [], 'rien pour un match de poule');
  await ctx.launch(4, false);
  const [semi, other] = [await ctx.find('semi', 0), await ctx.find('semi', 1)];
  const [mine, rival] = semi.match_teams.map((mt) => mt.team_id);
  assert.equal(mine, ctx.teams[0]);
  assert.deepEqual(await titles(captain), [`Demi-finale contre ${rival}`]);
  assert.deepEqual(await titles(member), [`Demi-finale contre ${rival}`]);
  assert.deepEqual(await titles(former), []);
  assert.deepEqual(await titles(OTHER_USER), []);
  assert.equal((await inbox(member))[0].metadata.team_id, mine);

  // Planning publié puis décalé deux fois : une seule nouvelle non lue
  const slots = [{ match_id: semi.id, scheduled_time: '2027-06-12T08:00:00Z', court_number: '1', referee_team_id: null }];
  await ctx.db.query('select save_schedule($1, $2, $3)', [T, '{"courts":1}', JSON.stringify(slots)]);
  assert.ok((await titles(member)).includes('Planning en ligne'));
  await ctx.db.query('select shift_schedule($1, 10)', [T]);
  await ctx.db.query('select shift_schedule($1, 5)', [T]);
  assert.deepEqual((await titles(member)).sort(), [`Demi-finale contre ${rival}`, 'Horaires modifiés']);

  // Finale connue, puis score corrigé : l'annonce disparaît
  await ctx.save(semi.id, [[21, 10]]);
  await ctx.save(other.id, [[21, 10]]);
  const finalist = other.match_teams[0].team_id;
  assert.ok((await titles(member)).includes(`Finale contre ${finalist}`));
  await ctx.save(semi.id, [[10, 21]]);
  assert.ok(!(await titles(member)).includes(`Finale contre ${finalist}`));
  assert.ok((await titles(member)).includes(`Match pour la 3e place contre ${other.match_teams[1].team_id}`));

  await ctx.db.query('update registrations set final_rank = 1 where team_id = $1', [mine]);
  assert.ok((await titles(member)).includes(`${mine} termine 1er`));

  await assert.rejects(ctx.db.query(
    `insert into notifications (user_id, notification_type, title, message) values ($1, 'result', 'x', 'x')`, [member]), /row-level security/);
  await assert.rejects(ctx.db.query(`select notify_team($1, 'result', 'x', 'x', 'x', $2)`, [mine, T]), /permission denied/);
});

test('arbitrage : seule l\'équipe qui arbitre compte les points, jusqu\'à l\'envoi du score', async () => {
  const ctx = await setup(8);
  const [referee, former] = [uuid('d', 1), uuid('d', 2)];
  await ctx.db.exec(`reset role; insert into team_members values
    ('${ctx.teams[5]}', '${referee}', true), ('${ctx.teams[5]}', '${former}', false);`);
  await ctx.as(CLUB_USER);
  const plan = (scoring) => ctx.db.query('select save_schedule($1, $2, $3)', [T, JSON.stringify({ referee_scoring: scoring }),
    JSON.stringify([{ match_id: ctx.poolMatch, scheduled_time: '2027-06-12T08:00:00Z', court_number: '1', referee_team_id: ctx.teams[5] }])]);
  const live = (sets) => ctx.db.query('select referee_live_score($1, $2)', [ctx.poolMatch, JSON.stringify(sets)]);
  const send = (sets) => ctx.db.query('select referee_save_score($1, $2)', [ctx.poolMatch, JSON.stringify(sets)]);
  const state = async () => (await ctx.db.query('select status, live_sets from matches where id = $1', [ctx.poolMatch])).rows[0];

  await plan(false);
  await ctx.as(referee);
  await assert.rejects(live([[1, 0]]), /club saisit/);
  await ctx.as(CLUB_USER);
  await plan(true);

  for (const user of [OTHER_USER, former, CLUB_USER]) {
    await ctx.as(user);
    await assert.rejects(live([[1, 0]]), /n'arbitre pas/);
    await assert.rejects(send([[21, 0]]), /n'arbitre pas/);
  }

  await ctx.as(referee);
  await live([[1, 0]]);
  assert.deepEqual(await state(), { status: 'ongoing', live_sets: [[1, 0]] });
  await live([[0, 0]]); // point ajouté par erreur : le match redevient « à jouer »
  assert.deepEqual(await state(), { status: 'scheduled', live_sets: null });
  for (const bad of [[], [[1]], [[1, -2]], [[1, 100]], [['1', 0]], {}, [[1, 0], [0, 0], [0, 0], [0, 0]]]) {
    await assert.rejects(live(bad), /invalide/);
  }

  await live([[20, 12]]);
  await assert.rejects(send([]), /invalide/);
  await assert.rejects(send([[21, 21]]), /invalide/);
  assert.equal((await state()).status, 'ongoing', 'un refus ne perd pas le score en cours');
  await send([[21, 12]]);
  assert.deepEqual(await state(), { status: 'finished', live_sets: null });
  await assert.rejects(send([[12, 21]]), /seul le club/);
  await assert.rejects(live([[1, 0]]), /seul le club/);

  await ctx.as(CLUB_USER);
  await ctx.save(ctx.poolMatch, [[21, 14]]); // le club corrige
  await assert.rejects(ctx.db.query('select lock_refereed_match($1)', [ctx.poolMatch]), /permission denied/);
});

test('arbitrage : le premier qui commence bloque ses coéquipiers', async () => {
  const ctx = await setup(8);
  const [lea, tom] = [uuid('d', 1), uuid('d', 2)];
  await ctx.db.exec(`reset role; insert into profiles (id, first_name) values ('${lea}', 'Léa');
    insert into team_members values ('${ctx.teams[5]}', '${lea}', true), ('${ctx.teams[5]}', '${tom}', true);`);
  const plan = (team) => ctx.db.query('select save_schedule($1, $2, $3)', [T, JSON.stringify({ referee_scoring: true }),
    JSON.stringify([{ match_id: ctx.poolMatch, scheduled_time: '2027-06-12T08:00:00Z', court_number: '1', referee_team_id: team }])]);
  const call = (name) => ctx.db.query(`select ${name}($1)`, [ctx.poolMatch]);
  const live = (sets) => ctx.db.query('select referee_live_score($1, $2)', [ctx.poolMatch, JSON.stringify(sets)]);
  const state = async () => (await ctx.db.query(
    'select referee_user_id as by, live_sets from matches where id = $1', [ctx.poolMatch])).rows[0];
  await ctx.as(CLUB_USER);
  await plan(ctx.teams[5]);

  await ctx.as(lea);
  await call('start_refereeing');
  await call('start_refereeing'); // réouvrir l'écran ne bloque pas l'arbitre
  await ctx.as(tom);
  await assert.rejects(call('start_refereeing'), /Léa arbitre déjà/);
  await assert.rejects(live([[1, 0]]), /Léa arbitre déjà/);
  await assert.rejects(ctx.db.query('select referee_save_score($1, $2)', [ctx.poolMatch, '[[21, 0]]']), /Léa arbitre déjà/);
  await assert.rejects(call('release_refereeing'), /Seul l'arbitre/);
  await ctx.as(OTHER_USER);
  await assert.rejects(call('release_refereeing'), /Seul l'arbitre/);

  await ctx.as(lea);
  await live([[1, 0]]);
  await live([[0, 0]]);
  assert.equal((await state()).by, lea, 'revenir à 0-0 garde la place');
  await live([[7, 3]]);
  await call('release_refereeing');
  assert.deepEqual(await state(), { by: null, live_sets: [[7, 3]] });

  await ctx.as(tom);
  await live([[8, 3]]);
  await ctx.as(lea);
  await assert.rejects(live([[7, 4]]), /Un coéquipier arbitre déjà/);
  await ctx.as(CLUB_USER);
  await plan(ctx.teams[5]); // planning refait avec la même équipe
  assert.equal((await state()).by, tom);
  await call('release_refereeing'); // téléphone en panne : le club libère
  assert.deepEqual(await state(), { by: null, live_sets: [[8, 3]] });

  await ctx.as(lea);
  await call('start_refereeing');
  await ctx.as(CLUB_USER);
  await plan(ctx.teams[6]);
  assert.equal((await state()).by, null, 'une autre équipe arbitre');
});
