const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadService } = require('./helpers/loadService');

const { buildBracket, getSeedOrder } = loadService('bracket.ts', null);
// Équipes classées, réparties dans les poules comme à la sortie de 3 poules
const seeded = (n, pools = 3) =>
  Array.from({ length: n }, (_, i) => ({ team_id: `e${i + 1}`, pool_id: `p${i % pools}` }));
const build = (teams) => buildBracket(teams, 'main', 1, '21_sec');
const count = (drafts, type) => drafts.filter((d) => d.match_type === type).length;

test('les têtes de série 1 et 2 sont dans des moitiés opposées', () => {
  assert.deepEqual(getSeedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
});

test('un tableau de n équipes compte n matchs avec la 3e place', () => {
  for (let n = 4; n <= 32; n++) assert.equal(build(seeded(n)).length, n, `${n} équipes`);
  assert.equal(build(seeded(3)).length, 2);
  assert.equal(build(seeded(2)).length, 1);
  assert.throws(() => build(seeded(1)), /au moins 2/);
  assert.throws(() => build(seeded(33)), /Trop/);
});

test('tableau de 8 : quarts, demies, 3e place et finale', () => {
  const drafts = build(seeded(8));
  assert.deepEqual(['quarter', 'semi', 'third_place', 'final'].map((t) => count(drafts, t)), [4, 2, 1, 1]);
});

test('chaque équipe apparaît exactement une fois au départ', () => {
  for (const pools of [2, 3, 4]) {
    for (let n = 2; n <= 32; n++) {
      const teams = seeded(n, pools);
      const placed = build(teams).flatMap((d) => [d.team_a, d.team_b]).filter(Boolean);
      assert.deepEqual([...placed].sort(), teams.map((t) => t.team_id).sort(), `${n} équipes, ${pools} poules`);
    }
  }
});

test('à 7 équipes, la première est exemptée du premier tour', () => {
  const drafts = build(seeded(7));
  assert.equal(count(drafts, 'quarter'), 3);
  assert.ok(drafts.find((d) => d.match_type === 'semi' && d.bracket_position === 0).team_a === 'e1');
});

test('pas de match entre équipes de la même poule au premier tour', () => {
  // Toutes les répartitions de 3 poules : 3 premières, 3 deuxièmes, 2 meilleures troisièmes
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const seconds of perms) for (const thirds of perms) {
    const pools = [0, 1, 2, ...seconds, ...thirds.slice(0, 2)];
    const teams = pools.map((p, i) => ({ team_id: `e${i + 1}`, pool_id: p }));
    const poolOf = Object.fromEntries(teams.map((t) => [t.team_id, t.pool_id]));
    for (const d of build(teams).filter((m) => m.match_type === 'quarter')) {
      assert.notEqual(poolOf[d.team_a], poolOf[d.team_b], JSON.stringify(pools));
    }
  }
});

test('une seule poule : le tableau se crée quand même', () => {
  assert.equal(build(seeded(8, 1)).length, 8);
});
