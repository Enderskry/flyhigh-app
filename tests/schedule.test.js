const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadService } = require('./helpers/loadService');

const { planSchedule, getSlotTimes, parseTime, formatMinutes, getRefereeSpread, toInstant, formatMatchTime } = loadService('schedule.ts', null);
const { matchesService, getPoolSizes } = loadService('matches.ts', null);

const side = (team_id, i) => ({ team_id, side: i ? 'team_b' : 'team_a' });

function poolMatches(teamCount, pools) {
  const matches = [];
  let first = 0;
  getPoolSizes(teamCount, pools).forEach((size, p) => {
    let n = 1;
    for (let i = 0; i < size; i++) for (let j = i + 1; j < size; j++) {
      matches.push({
        id: `p${p}-${i}-${j}`, match_type: 'pool', bracket: null, status: 'scheduled', match_number: n++,
        match_teams: [`t${first + i}`, `t${first + j}`].map(side),
      });
    }
    first += size;
  });
  return matches;
}

function bracketMatches(teamCount, qualifiers) {
  const standings = Array.from({ length: teamCount }, (_, i) => ({ team_id: `t${i}`, pool_id: `p${i % 3}` }));
  return matchesService.prepareBracket(standings, qualifiers, true, { bestOf: 1, scoreFormat: '21_sec' })
    .map((d) => ({
      ...d, id: `${d.bracket}-${d.match_type}-${d.bracket_position}`, status: 'scheduled',
      match_teams: [d.team_a, d.team_b].filter(Boolean).map(side),
    }));
}

/** Vérifie qu'aucune équipe n'est attendue deux fois au même moment. */
function assertNoClash(matches, planned, courts) {
  assert.equal(new Set(planned.map((p) => p.match_id)).size, matches.length, 'tous les matchs sont placés une fois');
  const slots = Object.groupBy(planned, (p) => p.slot);
  for (const slot of Object.values(slots)) {
    assert.ok(slot.length <= courts);
    assert.equal(new Set(slot.map((p) => p.court)).size, slot.length);
    const busy = slot.flatMap((p) => [
      ...matches.find((m) => m.id === p.match_id).match_teams.map((mt) => mt.team_id), p.referee_team_id,
    ]).filter(Boolean);
    assert.equal(new Set(busy).size, busy.length, 'une équipe est attendue deux fois');
  }
}

const slotCount = (planned) => 1 + Math.max(...planned.map((p) => p.slot));

for (const [teams, pools, courts] of [[16, 3, 3], [15, 3, 3], [16, 4, 4], [16, 2, 3], [15, 3, 4], [16, 3, 2], [20, 4, 4]]) {
  test(`poules : ${teams} équipes, ${pools} poules, ${courts} terrains`, () => {
    const matches = poolMatches(teams, pools);
    const planned = planSchedule(matches, courts, true);
    assertNoClash(matches, planned, courts);
    assert.equal(slotCount(planned), Math.ceil(matches.length / courts), 'aucun créneau perdu');

    const { min, max, missing } = getRefereeSpread(matches, planned);
    assert.equal(missing, 0);
    assert.ok(max - min <= 1, `arbitrages entre ${min} et ${max}`);

    for (let t = 0; t < teams; t++) {
      const at = planned.filter((p) => matches.find((m) => m.id === p.match_id).match_teams.some((mt) => mt.team_id === `t${t}`))
        .map((p) => p.slot);
      assert.ok(!at.some((s) => at.includes(s + 1) && at.includes(s + 2)), `t${t} joue 3 matchs de suite`);
    }
  });
}

test('sans arbitrage, ou sans équipe libre', () => {
  const matches = poolMatches(16, 3);
  assert.ok(planSchedule(matches, 3, false).every((p) => p.referee_team_id === null));
  // 4 équipes sur 2 terrains : toutes jouent, personne ne peut arbitrer
  const small = poolMatches(4, 1);
  const planned = planSchedule(small, 2, true);
  assertNoClash(small, planned, 2);
  assert.equal(getRefereeSpread(small, planned).missing, 6);
});

for (const [teams, qualifiers] of [[16, 8], [15, 8], [16, 4], [16, 16], [20, 8]]) {
  test(`tableau : ${teams} équipes, ${qualifiers} qualifiées`, () => {
    const matches = bracketMatches(teams, qualifiers);
    const planned = planSchedule(matches, 3, true);
    assertNoClash(matches, planned, 3);
    const slotOf = (id) => planned.find((p) => p.match_id === id)?.slot;
    const last = Math.max(...planned.map((p) => p.slot));
    assert.equal(slotOf('main-final-0'), last);
    assert.equal(planned.filter((p) => p.slot === last).length, 1, 'la finale se joue seule');
    for (const b of ['main', 'consolation']) {
      for (const m of matches.filter((x) => x.bracket === b && x.match_type === 'semi')) {
        assert.ok(slotOf(m.id) < slotOf(`${b}-final-0`));
        for (const q of matches.filter((x) => x.bracket === b && x.match_type === 'quarter'
          && Math.floor(x.bracket_position / 2) === m.bracket_position)) assert.ok(slotOf(q.id) < slotOf(m.id));
      }
    }
    // Une équipe peut-être éliminée, donc partie, n'est jamais désignée arbitre
    for (const p of planned.filter((x) => x.referee_team_id)) {
      const known = matches.filter((m) => m.match_teams.some((mt) => mt.team_id === p.referee_team_id));
      assert.ok(known.some((m) => slotOf(m.id) >= p.slot - 1), `${p.referee_team_id} est peut-être partie`);
    }
    assert.ok(planned.some((p) => p.referee_team_id), 'les premiers tours ont des arbitres');

    // Tournoi joué avec des vainqueurs au hasard : personne n'est attendu à deux endroits
    for (let draw = 0; draw < 20; draw++) {
      const played = matches.map((m) => ({ ...m, match_teams: [...m.match_teams] }));
      const next = { round_32: 'round_16', round_16: 'quarter', quarter: 'semi', semi: 'final' };
      for (const type of ['round_32', 'round_16', 'quarter', 'semi']) {
        for (const m of played.filter((x) => x.match_type === type)) {
          const winner = (draw * 7 + m.match_number * 3 + draw % 3) % 2;
          const send = (target, position, team) => played.find((x) => x.bracket === m.bracket
            && x.match_type === target && x.bracket_position === position)?.match_teams.push(team);
          send(next[type], Math.floor(m.bracket_position / 2), m.match_teams[winner]);
          if (type === 'semi') send('third_place', 0, m.match_teams[1 - winner]);
        }
      }
      assert.ok(played.every((m) => m.match_teams.length === 2));
      assertNoClash(played, planned, 3);
    }
  });
}

test('replanifier : les matchs joués ne bougent pas et leurs arbitrages comptent', () => {
  const matches = poolMatches(6, 1);
  matches[0].status = 'finished';
  matches[0].referee_team_id = 't5';
  const planned = planSchedule(matches, 1, true);
  assert.equal(planned.length, 14);
  const { min, max } = getRefereeSpread(matches, planned);
  assert.ok(max - min <= 1);
});

test('horaires : la pause est respectée', () => {
  const settings = { courts: 3, start: '09:00', duration: 25, break_start: '12:00', break_minutes: 60, referees: true };
  assert.deepEqual(getSlotTimes(9, settings).map(formatMinutes),
    ['09:00', '09:25', '09:50', '10:15', '10:40', '11:05', '11:30', '13:00', '13:25']);
  assert.equal(formatMinutes(getSlotTimes(1, { ...settings, start: '14:00' })[0]), '14:00');
  assert.equal(formatMinutes(getSlotTimes(8, { ...settings, break_start: null })[7]), '11:55');
  assert.deepEqual(['9:30', '09h30', '25:00', '9', '12:75'].map(parseTime), [570, 570, null, null, null]);
  assert.equal(formatMatchTime(toInstant('2027-06-12', 620)), '10:20');
});
