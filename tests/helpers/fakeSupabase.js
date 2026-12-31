// Faux client Supabase en mémoire : juste ce qu'utilisent les services testés.
// failures['table:operation'] simule une panne :
//   n     → la n-ième requête de ce type renvoie une erreur
//   'rls' → écriture bloquée par RLS (0 ligne, aucune erreur)
function createFakeSupabase() {
  const db = {};
  const failures = {};
  let nextId = 1;

  class Query {
    constructor(table) {
      this.table = table;
      this.filters = [];
      this.operation = 'select';
    }
    select() { return this; }
    order() { return this; }
    limit() { return this; }
    single() { this.one = true; return this; }
    insert(rows) { this.operation = 'insert'; this.payload = [].concat(rows); return this; }
    update(values) { this.operation = 'update'; this.payload = values; return this; }
    eq(key, value) { this.filters.push((row) => row[key] === value); return this; }
    in(key, values) { this.filters.push((row) => values.includes(row[key])); return this; }
    then(resolve, reject) {
      return Promise.resolve().then(() => this.run()).then(resolve, reject);
    }

    run() {
      const key = `${this.table}:${this.operation}`;
      if (failures[key] === 'rls') return { data: [], error: null };
      if (failures[key] && --failures[key] === 0) {
        return { data: null, error: new Error(`panne simulée ${key}`) };
      }

      const table = (db[this.table] ??= []);
      let rows;
      if (this.operation === 'insert') {
        rows = this.payload.map((row) => ({ id: `id${nextId++}`, ...row }));
        table.push(...rows);
      } else {
        rows = table.filter((row) => this.filters.every((matches) => matches(row)));
        if (this.operation === 'update') rows.forEach((row) => Object.assign(row, this.payload));
      }

      const data = rows.map((row) => ({ ...row, ...this.relations(row) }));
      return { data: this.one ? data[0] : data, error: null, count: data.length };
    }

    relations(row) {
      if (this.table === 'pool_teams') {
        return { teams: (db.teams ?? []).find((team) => team.id === row.team_id) };
      }
      if (this.table === 'matches') {
        return { match_teams: (db.match_teams ?? []).filter((mt) => mt.match_id === row.id) };
      }
      return {};
    }
  }

  // Version réduite de save_match_score, pour les matchs de poule en un set.
  // La vraie fonction est testée sur Postgres dans migration.test.js.
  async function rpc(name, { p_match_id, p_sets }) {
    if (name !== 'save_match_score') throw new Error(`RPC non simulée : ${name}`);
    const [[a, b]] = p_sets;
    for (const mt of db.match_teams.filter((row) => row.match_id === p_match_id)) {
      const [own, other] = mt.side === 'team_a' ? [a, b] : [b, a];
      Object.assign(mt, { score_set1: own, final_score: own, is_winner: own > other });
    }
    db.matches.find((row) => row.id === p_match_id).status = 'finished';
    return { data: null, error: null };
  }

  return {
    db,
    failures,
    client: { from: (table) => new Query(table), rpc },
  };
}

module.exports = { createFakeSupabase };
