const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadService } = require('./helpers/loadService');

const levels = loadService('../utils/levels.ts', null);

test('niveaux : proches, triés, et repris de l\'ancien niveau', () => {
  assert.equal(levels.levelRank('beginner'), 1);
  assert.equal(levels.levelRank('elite'), 7);
  assert.equal(levels.levelRank(null), 0);
  assert.ok(levels.isCloseLevel('confirmed', 'advanced'));
  assert.ok(!levels.isCloseLevel('casual', 'confirmed'));
  assert.ok(!levels.isCloseLevel(null, 'beginner'));
  const items = [{ level: 'beginner' }, { level: null }, { level: 'advanced' }, { level: 'confirmed' }];
  assert.deepEqual(Array.from(levels.sortByLevel(items, 'confirmed'), (i) => i.level), ['confirmed', 'advanced', 'beginner', null]);
  assert.equal(levels.playerLevel({ skill_level: 'expert', format_levels: { '4x4': 'casual' } }, '4x4'), 'casual');
  assert.equal(levels.playerLevel({ skill_level: 'expert', format_levels: {} }, '6x6'), 'expert');
});

test('niveaux : même ordre dans l\'appli et dans la base', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20270103000001_rangs.sql'), 'utf8');
  const order = sql.match(/array_position\(array\[(.*?)\]/)[1].replace(/'/g, '').split(', ');
  assert.deepEqual(Array.from(levels.LEVELS, (l) => l.value), order);
});

test('niveaux : les séries de beach ne sont citées qu\'en 2x2', () => {
  const diamond = levels.LEVELS.find((l) => l.label === 'Diamant');
  assert.equal(levels.levelReference(diamond, '2x2'), 'FFVB Régionale · Beach Série 2');
  assert.equal(levels.levelReference(diamond, '4x4'), 'FFVB Régionale');
});
