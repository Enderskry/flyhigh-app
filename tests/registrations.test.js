const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakeSupabase } = require('./helpers/fakeSupabase');
const { loadService } = require('./helpers/loadService');

function setup(tournament = {}) {
  const fake = createFakeSupabase();
  const { registrationsService } = loadService('tournaments.ts', fake.client);
  fake.db.tournaments = [{
    id: 't', status: 'open', max_teams: 8, current_teams: 0, registration_deadline: null, ...tournament,
  }];
  fake.db.registrations = [];
  const register = (teamId) =>
    registrationsService.registerToTournament({ tournament_id: 't', team_id: teamId });
  return { ...fake, register };
}

test("inscrit une équipe et met à jour le compteur", async () => {
  const { db, rpcCalls, register } = setup();
  await register('e1');
  assert.equal(db.registrations.length, 1);
  assert.equal(db.registrations[0].is_confirmed, true);
  assert.deepEqual(rpcCalls, [{ name: 'increment_tournament_teams', args: { tournament_id: 't' } }]);
});

test("refuse d'inscrire deux fois la même équipe", async () => {
  const { db, register } = setup();
  await register('e1');
  await assert.rejects(register('e1'), /déjà inscrite/);
  assert.equal(db.registrations.length, 1);
});

for (const [name, tournament, message] of [
  ['complet', { current_teams: 8 }, /complet/],
  ['déjà commencé', { status: 'ongoing' }, /fermées/],
  ['dont la date limite est passée', { registration_deadline: '2020-01-01' }, /dépassée/],
]) {
  test(`refuse une inscription à un tournoi ${name}`, async () => {
    const { db, register } = setup(tournament);
    await assert.rejects(register('e1'), message);
    assert.equal(db.registrations.length, 0);
  });
}
