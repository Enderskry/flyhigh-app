const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadService } = require('./helpers/loadService');

const {
  EMPTY_SCORE, changePoint, countSets, isSetOver, reopenPreviousSet, startNextSet, wouldEndMatch,
} = loadService('referee.ts', null);

const add = (sets, side, count, rules) => {
  for (let i = 0; i < count; i++) sets = changePoint(sets, side, 1, rules);
  return sets;
};

test('points : ajouter, retirer, jamais sous zéro ni après la fin du set', () => {
  const rules = { bestOf: 1, format: '21_sec' };
  assert.equal(changePoint(EMPTY_SCORE, 0, -1, rules), EMPTY_SCORE);
  let sets = add(EMPTY_SCORE, 0, 20, rules);
  assert.ok(!isSetOver(sets, rules));
  sets = add(sets, 0, 5, rules);
  assert.deepEqual(sets, [[21, 0]], 'un appui de trop ne compte pas');
  assert.ok(isSetOver(sets, rules) && wouldEndMatch(sets, rules));
  assert.deepEqual(changePoint(sets, 0, -1, rules), [[20, 0]], 'une erreur se corrige même après le dernier point');
  assert.deepEqual(EMPTY_SCORE, [[0, 0]]);
});

test('deux points d\'écart : le set continue après 24 partout', () => {
  const rules = { bestOf: 1, format: '25_advantage' };
  let sets = [[24, 24]];
  sets = add(sets, 0, 1, rules);
  assert.ok(!isSetOver(sets, rules));
  sets = add(sets, 0, 3, rules);
  assert.deepEqual(sets, [[26, 24]]);
});

test('deux sets gagnants : enchaînement, retour au set précédent, 3e set en 15', () => {
  const rules = { bestOf: 3, format: '21_sec' };
  let sets = add(EMPTY_SCORE, 0, 21, rules);
  assert.ok(isSetOver(sets, rules) && !wouldEndMatch(sets, rules));
  sets = startNextSet(sets);
  assert.deepEqual(reopenPreviousSet(sets), [[21, 0]]);
  sets = add(sets, 1, 21, rules);
  assert.equal(reopenPreviousSet(sets), sets, 'pas de retour une fois le set commencé');
  assert.deepEqual(countSets(sets), [1, 1]);
  sets = add(startNextSet(sets), 1, 30, rules);
  assert.deepEqual(sets, [[21, 0], [0, 21], [0, 15]]);
  assert.ok(wouldEndMatch(sets, rules));
});
