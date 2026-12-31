const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakeSupabase } = require('./helpers/fakeSupabase');
const { loadService } = require('./helpers/loadService');

function setup(teamCount) {
  const fake = createFakeSupabase();
  const { matchesService } = loadService('matches.ts', fake.client);
  const teamIds = Array.from({ length: teamCount }, (_, i) => `e${String(i).padStart(2, '0')}`);
  fake.db.tournaments = [{ id: 't', status: 'open' }];
  fake.db.teams = teamIds.map((id) => ({
    id, team_name: id,
  }));
  fake.db.registrations = teamIds.map((id) => ({
    id: `r-${id}`, tournament_id: 't', team_id: id, is_confirmed: true, final_rank: null,
  }));
  return { ...fake, matchesService, teamIds };
}

const poolSizes = (db) =>
  db.pools.map((pool) => db.pool_teams.filter((pt) => pt.pool_id === pool.id).length);

const finalRanks = (db) => db.registrations.map((r) => r.final_rank);

// Joue tous les matchs d'une phase : l'équipe au plus petit identifiant gagne
async function playPhase({ db, matchesService }, phase) {
  for (const pool of db.pools.filter((p) => p.phase === phase)) {
    for (const match of db.matches.filter((m) => m.pool_id === pool.id)) {
      const [a, b] = db.match_teams.filter((mt) => mt.match_id === match.id);
      const aWins = a.team_id < b.team_id;
      await matchesService.saveScore(match.id, [aWins ? [21, 10] : [10, 21]]);
    }
  }
}

async function playedTournament() {
  const ctx = setup(7);
  const pools = await ctx.matchesService.generatePools('t', 1, ctx.teamIds, 2);
  for (const pool of pools) {
    await ctx.matchesService.generateMatches(pool.id, pool.score_format, 't');
  }
  await playPhase(ctx, 1);
  await ctx.matchesService.generatePhase2('t', 2);
  await playPhase(ctx, 2);
  return ctx;
}

test('10 équipes en 4 poules donnent 3-3-2-2', async () => {
  const { db, matchesService, teamIds } = setup(10);
  await matchesService.generatePools('t', 1, teamIds, 4);
  assert.deepEqual(poolSizes(db), [3, 3, 2, 2]);
  assert.deepEqual(db.pools.map((p) => p.pool_rank_start), [1, 4, 7, 9]);
});

test('les poules sont équilibrées et ne perdent aucune équipe', async () => {
  for (let teams = 2; teams <= 24; teams++) {
    for (let pools = 1; pools * 2 <= teams; pools++) {
      const { db, matchesService, teamIds } = setup(teams);
      await matchesService.generatePools('t', 1, teamIds, pools);
      const sizes = poolSizes(db);
      assert.equal(sizes.length, pools);
      assert.ok(Math.min(...sizes) >= 2);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
      assert.deepEqual(db.pool_teams.map((pt) => pt.team_id), teamIds);
    }
  }
});

test('refuse une poule de moins de 2 équipes, sans rien créer', async () => {
  const { db, matchesService, teamIds } = setup(5);
  await assert.rejects(matchesService.generatePools('t', 1, teamIds, 3), /au moins 2 équipes/);
  assert.equal(db.pools, undefined);
});

test('chaque équipe rencontre une fois toutes les autres de sa poule', async () => {
  const { db, matchesService, teamIds } = setup(5);
  const [pool] = await matchesService.generatePools('t', 1, teamIds, 1);
  await matchesService.generateMatches(pool.id, pool.score_format, 't');
  const pairs = db.matches.map((m) =>
    db.match_teams.filter((mt) => mt.match_id === m.id).map((mt) => mt.team_id).sort().join('-'));
  assert.equal(pairs.length, 10);
  assert.equal(new Set(pairs).size, 10);
});

test('à égalité de victoires, sets puis différence de points départagent', () => {
  const { matchesService } = setup(0);
  const match = (a, scoreA, b, scoreB) => ({
    status: 'finished',
    match_teams: [
      { side: 'team_a', team_id: a, score_set1: scoreA, is_winner: scoreA > scoreB },
      { side: 'team_b', team_id: b, score_set1: scoreB, is_winner: scoreB > scoreA },
    ],
  });
  const teams = ['A', 'B', 'C'].map((id) => ({ id, team_name: id }));
  const standings = matchesService.computeStandings(teams, [
    match('A', 21, 'B', 10), match('B', 21, 'C', 5), match('C', 21, 'A', 19),
    { ...match('C', 21, 'B', 0), status: 'scheduled' }, // ignoré : pas terminé
  ]);
  assert.deepEqual(standings.map((s) => [s.team_id, s.wins, s.points_for]),
    [['A', 1, 40], ['B', 1, 31], ['C', 1, 26]]);
});

test('finaliser donne un rang unique à chaque équipe et clôt le tournoi', async () => {
  const { db, matchesService } = await playedTournament();
  await matchesService.finalizeTournament('t');
  assert.equal(db.tournaments[0].status, 'finished');
  assert.deepEqual(finalRanks(db).sort(), [1, 2, 3, 4, 5, 6, 7]);
});

test('finaliser peut être relancé après une panne', async () => {
  const reference = await playedTournament();
  await reference.matchesService.finalizeTournament('t');

  for (const [operation, nth] of [['registrations:update', 4], ['tournaments:update', 1], ['pools:select', 1]]) {
    const { db, failures, matchesService } = await playedTournament();
    failures[operation] = nth;
    await assert.rejects(matchesService.finalizeTournament('t'), /panne simulée/);
    assert.notEqual(db.tournaments[0].status, 'finished');

    await matchesService.finalizeTournament('t');
    assert.deepEqual(finalRanks(db), finalRanks(reference.db), operation);
  }
});

test('finaliser signale une écriture bloquée par RLS', async () => {
  const { db, failures, matchesService } = await playedTournament();
  failures['registrations:update'] = 'rls';
  await assert.rejects(matchesService.finalizeTournament('t'), /droits insuffisants/);
  assert.notEqual(db.tournaments[0].status, 'finished');
});

test('15 ou 16 équipes : 3 poules et 8 qualifiées proposées', () => {
  const { suggestPoolCount, getPoolSizes } = loadService('matches.ts', null);
  const { getQualifierOptions } = loadService('bracket.ts', null);
  assert.deepEqual([15, 16].map(suggestPoolCount), [3, 3]);
  assert.deepEqual(getPoolSizes(16, 3), [6, 5, 5]);
  for (const n of [15, 16]) assert.equal(getQualifierOptions(n).suggested, 8);
});

test('entre poules, la place compte avant le nombre brut de victoires', () => {
  const { matchesService } = setup(0);
  const team = (team_id, rank, wins, losses) => ({
    team_id, team_name: team_id, rank, wins, losses, sets_for: wins, sets_against: losses, points_for: 0, points_against: 0,
  });
  const ranking = matchesService.rankAcrossPools([
    { id: 'p1', standings: [team('A1', 1, 5, 0), team('A2', 2, 4, 1), team('A3', 3, 3, 2)] }, // poule de 6
    { id: 'p2', standings: [team('B1', 1, 3, 1), team('B2', 2, 3, 1), team('B3', 3, 2, 2)] }, // poule de 5
    { id: 'p3', standings: [team('C1', 1, 4, 0), team('C2', 2, 3, 1), team('C3', 3, 3, 1)] },
  ]).map((s) => s.team_id);
  assert.deepEqual(ranking.slice(0, 3).sort(), ['A1', 'B1', 'C1']);
  // C3 (3 victoires sur 4) passe devant A3 (3 sur 5)
  assert.deepEqual(ranking.slice(6), ['C3', 'A3', 'B3']);
});

test('finaliser avec un tableau : refusé s\'il reste un match, puis classement du tableau', async () => {
  const ctx = setup(4);
  const { db, matchesService, teamIds } = ctx;
  const [pool] = await matchesService.generatePools('t', 1, teamIds, 1);
  await matchesService.generateMatches(pool.id, pool.score_format, 't');
  await playPhase(ctx, 1); // classement des poules : e00, e01, e02, e03

  const addMatch = (id, match_type, bracket_position, winner, loser) => {
    db.matches.push({ id, tournament_id: 't', bracket: 'main', match_type, bracket_position, status: 'finished' });
    db.match_teams.push(
      { match_id: id, team_id: winner, side: 'team_a', is_winner: true },
      { match_id: id, team_id: loser, side: 'team_b', is_winner: false });
  };
  addMatch('d1', 'semi', 0, 'e03', 'e00');
  addMatch('d2', 'semi', 1, 'e01', 'e02');
  addMatch('p', 'third_place', 0, 'e02', 'e00');
  addMatch('f', 'final', 0, 'e03', 'e01');

  const final = db.matches.find((m) => m.id === 'f');
  final.status = 'scheduled';
  await assert.rejects(matchesService.finalizeTournament('t'), /doivent être terminés/);
  final.status = 'finished';
  await matchesService.finalizeTournament('t');
  assert.deepEqual(finalRanks(db), [4, 2, 3, 1]);
  assert.equal(db.tournaments[0].status, 'finished');
});
