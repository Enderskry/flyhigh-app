// Joue la vraie migration et ses fonctions sur un Postgres embarqué, droits RLS compris.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { loadService } = require('./helpers/loadService');
const { MIGRATIONS, ROLES, SCHEMA } = require('./helpers/database');

const { rankBracketTeams } = loadService('bracket.ts', null);
const { matchesService } = loadService('matches.ts', null);

const uuid = (kind, n) => `${kind}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const T = uuid('a', 1);
const CLUB_USER = uuid('c', 1);
const OTHER_USER = uuid('c', 2);

// Une seule base pour tous les tests (démarrage lent), remise à zéro à chaque fois
const db = new PGlite();
const ready = db.exec(ROLES);

async function setup(teamCount, bestOf = 1) {
  await ready;
  await db.exec(SCHEMA);
  for (const migration of MIGRATIONS) {
    await db.exec(migration);
    await db.exec(migration); // peut être relancée sans erreur
  }
  await db.exec('truncate net.sent');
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

// Joueurs Léa, Tom, Zoé, Max ; Ana et Bob capitaines des deux premières équipes
async function setupSearch() {
  const ctx = await setup(3);
  const [lea, tom, zoe, max, ana, bob] = [1, 2, 3, 4, 5, 6].map((n) => uuid('d', n));
  await ctx.db.exec('reset role');
  for (const [id, name] of [[lea, 'Léa'], [tom, 'Tom'], [zoe, 'Zoé'], [max, 'Max'], [ana, 'Ana'], [bob, 'Bob'], [CLUB_USER, 'Club']]) {
    await ctx.db.query('insert into profiles (id, first_name, email, skill_level) values ($1, $2, $3, $4)', [id, name, `${name}@x.fr`, 'expert']);
  }
  await ctx.db.query(`update teams set captain_id = $2, team_name = 'Smash' where id = $1`, [ctx.teams[0], ana]);
  await ctx.db.query(`update teams set captain_id = $2, team_name = 'Block' where id = $1`, [ctx.teams[1], bob]);
  const q = async (sql, args = []) => (await ctx.db.query(sql, args)).rows;
  const by = async (user, sql, args) => { await ctx.as(user); return q(sql, args); };
  const admin = async (sql, args) => { await ctx.db.exec('reset role'); return q(sql, args); };
  return {
    ...ctx, lea, tom, zoe, max, ana, bob, by, admin,
    search: (user) => by(user, `select look_for_team($1, 'intermediate', 'setter', ' Dispo ')`, [T]),
    open: (user, team, spots) => by(user, 'select look_for_players($1, $2, $3, null, null)', [T, team, spots]),
    ask: async (user, team) => by(user, 'select ask_to_join(id) from team_openings where team_id = $1', [team]),
    answer: async (user, player, accept) => {
      const [j] = await admin('select id from join_requests where user_id = $1 limit 1', [player]);
      return by(user, 'select answer_join_request($1, $2)', [j?.id, accept]);
    },
    news: async (user) => (await admin('select title from notifications where user_id = $1 order by created_at', [user])).map((n) => n.title),
  };
}

test('recherche : un joueur demande, le capitaine accepte, tout se met à jour', async () => {
  const c = await setupSearch();
  await c.search(c.lea);
  await c.search(c.lea); // modifier ne crée pas de doublon
  assert.deepEqual(await c.by(c.tom, 'select player_name, position, message from player_searches'),
    [{ player_name: 'Léa', position: 'setter', message: 'Dispo' }]);

  await assert.rejects(c.open(c.lea, c.teams[0], 1), /Seul le capitaine/);
  await c.open(c.ana, c.teams[0], 1);
  await c.open(c.bob, c.teams[1], 2);
  assert.deepEqual(await c.news(c.lea), ['Block cherche du monde'], 'une seule notification non lue par sujet');

  await c.ask(c.lea, c.teams[0]);
  await c.ask(c.lea, c.teams[0]);
  await c.ask(c.lea, c.teams[1]);
  await c.ask(c.tom, c.teams[0]);
  assert.deepEqual(await c.news(c.ana), ['Léa veut rejoindre Smash', 'Tom veut rejoindre Smash']);
  assert.equal((await c.by(c.zoe, 'select * from join_requests')).length, 0, 'demandes invisibles pour les autres');
  await assert.rejects(c.answer(c.lea, c.lea, true), /n'existe plus/);

  await c.answer(c.ana, c.lea, true);
  assert.deepEqual(await c.admin('select user_id from team_members where team_id = $1', [c.teams[0]]), [{ user_id: c.lea }]);
  assert.equal((await c.admin('select * from player_searches')).length, 0);
  assert.equal((await c.admin('select * from join_requests')).length, 0, 'les autres demandes tombent');
  assert.deepEqual(await c.admin('select spots from team_openings'), [{ spots: 2 }]);
  assert.ok((await c.news(c.lea)).includes('Tu joues avec Smash !'));
  assert.ok((await c.news(c.tom)).includes('Smash est maintenant au complet'));
  await assert.rejects(c.search(c.lea), /déjà une équipe/);
  await assert.rejects(c.ask(c.lea, c.teams[1]), /déjà une équipe/);
});

test('recherche : invitation, refus, départ et places restantes', async () => {
  const c = await setupSearch();
  await c.search(c.lea);
  const invite = (user) => c.by(user, 'select invite_player(id) from player_searches where user_id = $1', [c.lea]);
  await assert.rejects(invite(c.ana), /combien de joueurs/);
  await c.open(c.ana, c.teams[0], 2);
  await c.open(c.bob, c.teams[1], 1);
  await invite(c.ana);
  await assert.rejects(c.answer(c.ana, c.lea, true), /n'existe plus/, 'le capitaine ne répond pas à la place du joueur');
  await c.answer(c.lea, c.lea, false);
  assert.ok((await c.news(c.ana)).includes('Léa a décliné ton invitation'));

  await invite(c.ana);
  await c.answer(c.lea, c.lea, true);
  assert.deepEqual(await c.admin('select spots from team_openings where team_id = $1', [c.teams[0]]), [{ spots: 1 }]);

  await assert.rejects(c.by(c.ana, 'select leave_team($1)', [c.teams[0]]), /capitaine ne peut pas/);
  await assert.rejects(c.by(c.tom, 'select leave_team($1)', [c.teams[0]]), /ne fais pas partie/);
  await c.by(c.lea, 'select leave_team($1)', [c.teams[0]]);
  assert.ok((await c.news(c.ana)).includes('Léa a quitté Smash'));
  await c.search(c.lea); // peut chercher à nouveau

  await c.admin('delete from matches');
  await c.admin('delete from registrations where team_id = $1', [c.teams[0]]);
  assert.equal((await c.admin('select * from team_openings where team_id = $1', [c.teams[0]])).length, 0);
});

test('recherche : aucune écriture directe, et chacun ne retire que ce qui est à lui', async () => {
  const c = await setupSearch();
  await c.search(c.lea);
  await c.open(c.ana, c.teams[0], 1);
  await c.ask(c.lea, c.teams[0]);
  await assert.rejects(c.by(c.tom, `insert into player_searches (tournament_id, user_id, player_name) values ($1, $2, 'Faux')`, [T, c.tom]), /permission denied/);
  await assert.rejects(c.by(c.tom, `update player_searches set message = 'x'`), /permission denied/);
  await assert.rejects(c.by(c.tom, 'select add_player($1, $2, $3)', [T, c.teams[0], c.tom]), /permission denied/);
  await assert.rejects(c.by(c.tom, `select notify_search($1, 'a', 'b', 'c', $2)`, [c.lea, T]), /permission denied/);
  await c.by(c.tom, 'delete from player_searches');
  await c.by(c.tom, 'delete from team_openings');
  await c.by(c.ana, 'delete from join_requests'); // le capitaine doit répondre, pas effacer en silence
  const counts = async () => (await c.admin(`select (select count(*)::int from player_searches) p,
    (select count(*)::int from team_openings) o, (select count(*)::int from join_requests) j`))[0];
  assert.deepEqual(await counts(), { p: 1, o: 1, j: 1 });
  await c.by(c.lea, 'delete from join_requests');
  await c.by(CLUB_USER, 'delete from player_searches'); // le club modère son tournoi
  await c.by(c.ana, 'delete from team_openings');
  assert.deepEqual(await counts(), { p: 0, o: 0, j: 0 });

  await c.admin(`update tournaments set tournament_date = current_date - 1`);
  await assert.rejects(c.search(c.lea), /fermée/);
});

test('recherche : le club forme une équipe avec des joueurs seuls', async () => {
  const c = await setupSearch();
  for (const player of [c.lea, c.tom, c.zoe]) await c.search(player);
  const ids = (await c.admin(`select id from player_searches where user_id = any($1) order by user_id desc`, [[c.lea, c.tom]])).map((x) => x.id);
  const group = (user, list, name = 'Les Solos') => c.by(user, 'select group_players($1, $2, $3) id', [T, name, list]);
  await assert.rejects(group(c.lea, ids), /Seul le club/);
  await assert.rejects(group(CLUB_USER, [ids[0]]), /au moins 2/);
  await assert.rejects(group(CLUB_USER, [ids[0], ids[0]]), /au moins 2/);
  await assert.rejects(group(CLUB_USER, [ids[0], uuid('f', 9)]), /actualise/);
  await assert.rejects(group(CLUB_USER, ids, ' a '), /3 caractères/);

  const [{ id }] = await group(CLUB_USER, ids);
  assert.deepEqual(await c.admin('select captain_id from teams where id = $1', [id]), [{ captain_id: c.tom }], 'le premier choisi est capitaine');
  assert.deepEqual(await c.admin('select user_id, role from team_members where team_id = $1 order by user_id', [id]),
    [{ user_id: c.lea, role: 'player' }, { user_id: c.tom, role: 'captain' }]);
  assert.equal((await c.admin('select * from registrations where team_id = $1', [id])).length, 1);
  assert.deepEqual(await c.admin('select player_name from player_searches'), [{ player_name: 'Zoé' }]);
  assert.ok((await c.news(c.lea)).includes('Le club t\'a trouvé une équipe : Les Solos'));
});

test('niveaux : un par format, et seuls les niveaux proches sont prévenus', async () => {
  const c = await setupSearch();
  const look = (user, level) => c.by(user, `select look_for_team($1, $2, 'any', '')`, [T, level]);
  const open = (user, team, level) => c.by(user, 'select look_for_players($1, $2, 2, $3, null)', [T, team, level]);
  await look(c.lea, 'casual');
  await look(c.tom, 'advanced');
  await open(c.ana, c.teams[0], 'confirmed');
  assert.deepEqual(await c.news(c.lea), [], 'trop loin de son niveau');
  assert.deepEqual(await c.news(c.tom), ['Smash cherche du monde']);
  await open(c.bob, c.teams[1], null);
  assert.deepEqual(await c.news(c.lea), ['Block cherche du monde'], 'tous niveaux : tout le monde est prévenu');

  await look(c.zoe, 'beginner');
  assert.deepEqual(await c.news(c.ana), []);
  assert.deepEqual(await c.news(c.bob), ['Zoé cherche une équipe']);

  // Sans annonce, la demande porte le niveau du format joué
  await c.admin(`update profiles set format_levels = '{"4x4": "confirmed", "2x2": "casual"}' where id = $1`, [c.max]);
  await c.ask(c.max, c.teams[0]);
  assert.deepEqual(await c.admin('select level from join_requests'), [{ level: 'confirmed' }]);
  await assert.rejects(c.admin(`update profiles set format_levels = '{"4x4": "pro"}'`), /format_levels_check/);
  await assert.rejects(c.admin(`update profiles set format_levels = '{"9x9": "expert"}'`), /format_levels_check/);
  await assert.rejects(look(c.lea, 'pro'), /level_check/);
  await c.admin(`update profiles set format_levels = '{"6x6": "elite"}' where id = $1`, [c.max]);
  assert.deepEqual(await c.admin(`select level_rank('elite') r`), [{ r: 7 }]);

  const ids = (await c.admin('select id from player_searches')).map((x) => x.id);
  const [{ id }] = await c.by(CLUB_USER, 'select group_players($1, $2, $3) id', [T, 'Les Solos', ids]);
  assert.deepEqual(await c.admin('select team_level from teams where id = $1', [id]), [{ team_level: 'casual' }], 'niveau du milieu');
});

const TOKEN = (n) => `ExponentPushToken[${n}]`;

test('téléphone : chaque notification part vers les téléphones du destinataire', async () => {
  const c = await setupSearch();
  const register = (user, token) => c.by(user, 'select register_push_token($1)', [token]);
  await register(c.ana, TOKEN('ana1'));
  await register(c.ana, TOKEN('ana2'));
  await register(c.bob, TOKEN('partage'));
  await register(c.lea, TOKEN('partage')); // téléphone prêté : il suit le dernier compte
  await assert.rejects(register(c.tom, 'https://pirate.example'), /push_tokens_token_check/);
  await assert.rejects(c.by(c.tom, 'select * from push_tokens'), /permission denied/);
  await assert.rejects(c.by(c.tom, 'select remind_matches()'), /permission denied/);

  await c.open(c.ana, c.teams[0], 1);
  await c.search(c.lea);
  const sent = async () => (await c.admin('select body from net.sent')).flatMap((x) => x.body);
  let messages = await sent();
  assert.deepEqual(messages.map((m) => m.to).sort(), [TOKEN('ana1'), TOKEN('ana2')]);
  assert.equal(messages[0].title, 'Léa cherche une équipe');
  assert.deepEqual(messages[0].data, { type: 'team_search', tournament_id: T, team_id: null });

  await c.by(c.tom, 'select unregister_push_token($1)', [TOKEN('ana1')]);
  await c.by(c.ana, 'select unregister_push_token($1)', [TOKEN('ana2')]);
  assert.deepEqual((await c.admin('select token from push_tokens order by 1')).map((x) => x.token), [TOKEN('ana1'), TOKEN('partage')],
    'on ne retire que ses téléphones');

  // Service d'envoi en panne : la demande est quand même enregistrée
  await c.admin('alter table net.sent rename to en_panne');
  try {
    await c.ask(c.lea, c.teams[0]);
    assert.equal((await c.admin('select * from join_requests')).length, 1);
  } finally {
    await c.admin('alter table net.en_panne rename to sent');
  }
});

test('téléphone : un rappel 15 minutes avant, une seule fois, relancé si l\'horaire change', async () => {
  const c = await setupSearch();
  const [m] = await c.admin(`insert into matches (tournament_id, match_type, court_number, scheduled_time, referee_team_id)
    values ($1, 'pool', '2', now() + interval '20 minutes', $2) returning id`, [T, c.teams[1]]);
  await c.admin(`insert into match_teams (match_id, team_id, side) values ($1, $2, 'team_a'), ($1, $3, 'team_b')`, [m.id, c.teams[0], c.teams[2]]);
  const remind = () => c.admin('select remind_matches()');
  const move = (minutes) => c.admin(`update matches set scheduled_time = now() + make_interval(mins => $1) where id = $2`, [minutes, m.id]);
  await remind();
  assert.deepEqual(await c.news(c.ana), [], 'trop tôt');

  await move(12);
  await remind();
  await remind();
  const [{ h }] = await c.admin(`select to_char(scheduled_time at time zone 'Europe/Paris', 'HH24"h"MI') h from matches where id = $1`, [m.id]);
  assert.deepEqual(await c.news(c.ana), [`Tu joues à ${h} · terrain 2`]);
  assert.deepEqual(await c.news(c.bob), [`Tu arbitres à ${h} · terrain 2`]);

  await c.admin('update notifications set is_read = true');
  await move(40);
  await remind();
  assert.equal((await c.news(c.ana)).length, 1);
  await move(14);
  await remind();
  assert.equal((await c.news(c.ana)).length, 2, 'match décalé : nouveau rappel');

  await move(10);
  await c.admin(`update tournaments set status = 'cancelled'`);
  await remind();
  assert.equal((await c.news(c.ana)).length, 2, 'tournoi annulé : rien');
});

// Tournoi à 5 places, dont 3 déjà prises. Un autre club ne doit jamais rien recevoir.
async function setupClub() {
  const c = await setupSearch();
  await c.admin('insert into clubs values ($1, $2)', [uuid('b', 2), OTHER_USER]);
  await c.admin('update tournaments set max_teams = 5');
  await c.admin('delete from notifications');
  const team = async (name, captain) =>
    (await c.admin('insert into teams (team_name, captain_id) values ($1, $2) returning id', [name, captain]))[0].id;
  return {
    ...c, team,
    register: (user, id) => c.by(user, 'insert into registrations (tournament_id, team_id) values ($1, $2)', [T, id]),
    withdraw: (user, id) => c.by(user, 'delete from registrations where team_id = $1', [id]),
    all: () => c.admin('select user_id, notification_type as type, title, message from notifications order by created_at'),
  };
}

test('club : inscription, tournoi complet et désinscription', async () => {
  const c = await setupClub();
  await c.by(CLUB_USER, 'select register_push_token($1)', [TOKEN('club')]);
  const [spike, dig] = [await c.team('Spike', c.lea), await c.team(`  Les\n${'x'.repeat(200)}`, c.tom)];
  const long = `Les ${'x'.repeat(35)}…`;
  const registered = { user_id: CLUB_USER, type: 'registration', title: 'Nouvelle équipe : Spike', message: 'Open · 4/5 équipes' };
  const full = { user_id: CLUB_USER, type: 'tournament_full', title: 'Tournoi complet', message: `Dernière inscrite : ${long}\nOpen · 5/5 équipes` };

  await c.register(c.lea, spike);
  assert.deepEqual(await c.all(), [registered]);
  await c.register(c.tom, dig);
  assert.deepEqual(await c.all(), [registered, full], 'une seule notification pour la dernière place');
  const sent = (await c.admin('select body from net.sent')).flatMap((x) => x.body);
  assert.deepEqual(sent.map((m) => [m.to, m.data]), ['registration', 'tournament_full']
    .map((type) => [TOKEN('club'), { type, tournament_id: T, team_id: null }]));

  await c.admin('delete from matches');
  // La désinscription remplace l'inscription non lue de cette équipe, pas celle des autres
  await c.withdraw(c.lea, spike);
  assert.deepEqual(await c.all(), [full,
    { user_id: CLUB_USER, type: 'withdrawal', title: 'Désinscription : Spike', message: 'Open · 4/5 équipes' }]);
});

test('club : équipe ou tournoi supprimé, et rien pour ses propres actions', async () => {
  const c = await setupClub();
  await c.admin(`alter table registrations drop constraint registrations_team_id_fkey,
    drop constraint registrations_tournament_id_fkey,
    add foreign key (team_id) references teams on delete cascade,
    add foreign key (tournament_id) references tournaments on delete cascade`);
  await c.admin('delete from matches');
  const spike = await c.team('Spike', c.lea);
  await c.register(CLUB_USER, spike);
  await c.withdraw(CLUB_USER, spike);
  assert.deepEqual(await c.all(), []);

  await c.register(c.lea, spike);
  await c.by(c.lea, 'delete from teams where id = $1', [spike]);
  assert.deepEqual((await c.all()).map((n) => n.title), ['Désinscription : Une équipe']);

  await c.admin('delete from notifications');
  await c.admin('delete from tournaments');
  assert.deepEqual(await c.all(), []);
});

test('club : prévenu du score envoyé par l\'arbitre, pas du sien', async () => {
  const c = await setupClub();
  await c.admin(`update teams set team_name = 'Libero', captain_id = $2 where id = $1`, [c.teams[2], c.lea]);
  await c.admin(`update tournaments set schedule_settings = '{"referee_scoring": true}'`);
  await c.admin('update matches set referee_team_id = $1', [c.teams[2]]);
  await c.admin('delete from notifications');
  const send = (user, sets) => c.by(user, 'select referee_save_score($1, $2)', [c.poolMatch, JSON.stringify(sets)]);
  const correct = async (sets) => { await c.as(CLUB_USER); await c.save(c.poolMatch, sets); };

  await correct([[21, 10]]);
  await correct([]);
  await assert.rejects(send(c.tom, [[21, 15]]), /n'arbitre pas/);
  assert.deepEqual(await c.all(), []);

  await send(c.lea, [[21, 15]]);
  assert.deepEqual(await c.all(), [{ user_id: CLUB_USER, type: 'referee_score',
    title: 'Smash 21-15 Block', message: 'Arbitré par Libero · Open' }]);

  // Score effacé par le club puis renvoyé : le nouveau remplace l'ancien
  await correct([]);
  await c.admin('update matches set best_of = 3');
  await send(c.lea, [[21, 15], [18, 21], [12, 15]]);
  assert.deepEqual(await c.all(), [{ user_id: CLUB_USER, type: 'referee_score',
    title: 'Smash 1-2 Block', message: 'Sets : 21-15, 18-21, 12-15\nArbitré par Libero · Open' }]);
});

test('club : personne ne crée de notification, et une panne ne bloque rien', async () => {
  const c = await setupClub();
  for (const call of [`notify_club('${T}', 'registration', 'x', 'x', 'x')`, `notify_referee_score('${c.poolMatch}')`,
    'notify_registration()', `short_text('x', 1)`]) {
    await assert.rejects(c.by(c.lea, `select ${call}`), /permission denied/);
  }
  const spike = await c.team('Spike', c.lea);
  await c.admin(`update tournaments set schedule_settings = '{"referee_scoring": true}'`);
  await c.admin('update matches set referee_team_id = $1', [spike]);
  await c.admin('delete from notifications');
  await c.admin(`alter table notifications add constraint en_panne check (false)`);
  await c.register(c.lea, spike);
  await c.by(c.lea, 'select referee_save_score($1, $2)', [c.poolMatch, '[[21, 15]]']);
  assert.equal((await c.admin('select * from registrations where team_id = $1', [spike])).length, 1);
  assert.deepEqual(await c.admin('select status from matches'), [{ status: 'finished' }]);
  await c.admin('delete from matches');
  await c.withdraw(c.lea, spike);
  assert.equal((await c.admin('select * from registrations where team_id = $1', [spike])).length, 0);
  assert.deepEqual(await c.all(), []);
});

test('désinscription : libère la place, mais refusée dès que les poules sont faites', async () => {
  const c = await setupClub();
  const spike = await c.team('Spike', c.lea);
  await c.register(c.lea, spike);
  const registered = async () => (await c.admin('select * from registrations where team_id = $1', [spike])).length;

  await assert.rejects(c.withdraw(c.lea, spike), /poules sont déjà faites/, 'matchs créés');
  await c.admin('delete from matches');
  await c.admin('insert into pools (tournament_id, phase) values ($1, 1)', [T]);
  await assert.rejects(c.withdraw(c.lea, spike), /poules sont déjà faites/, 'poules créées');
  await c.admin('delete from pools');
  for (const change of [`status = 'ongoing'`, `status = 'finished'`, `status = 'full', tournament_date = current_date - 1`]) {
    await c.admin(`update tournaments set ${change}`);
    await assert.rejects(c.withdraw(c.lea, spike), /commencé ou est terminé/, change);
  }
  assert.equal(await registered(), 1);

  await c.admin('update tournaments set tournament_date = current_date');
  await c.withdraw(c.lea, spike);
  assert.equal(await registered(), 0);
});
