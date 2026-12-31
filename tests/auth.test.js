const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakeSupabase } = require('./helpers/fakeSupabase');
const { loadService } = require('./helpers/loadService');

function setup() {
  const fake = createFakeSupabase();
  const signUps = [];
  fake.client.auth = {
    signUp: async (data) => {
      signUps.push(data);
      return { data: { user: { id: 'u' } }, error: null };
    },
  };
  return { ...fake, signUps, ...loadService('auth.ts', fake.client) };
}

const account = (user_type) => ({
  id: 'u', email: 'u@example.com', user_metadata: { user_type, first_name: 'Volley', last_name: 'Sète' },
});
const signUpData = {
  email: 'u@example.com', password: 'secret', firstName: 'Volley', lastName: 'Sète', userType: 'club',
};

test('un nouveau compte club est reconnu dès la première vérification', async () => {
  const { db, authService } = setup();
  assert.equal(await authService.isClubAccount(account('club')), true);
  assert.equal(await authService.isClubAccount(account('club')), true);
  assert.equal(db.clubs.length, 1);
  assert.equal(db.clubs[0].club_name, 'Volley');
});

test("un joueur n'est pas un club", async () => {
  const { db, authService } = setup();
  assert.equal(await authService.isClubAccount(account('player')), false);
  assert.equal(db.clubs.length, 0);
});

test('un ancien club sans type enregistré reste un club', async () => {
  const { db, authService } = setup();
  db.clubs = [{ id: 'c', user_id: 'u' }];
  assert.equal(await authService.isClubAccount(account(undefined)), true);
});

test('une panne réseau ne transforme pas un club en joueur', async () => {
  const { failures, authService } = setup();
  failures['clubs:select'] = 1;
  assert.equal(await authService.isClubAccount(account('club')), true);
});

test('un nom de club déjà pris est refusé avant de créer le compte', async () => {
  const { db, signUps, authService } = setup();
  db.clubs = [{ id: 'c', user_id: 'autre', club_name: 'Volley' }];
  await assert.rejects(authService.signUp(signUpData), /déjà utilisé/);
  assert.equal(signUps.length, 0);
});
