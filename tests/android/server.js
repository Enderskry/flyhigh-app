// Faux Supabase pour l'émulateur : le strict nécessaire de l'API, sur un Postgres en mémoire.
// Contient un tournoi de 3 équipes où celle de la joueuse doit arbitrer. Aucune donnée réelle.
const http = require('node:http');
const { PGlite } = require('@electric-sql/pglite');
const { MIGRATIONS, ROLES, SCHEMA } = require('../helpers/database');

const PORT = 54399;
const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CLUB_USER = id('c', 1), PLAYER = id('c', 2), T = id('a', 1), POOL = id('f', 1);
const TEAMS = [[id('e', 1), 'Les Smasheurs', PLAYER], [id('e', 2), 'Block Party', CLUB_USER], [id('e', 3), 'Ace Ventura', CLUB_USER]];

// Colonnes lues par l'appli mais absentes de l'extrait de schéma des tests
const EXTRA = `
alter table profiles add column user_type text default 'player', add column avatar_url text;
alter table tournaments add column tournament_type text default 'beach', add column gender text default 'mixed',
  add column start_time time default '09:00', add column end_time time default '18:00', add column venue_name text default 'Plage',
  add column venue_address text default 'Palavas', add column price int default 10,
  add column current_teams int default 3, add column description text, add column registration_deadline timestamptz;
alter table registrations add column id uuid default gen_random_uuid(), add column registered_at timestamptz default now();
alter table pools add column pool_name text, add column pool_rank_start int default 1;
create table pool_teams (id uuid primary key default gen_random_uuid(), pool_id uuid references pools, team_id uuid references teams);
grant select on all tables in schema public to authenticated;`;

const team = `(select to_jsonb(te) || '{"team_members": []}' from teams te where te.id = x.team_id)`;
const tournament = `(select to_jsonb(t) from tournaments t where t.id = x.tournament_id)`;
// Relations demandées dans select() : [mot cherché, colonne ajoutée]
const EMBEDS = {
  matches: [['match_teams', `(select coalesce(json_agg(to_jsonb(mt) || jsonb_build_object('teams', to_jsonb(te))), '[]')
    from match_teams mt join teams te on te.id = mt.team_id where mt.match_id = x.id) match_teams`]],
  pool_teams: [['teams', `${team} teams`]],
  team_openings: [['teams', `${team} teams`]],
  join_requests: [['teams', `${team} teams`]],
  registrations: [['tournament:', `${tournament} tournament`], ['team:', `${team} team`], ['teams', `${team} teams`]],
  tournaments: [
    ['clubs', `jsonb_build_object('id', x.club_id, 'club_name', 'Palavas Volley') clubs`],
    ['registrations', `(select coalesce(json_agg(to_jsonb(r) || jsonb_build_object('teams', to_jsonb(te))), '[]')
      from registrations r join teams te on te.id = r.team_id where r.tournament_id = x.id) registrations`],
  ],
};

async function createDatabase() {
  const db = new PGlite({ parsers: { 1082: (date) => date } }); // dates en « 2027-06-12 », comme Supabase
  await db.exec(ROLES + SCHEMA);
  for (const migration of MIGRATIONS) await db.exec(migration);
  await db.exec(EXTRA);
  await db.query('insert into clubs values ($1, $2)', [id('b', 1), CLUB_USER]);
  await db.query(`insert into profiles (id, first_name) values ($1, 'Léa')`, [PLAYER]);
  await db.query(`insert into tournaments (id, club_id, status, title, max_teams, schedule_settings) values ($1, $2, 'ongoing', 'Open de test', 3, $3)`,
    [T, id('b', 1), { courts: 1, start: '09:00', duration: 20, break_start: null, break_minutes: 0, referees: true, referee_scoring: true }]);
  await db.query('insert into pools (id, tournament_id, phase, pool_name) values ($1, $2, 1, $3)', [POOL, T, 'Poule 1']);
  for (const [teamId, name, captain] of TEAMS) {
    await db.query('insert into teams (id, team_name, captain_id) values ($1, $2, $3)', [teamId, name, captain]);
    await db.query('insert into registrations (tournament_id, team_id) values ($1, $2)', [T, teamId]);
    await db.query('insert into pool_teams (pool_id, team_id) values ($1, $2)', [POOL, teamId]);
  }
  await db.query('insert into team_members (team_id, user_id) values ($1, $2)', [TEAMS[0][0], PLAYER]);
  const [mine, second, third] = TEAMS.map(([teamId]) => teamId);
  await db.query(`insert into matches (id, tournament_id, pool_id, match_type, match_number, court_number, scheduled_time, referee_team_id)
    values ($1, $2, $3, 'pool', 1, '1', now() + interval '1 hour', $4)`, [id('d', 1), T, POOL, mine]);
  await db.query(`insert into match_teams (match_id, team_id, side) values ($1, $2, 'team_a'), ($1, $3, 'team_b')`, [id('d', 1), second, third]);
  return db;
}

const base64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const user = { id: PLAYER, email: 'lea@example.com', aud: 'authenticated', role: 'authenticated', user_metadata: {}, app_metadata: {} };
const session = () => {
  const exp = Math.floor(Date.now() / 1000) + 36000;
  return {
    access_token: `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: PLAYER, role: 'authenticated', exp })}.x`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: exp, user,
  };
};

async function rest(db, req, url, body) {
  // Tout le monde est la joueuse, avec ses vrais droits (RLS)
  await db.exec(`reset role; set app.uid = '${PLAYER}'; set role authenticated`);
  const name = url.pathname.slice('/rest/v1/'.length);
  if (name.startsWith('rpc/')) {
    const args = JSON.parse(body || '{}'), keys = Object.keys(args);
    await db.query(`select ${name.slice(4)}(${keys.map((key, i) => `${key} => $${i + 1}`)})`,
      keys.map((key) => (args[key] && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])));
    return null;
  }
  const where = [], params = [];
  for (const [key, value] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset'].includes(key)) continue;
    const list = value.startsWith('in.(') ? value.slice(4, -1).replaceAll('"', '').split(',') : [value.replace(/^eq\./, '')];
    params.push(list);
    where.push(`x.${key}::text = any($${params.length})`);
  }
  const condition = where.length ? ` where ${where.join(' and ')}` : '';
  if (req.method === 'PATCH') {
    const row = JSON.parse(body), keys = Object.keys(row);
    return (await db.query(`update ${name} x set ${keys.map((key, i) => `${key} = $${params.length + i + 1}`)}${condition} returning *`,
      [...params, ...keys.map((key) => row[key])])).rows;
  }
  const select = url.searchParams.get('select') ?? '';
  const embeds = (EMBEDS[name] ?? []).filter(([word]) => select.includes(word)).map(([, sql]) => `, ${sql}`).join('');
  const order = (url.searchParams.get('order') ?? '').split(',').filter(Boolean)
    .map((part) => `x.${part.split('.')[0]}${part.includes('.desc') ? ' desc' : ''}`).join(', ');
  return (await db.query(`select x.*${embeds} from ${name} x${condition}${order && ` order by ${order}`}`, params)).rows;
}

// Requêtes dont la première réponse se perd, comme quand un téléphone change de réseau
const lost = new Set(['/rest/v1/tournaments', '/rest/v1/team_members']);

async function main() {
  const db = await createDatabase();
  let queue = Promise.resolve(); // une requête à la fois : la base n'a qu'une connexion
  http.createServer((req, res) => {
    const reply = (code, json) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(json == null ? '' : JSON.stringify(json));
    };
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      queue = queue.then(async () => {
        const url = new URL(req.url, 'http://localhost');
        if (req.method === 'GET' && lost.delete(url.pathname)) return console.log('PERDUE', url.pathname);
        if (url.pathname === '/auth/v1/token') return reply(200, session());
        if (url.pathname.startsWith('/auth/')) return reply(200, user);
        if (!url.pathname.startsWith('/rest/v1/')) return reply(404, {});
        try {
          const rows = await rest(db, req, url, body);
          console.log('OK', req.method, url.pathname);
          if (rows && (req.headers.accept ?? '').includes('vnd.pgrst.object')) {
            return rows.length ? reply(200, rows[0]) : reply(406, { code: 'PGRST116', message: '0 rows' });
          }
          return reply(rows ? 200 : 204, rows);
        } catch (error) {
          console.log('ERREUR', req.method, req.url, error.message);
          return reply(400, { code: error.code, message: error.message });
        }
      });
    });
  }).listen(PORT, () => console.log('prêt'));
}
main();
