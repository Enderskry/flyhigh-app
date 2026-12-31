const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadService } = require('./helpers/loadService');

const { evaluateMatch, isUsualSet } = loadService('scoring.ts', null);

test('un set : vainqueur et égalité', () => {
  assert.equal(evaluateMatch([[21, 15]], 1, '21_sec').winner, 'team_a');
  assert.match(evaluateMatch([[21, 21]], 1, '21_sec').error, /égalité/);
  assert.match(evaluateMatch([], 1, '21_sec').error, /manque/);
});

test('deux sets gagnants', () => {
  const run = (sets) => evaluateMatch(sets, 3, '25_advantage');
  assert.equal(run([[25, 20], [25, 23]]).winner, 'team_a');
  const three = run([[25, 20], [20, 25], [13, 15]]);
  assert.deepEqual([three.winner, three.setsA, three.setsB, three.unusual], ['team_b', 1, 2, false]);
  assert.match(run([[25, 20], [20, 25]]).error, /manque/);
  assert.match(run([[25, 20], [25, 20], [15, 3]]).error, /déjà gagné/);
});

test('un score inhabituel est signalé, pas refusé', () => {
  const short = evaluateMatch([[18, 12]], 1, '21_sec');
  assert.deepEqual([short.error, short.winner, short.unusual], [null, 'team_a', true]);
});

test('règles de fin de set', () => {
  const cases = [
    [[21, 20], '21_sec', 0, true], [[22, 20], '21_sec', 0, false], [[25, 24], '25_sec', 0, true],
    [[25, 24], '25_advantage', 0, false], [[25, 23], '25_advantage', 0, true],
    [[27, 25], '25_advantage', 0, true], [[28, 25], '25_advantage', 0, false],
    [[15, 14], '21_sec', 2, true], [[15, 14], '25_advantage', 2, false], [[17, 15], '25_advantage', 2, true],
  ];
  for (const [set, format, index, expected] of cases) {
    assert.equal(isUsualSet(set, format, index), expected, `${set} ${format} set ${index + 1}`);
  }
});
