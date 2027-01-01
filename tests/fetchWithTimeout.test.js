const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createClient } = require('@supabase/supabase-js');
const { loadService } = require('./helpers/loadService');

const { createFetch } = loadService('fetchWithTimeout.ts');
const SCALE = 0.01; // 8 s devient 80 ms
const never = () => new Promise(() => {});
const ok = (body = []) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

test('une lecture perdue est retentée une fois, puis abandonnée', async () => {
  let calls = 0;
  const response = await createFetch(async () => (++calls === 1 ? never() : ok([1])), SCALE)('https://x/rest/v1/teams');
  assert.deepEqual(await response.json(), [1]);
  assert.equal(calls, 2);

  calls = 0;
  await assert.rejects(createFetch(() => { calls += 1; return never(); }, SCALE)('https://x'), /trop lente/);
  assert.equal(calls, 2);
});

test('une écriture perdue échoue sans être renvoyée', async () => {
  let calls = 0;
  const lost = createFetch(() => { calls += 1; return never(); }, SCALE);
  await assert.rejects(lost('https://x/rest/v1/rpc/save', { method: 'POST' }), /trop lente/);
  assert.equal(calls, 1);
});

test('une requête annulée par l\'appelant n\'est pas retentée', async () => {
  let calls = 0;
  const controller = new AbortController();
  const fetcher = (_url, { signal }) => {
    calls += 1;
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  };
  const request = createFetch(fetcher, 1)('https://x', { signal: controller.signal });
  controller.abort();
  await assert.rejects(request, { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('session : une réponse perdue ne bloque plus les autres pages', async () => {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = { access_token: `${part({ alg: 'HS256' })}.${part({ sub: 'u', exp })}.x`, refresh_token: 'r', token_type: 'bearer', expires_at: exp, user: { id: 'u' } };
  const open = (wrap) => createClient('https://x.supabase.co', 'k', {
    auth: { storage: { getItem: async () => JSON.stringify(session), setItem: async () => {}, removeItem: async () => {} }, autoRefreshToken: false },
    global: { fetch: wrap(async (url) => (String(url).includes('/auth/v1/user') ? never() : ok([1]))) },
  });
  const page = async (client) => {
    await client.auth.getSession();
    client.auth.getUser();
    await new Promise((resolve) => setTimeout(resolve, 5));
    return Promise.race([client.from('teams').select().then(({ data }) => data),
      new Promise((resolve) => setTimeout(resolve, 600, 'bloquée'))]);
  };
  assert.equal(await page(open((fetcher) => fetcher)), 'bloquée', 'le défaut de départ');
  assert.deepEqual(await page(open((fetcher) => createFetch(fetcher, SCALE))), [1]);
});
