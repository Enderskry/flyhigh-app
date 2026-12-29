// Faux client Supabase en mémoire : juste ce qu'utilisent les services testés.
// failures['table:operation'] simule une panne :
//   n     → la n-ième requête de ce type renvoie une erreur
//   'rls' → écriture bloquée par RLS (0 ligne, aucune erreur)
function createFakeSupabase() {
  const db = {};
  const failures = {};
  const rpcCalls = [];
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

  return {
    db,
    failures,
    rpcCalls,
    client: {
      from: (table) => new Query(table),
      rpc: async (name, args) => { rpcCalls.push({ name, args }); return { error: null }; },
    },
  };
}

module.exports = { createFakeSupabase };
